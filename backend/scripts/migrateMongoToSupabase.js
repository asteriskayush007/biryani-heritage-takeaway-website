require('dotenv').config();

const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Order = require('../models/Order');
const { getEnvConfig } = require('../config/env');
const { getSupabaseAdmin } = require('../config/supabase');
const { deterministicUuid } = require('../utils/crypto');

/**
 * Normalizes Indian 10-digit mobile numbers to E.164 (+91...) so legacy MongoDB
 * orders match Supabase Auth OTP customers without creating split profiles.
 */
function normalizeLegacyPhone(rawPhone, fallbackOrderNumber = 'unknown') {
  const raw = String(rawPhone || '').trim();
  const digits = raw.replace(/\D/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
  if (raw.startsWith('+') && digits.length >= 10) return `+${digits}`;
  if (raw.length > 0) return raw;
  return `legacy-${fallbackOrderNumber}`;
}

function redactPhone(phone) {
  const s = String(phone || '');
  if (s.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, s.length - 4))}${s.slice(-4)}`;
}

/**
 * Validates every required field, foreign key, uniqueness rule, and total consistency
 * before inserting into PostgreSQL. Never silently discards invalid records.
 */
function validateMongoOrderForMigration(doc, seenOrderIds = new Set(), seenPaymentIds = new Set()) {
  const errors = [];
  const warnings = [];

  const orderId = String(doc?.orderId || '').trim();
  if (!orderId) errors.push('Missing orderId (order_number)');
  if (orderId && seenOrderIds.has(orderId)) errors.push(`Duplicate orderId in source: ${orderId}`);

  const paymentId = String(doc?.paymentId || '').trim();
  const razorpayOrderId = String(doc?.razorpayOrderId || '').trim();
  if (doc?.paid && !paymentId) errors.push('Paid order missing paymentId');
  if (paymentId && seenPaymentIds.has(paymentId)) {
    errors.push(`Duplicate paymentId in source: ${paymentId}`);
  }
  if (!razorpayOrderId) warnings.push('Missing razorpayOrderId');

  const customerName = String(doc?.customerName || '').trim();
  if (!customerName) warnings.push('Blank customerName (defaulting to "Customer")');

  const phone = normalizeLegacyPhone(doc?.phone, orderId || 'missing');
  if (phone.startsWith('legacy-')) errors.push('Missing usable phone identifier');

  const items = Array.isArray(doc?.items) ? doc.items : [];
  if (items.length === 0) errors.push('Order contains zero items');

  let computedItemSumPaise = 0;
  items.forEach((it, idx) => {
    if (!it?.itemName || !String(it.itemName).trim()) {
      errors.push(`Item #${idx + 1} missing itemName`);
    }
    const qty = Number(it?.quantity);
    const price = Number(it?.price);
    if (!Number.isFinite(qty) || qty < 1) {
      errors.push(`Item #${idx + 1} invalid quantity (${it?.quantity})`);
    }
    if (!Number.isFinite(price) || price < 0) {
      errors.push(`Item #${idx + 1} invalid price (${it?.price})`);
    }
    computedItemSumPaise += Math.round((Number.isFinite(price) ? price : 0) * 100) * (Number.isFinite(qty) ? qty : 0);
  });

  const subtotal = Number(doc?.subtotal);
  const gst = Number(doc?.gst ?? 0);
  const total = Number(doc?.total);
  if (!Number.isFinite(subtotal) || subtotal < 0) errors.push(`Invalid subtotal (${doc?.subtotal})`);
  if (!Number.isFinite(gst) || gst < 0) errors.push(`Invalid gst (${doc?.gst})`);
  if (!Number.isFinite(total) || total < 0) errors.push(`Invalid total (${doc?.total})`);

  const subtotalPaise = Math.round((Number.isFinite(subtotal) ? subtotal : 0) * 100);
  const taxPaise = Math.round((Number.isFinite(gst) ? gst : 0) * 100);
  const totalPaise = Math.round((Number.isFinite(total) ? total : 0) * 100);

  if (errors.length === 0) {
    if (Math.abs(computedItemSumPaise - subtotalPaise) > 100) {
      errors.push(
        `Items sum (${computedItemSumPaise} paise) mismatches subtotal (${subtotalPaise} paise)`
      );
    }
    if (Math.abs(subtotalPaise + taxPaise - totalPaise) > 100) {
      errors.push(
        `Subtotal+GST (${subtotalPaise + taxPaise} paise) mismatches total (${totalPaise} paise)`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    sanitizedRef: {
      orderId: orderId || null,
      paymentId: paymentId || null,
      razorpayOrderId: razorpayOrderId || null,
      maskedPhone: redactPhone(phone),
    },
  };
}

/**
 * Pure idempotent transformation from legacy MongoDB TBH Order document
 * into PostgreSQL normalized records preserving exact historical values.
 */
function transformMongoOrderToPostgresRecords(
  mongoOrder,
  { brandId, outletId, customerIdOverride = null }
) {
  if (!brandId || !outletId) {
    throw new Error('Both brandId and outletId foreign keys are required for transformation.');
  }

  const orderNumber = String(mongoOrder.orderId).trim();
  const orderUuid = deterministicUuid('tbh-mongo-order', orderNumber);
  const customerPhone = normalizeLegacyPhone(mongoOrder.phone, orderNumber);
  const customerUuid = customerIdOverride || deterministicUuid('tbh-mongo-cust', customerPhone);
  const txUuid = deterministicUuid('tbh-mongo-tx', mongoOrder.paymentId || orderNumber);
  const printJobUuid = deterministicUuid('tbh-mongo-print', orderNumber);

  const subtotalPaise = Math.round(Number(mongoOrder.subtotal || 0) * 100);
  const taxPaise = Math.round(Number(mongoOrder.gst || 0) * 100);
  const totalPaise = Math.round(Number(mongoOrder.total || 0) * 100);
  const placedAt = mongoOrder.createdAt
    ? new Date(mongoOrder.createdAt).toISOString()
    : new Date().toISOString();
  const updatedAt = mongoOrder.updatedAt
    ? new Date(mongoOrder.updatedAt).toISOString()
    : placedAt;

  const customerRecord = {
    id: customerUuid,
    phone: customerPhone,
    full_name: String(mongoOrder.customerName || '').trim() || 'Customer',
    email: mongoOrder.email ? String(mongoOrder.email).trim() : null,
  };

  const orderRecord = {
    id: orderUuid,
    order_number: orderNumber,
    order_token: mongoOrder.orderToken || deterministicUuid('tbh-mongo-token', orderNumber),
    brand_id: brandId,
    outlet_id: outletId,
    customer_id: customerUuid,
    address_snapshot: {
      recipientName: customerRecord.full_name,
      recipientPhone: customerPhone,
      recipientEmail: mongoOrder.email ? String(mongoOrder.email).trim() : '',
      addressLine: 'Power House Chauraha, LDA Colony, Lucknow',
    },
    fulfillment_type: 'takeaway',
    takeaway_slot: mongoOrder.takeawayTime || null,
    delivery_instruction: mongoOrder.note || null,
    subtotal_paise: subtotalPaise,
    delivery_charge_paise: 0,
    tax_paise: taxPaise,
    discount_paise: 0,
    total_paise: totalPaise,
    payment_method: 'upi_online',
    payment_status: mongoOrder.paid ? 'paid' : 'pending',
    status: mongoOrder.printed ? 'delivered' : 'confirmed',
    idempotency_key: `mongo-legacy-${orderNumber}`,
    placed_at: placedAt,
    updated_at: updatedAt,
  };

  const itemRecords = (mongoOrder.items || []).map((item, idx) => {
    const unitPaise = Math.round(Number(item.price || 0) * 100);
    const qty = Number(item.quantity || 1);
    return {
      id: deterministicUuid('tbh-mongo-item', `${orderNumber}:${idx}`),
      order_id: orderUuid,
      product_id: null,
      variant_id: null,
      product_name_snapshot: String(item.itemName).trim(),
      portion_snapshot: item.plateSize === 'half' ? 'half' : 'full',
      unit_price_paise: unitPaise,
      quantity: qty,
      line_total_paise: unitPaise * qty,
      selected_addons_snapshot: [],
    };
  });

  const paymentRecord = {
    id: txUuid,
    order_id: orderUuid,
    brand_id: brandId,
    outlet_id: outletId,
    provider: 'razorpay',
    provider_order_id: mongoOrder.razorpayOrderId || null,
    provider_payment_id: mongoOrder.paymentId || null,
    amount_paise: totalPaise,
    currency: 'INR',
    status: mongoOrder.paid ? 'paid' : 'pending',
    signature_verified: Boolean(mongoOrder.paid),
    raw_metadata: {
      migratedFrom: 'mongodb',
      legacySignaturePresent: Boolean(mongoOrder.signature),
    },
    created_at: placedAt,
    updated_at: updatedAt,
  };

  const printerJobRecord = {
    id: printJobUuid,
    order_id: orderUuid,
    brand_id: brandId,
    outlet_id: outletId,
    status: mongoOrder.printed ? 'printed' : 'queued',
    attempts: mongoOrder.printed ? 1 : 0,
    printed_at: mongoOrder.printed ? updatedAt : null,
    created_at: placedAt,
    payload_snapshot: {
      orderId: orderNumber,
      orderUuid,
      brandId,
      brandSlug: 'tbh',
      brandName: 'THE BIRYANI HERITAGE',
      outletId,
      customerName: customerRecord.full_name,
      phone: customerPhone,
      takeawayTime: mongoOrder.takeawayTime || '',
      note: mongoOrder.note || '',
      items: (mongoOrder.items || []).map((i) => ({
        itemName: i.itemName,
        quantity: i.quantity,
        price: i.price,
        plateSize: i.plateSize || 'full',
      })),
      subtotal: Number(mongoOrder.subtotal || 0),
      gst: Number(mongoOrder.gst || 0),
      total: Number(mongoOrder.total || 0),
      createdAt: placedAt,
    },
  };

  return {
    customerRecord,
    orderRecord,
    itemRecords,
    paymentRecord,
    printerJobRecord,
  };
}

function createSupabaseTargetAdapter(supabase) {
  return {
    async resolveOrCreateCustomer(customerRecord) {
      const { data: existing, error: selErr } = await supabase
        .from('customers')
        .select('id, phone, full_name, email')
        .eq('phone', customerRecord.phone)
        .maybeSingle();
      if (selErr) throw new Error(`Customer lookup failed: ${selErr.message}`);
      if (existing) return existing.id;

      const { data: inserted, error: insErr } = await supabase
        .from('customers')
        .insert(customerRecord)
        .select('id')
        .single();
      if (insErr) throw new Error(`Customer insert failed: ${insErr.message}`);
      return inserted.id;
    },

    async upsertOrderBundle(bundle) {
      const { error: ordErr } = await supabase
        .from('orders')
        .upsert(bundle.orderRecord, { onConflict: 'order_number' });
      if (ordErr) throw new Error(`Order upsert failed (${bundle.orderRecord.order_number}): ${ordErr.message}`);

      if (bundle.itemRecords.length > 0) {
        const { error: itemErr } = await supabase
          .from('order_items')
          .upsert(bundle.itemRecords, { onConflict: 'id' });
        if (itemErr) throw new Error(`Order items upsert failed: ${itemErr.message}`);
      }

      const { error: payErr } = await supabase
        .from('payment_transactions')
        .upsert(bundle.paymentRecord, { onConflict: 'id' });
      if (payErr) throw new Error(`Payment upsert failed: ${payErr.message}`);

      const { error: prtErr } = await supabase
        .from('printer_jobs')
        .upsert(bundle.printerJobRecord, { onConflict: 'id' });
      if (prtErr) throw new Error(`Printer job upsert failed: ${prtErr.message}`);
    },

    async updateBrandOrderSeq(brandId, seq) {
      const { error } = await supabase.from('brands').update({ order_seq: seq }).eq('id', brandId);
      if (error) throw new Error(`Failed to align brands.order_seq: ${error.message}`);
    },

    async fetchTargetSnapshot(brandId) {
      const [{ data: orders, error: oErr }, { data: items, error: iErr }, { data: payments, error: pErr }, { data: jobs, error: jErr }, { data: brand, error: bErr }] =
        await Promise.all([
          supabase.from('orders').select('id, order_number, brand_id, outlet_id, customer_id, total_paise').eq('brand_id', brandId),
          supabase.from('order_items').select('id, order_id'),
          supabase.from('payment_transactions').select('id, order_id, brand_id, outlet_id, provider_payment_id, amount_paise').eq('brand_id', brandId),
          supabase.from('printer_jobs').select('id, order_id, brand_id, outlet_id, status').eq('brand_id', brandId),
          supabase.from('brands').select('id, order_seq').eq('id', brandId).single(),
        ]);
      if (oErr || iErr || pErr || jErr || bErr) {
        throw new Error((oErr || iErr || pErr || jErr || bErr).message);
      }
      const orderIds = new Set((orders || []).map((o) => o.id));
      return {
        orders: orders || [],
        orderItems: (items || []).filter((i) => orderIds.has(i.order_id)),
        paymentTransactions: payments || [],
        printerJobs: jobs || [],
        brandOrderSeq: Number(brand?.order_seq || 0),
      };
    },
  };
}

/**
 * Validates and migrates a batch of MongoDB order documents without silently discarding failures.
 */
async function migrateOrdersBatch(
  sourceDocs,
  { brandId, outletId, currentBrandSeq = 0, mongoMaxSeq = 0, apply = false, targetStore = null }
) {
  const seenOrderIds = new Set();
  const seenPaymentIds = new Set();
  const transformed = [];
  const rejected = [];
  const warnings = [];
  let highestSeq = Math.max(Number(currentBrandSeq || 0), Number(mongoMaxSeq || 0));

  for (const doc of sourceDocs) {
    const check = validateMongoOrderForMigration(doc, seenOrderIds, seenPaymentIds);
    if (check.sanitizedRef.orderId) seenOrderIds.add(check.sanitizedRef.orderId);
    if (check.sanitizedRef.paymentId) seenPaymentIds.add(check.sanitizedRef.paymentId);

    if (!check.valid) {
      rejected.push({
        orderId: check.sanitizedRef.orderId,
        paymentId: check.sanitizedRef.paymentId,
        maskedPhone: check.sanitizedRef.maskedPhone,
        reasons: check.errors,
      });
      continue;
    }

    if (check.warnings.length > 0) {
      warnings.push({ orderId: check.sanitizedRef.orderId, warnings: check.warnings });
    }

    const match = String(doc.orderId || '').match(/^TBH-(\d+)$/);
    if (match) highestSeq = Math.max(highestSeq, Number(match[1]));

    let resolvedCustomerId = null;
    if (apply && targetStore) {
      const prelim = transformMongoOrderToPostgresRecords(doc, { brandId, outletId });
      try {
        resolvedCustomerId = await targetStore.resolveOrCreateCustomer(prelim.customerRecord);
      } catch (err) {
        rejected.push({
          orderId: check.sanitizedRef.orderId,
          paymentId: check.sanitizedRef.paymentId,
          maskedPhone: check.sanitizedRef.maskedPhone,
          reasons: [`Customer upsert error: ${err.message}`],
        });
        continue;
      }
    }

    const bundle = transformMongoOrderToPostgresRecords(doc, {
      brandId,
      outletId,
      customerIdOverride: resolvedCustomerId,
    });

    if (apply && targetStore) {
      try {
        await targetStore.upsertOrderBundle(bundle);
      } catch (err) {
        rejected.push({
          orderId: check.sanitizedRef.orderId,
          paymentId: check.sanitizedRef.paymentId,
          maskedPhone: check.sanitizedRef.maskedPhone,
          reasons: [`Bundle upsert error: ${err.message}`],
        });
        continue;
      }
    }

    transformed.push(bundle);
  }

  if (apply && targetStore && transformed.length > 0) {
    await targetStore.updateBrandOrderSeq(brandId, highestSeq);
  }

  return {
    totalSourceDocs: sourceDocs.length,
    migratedCount: transformed.length,
    rejectedCount: rejected.length,
    highestSeq,
    transformed,
    rejected,
    warnings,
  };
}

/**
 * Reconciles MongoDB source documents against PostgreSQL target rows and flags any drift or orphans.
 */
function reconcileSourceAndTarget(sourceDocs, targetSnapshot, { brandId, outletId, expectedMinSeq = 0 }) {
  const seenOrderIds = new Set();
  const seenPaymentIds = new Set();
  const validSource = [];
  const rejectedSource = [];
  const uniqueSourcePhones = new Set();
  const sourcePaymentRefs = new Set();
  let sourceTotalPaiseSum = 0;

  for (const doc of sourceDocs) {
    const check = validateMongoOrderForMigration(doc, seenOrderIds, seenPaymentIds);
    if (check.sanitizedRef.orderId) seenOrderIds.add(check.sanitizedRef.orderId);
    if (check.sanitizedRef.paymentId) seenPaymentIds.add(check.sanitizedRef.paymentId);
    if (!check.valid) {
      rejectedSource.push(check);
      continue;
    }
    validSource.push(doc);
    uniqueSourcePhones.add(normalizeLegacyPhone(doc.phone, doc.orderId));
    if (doc.paymentId) sourcePaymentRefs.add(String(doc.paymentId).trim());
    sourceTotalPaiseSum += Math.round(Number(doc.total || 0) * 100);
  }

  const targetOrders = targetSnapshot.orders || [];
  const targetOrderByNum = new Map();
  const duplicateOrderNumbers = [];
  for (const o of targetOrders) {
    if (targetOrderByNum.has(o.order_number)) duplicateOrderNumbers.push(o.order_number);
    targetOrderByNum.set(o.order_number, o);
  }

  const missingOrderNumbers = [];
  const targetOrderIds = new Set();
  const uniqueTargetCustomers = new Set();
  let targetTotalPaiseSum = 0;
  let brandMismatchCount = 0;
  let outletMismatchCount = 0;

  for (const doc of validSource) {
    const tOrder = targetOrderByNum.get(doc.orderId);
    if (!tOrder) {
      missingOrderNumbers.push(doc.orderId);
      continue;
    }
    targetOrderIds.add(tOrder.id);
    if (tOrder.customer_id) uniqueTargetCustomers.add(tOrder.customer_id);
    targetTotalPaiseSum += Number(tOrder.total_paise || 0);
    if (tOrder.brand_id !== brandId) brandMismatchCount += 1;
    if (tOrder.outlet_id !== outletId) outletMismatchCount += 1;
  }

  const targetPayments = (targetSnapshot.paymentTransactions || []).filter((p) => targetOrderIds.has(p.order_id));
  const targetPaymentRefs = new Set();
  const duplicatePaymentRefs = [];
  for (const p of targetPayments) {
    if (p.provider_payment_id) {
      if (targetPaymentRefs.has(p.provider_payment_id)) duplicatePaymentRefs.push(p.provider_payment_id);
      targetPaymentRefs.add(p.provider_payment_id);
    }
  }
  const missingPaymentRefs = [...sourcePaymentRefs].filter((ref) => !targetPaymentRefs.has(ref));

  const orphanedOrderItems = (targetSnapshot.orderItems || []).filter((it) => !targetOrderIds.has(it.order_id)).length;
  const orphanedPayments = (targetSnapshot.paymentTransactions || []).filter((p) => !targetOrderIds.has(p.order_id)).length;
  const orphanedPrinterJobs = (targetSnapshot.printerJobs || []).filter((j) => !targetOrderIds.has(j.order_id)).length;

  const seqAligned = Number(targetSnapshot.brandOrderSeq || 0) >= Number(expectedMinSeq || 0);
  const totalPaiseDelta = targetTotalPaiseSum - sourceTotalPaiseSum;

  const passed =
    rejectedSource.length === 0 &&
    missingOrderNumbers.length === 0 &&
    duplicateOrderNumbers.length === 0 &&
    missingPaymentRefs.length === 0 &&
    duplicatePaymentRefs.length === 0 &&
    totalPaiseDelta === 0 &&
    brandMismatchCount === 0 &&
    outletMismatchCount === 0 &&
    orphanedOrderItems === 0 &&
    seqAligned;

  return {
    passed,
    summary: {
      sourceTotalDocs: sourceDocs.length,
      sourceValidOrders: validSource.length,
      sourceRejectedCount: rejectedSource.length,
      targetMatchedOrdersCount: targetOrderIds.size,
      sourceUniqueCustomers: uniqueSourcePhones.size,
      targetMatchedCustomers: uniqueTargetCustomers.size,
      sourcePaymentRefsCount: sourcePaymentRefs.size,
      targetMatchedPaymentsCount: targetPaymentRefs.size,
      sourceTotalPaiseSum,
      targetTotalPaiseSum,
      totalPaiseDelta,
      seqAligned,
      targetBrandOrderSeq: Number(targetSnapshot.brandOrderSeq || 0),
    },
    anomalies: {
      missingOrderNumbers,
      duplicateOrderNumbers,
      missingPaymentRefs,
      duplicatePaymentRefs,
      brandMismatchCount,
      outletMismatchCount,
      orphanedOrderItems,
      orphanedPayments,
      orphanedPrinterJobs,
    },
  };
}

function writeReconciliationArtifact(filename, payload) {
  const dir = path.resolve(process.cwd(), 'reconciliation-logs');
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, filename);
  fs.writeFileSync(target, JSON.stringify(payload, null, 2), 'utf8');
  return target;
}

async function runMigration({ apply = false, verify = false, exportOnly = false, exportPath = null } = {}) {
  const cfg = getEnvConfig();
  if (!cfg.mongoUri) {
    throw new Error('MONGODB_URI is required to read legacy TBH orders.');
  }

  await mongoose.connect(cfg.mongoUri);
  try {
    const mongoOrders = await Order.find({}).sort({ createdAt: 1 }).lean();
    const counterDoc = await mongoose.connection.collection('counters').findOne({ _id: 'orderId' });
    const mongoMaxSeq = Number(counterDoc?.seq || 0);

    if (exportOnly) {
      const targetFile = path.resolve(
        process.cwd(),
        exportPath || `migration-backups/tbh_mongo_backup_${Date.now()}.json`
      );
      fs.mkdirSync(path.dirname(targetFile), { recursive: true });
      fs.writeFileSync(
        targetFile,
        JSON.stringify(
          { exportedAt: new Date().toISOString(), counterSeq: mongoMaxSeq, orders: mongoOrders },
          null,
          2
        ),
        'utf8'
      );
      console.log(`Exported ${mongoOrders.length} MongoDB order(s) safely (PII omitted from stdout).`);
      return { exportedCount: mongoOrders.length, counterSeq: mongoMaxSeq };
    }

    let brandId = deterministicUuid('dry-run', 'tbh');
    let outletId = deterministicUuid('dry-run', 'tbh-outlet');
    let currentBrandSeq = 0;
    let targetStore = null;

    if (apply || verify) {
      const supabase = getSupabaseAdmin();
      const { data: brand, error: brandErr } = await supabase
        .from('brands')
        .select('id, order_seq')
        .eq('slug', 'tbh')
        .single();
      if (brandErr || !brand) throw new Error('TBH brand row must be seeded in Supabase first.');
      brandId = brand.id;
      currentBrandSeq = Number(brand.order_seq || 0);

      const { data: outlet, error: outletErr } = await supabase
        .from('outlets')
        .select('id')
        .eq('brand_id', brand.id)
        .limit(1)
        .single();
      if (outletErr || !outlet) throw new Error('At least one TBH outlet row is required in Supabase.');
      outletId = outlet.id;
      targetStore = createSupabaseTargetAdapter(supabase);
    }

    if (verify) {
      const snapshot = await targetStore.fetchTargetSnapshot(brandId);
      const report = reconcileSourceAndTarget(mongoOrders, snapshot, {
        brandId,
        outletId,
        expectedMinSeq: mongoMaxSeq,
      });
      const reportPath = writeReconciliationArtifact(`reconciliation_${Date.now()}.json`, report);
      console.log(`Reconciliation status: ${report.passed ? 'PASS' : 'FAIL'}`);
      console.log(JSON.stringify(report.summary));
      return { ...report, reportPath };
    }

    const result = await migrateOrdersBatch(mongoOrders, {
      brandId,
      outletId,
      currentBrandSeq,
      mongoMaxSeq,
      apply,
      targetStore,
    });

    if (result.rejectedCount > 0) {
      writeReconciliationArtifact(`rejected_records_${Date.now()}.json`, result.rejected);
    }

    console.log(
      `${apply ? 'APPLY' : 'DRY-RUN'}: source=${result.totalSourceDocs}, valid=${result.migratedCount}, rejected=${result.rejectedCount}, highestSeq=${result.highestSeq}`
    );

    return {
      count: result.migratedCount,
      rejectedCount: result.rejectedCount,
      highestSeq: result.highestSeq,
    };
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  const apply = process.argv.includes('--apply');
  const verify = process.argv.includes('--verify');
  const exportOnly = process.argv.includes('--export');
  const outArg = process.argv.find((a) => a.startsWith('--out='));
  const exportPath = outArg ? outArg.slice('--out='.length) : null;

  runMigration({ apply, verify, exportOnly, exportPath })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('❌ Migration script error:', err.message);
      process.exit(1);
    });
}

module.exports = {
  normalizeLegacyPhone,
  validateMongoOrderForMigration,
  transformMongoOrderToPostgresRecords,
  migrateOrdersBatch,
  reconcileSourceAndTarget,
  runMigration,
};
