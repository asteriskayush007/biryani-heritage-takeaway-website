const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  normalizeLegacyPhone,
  validateMongoOrderForMigration,
  transformMongoOrderToPostgresRecords,
  migrateOrdersBatch,
  reconcileSourceAndTarget,
} = require('../scripts/migrateMongoToSupabase');

function createMockTargetStore({ seededCustomers = [], initialBrandSeq = 0 } = {}) {
  const state = {
    customers: [...seededCustomers],
    orders: [],
    orderItems: [],
    paymentTransactions: [],
    printerJobs: [],
    brandOrderSeq: initialBrandSeq,
  };

  return {
    state,
    async resolveOrCreateCustomer(rec) {
      const existing = state.customers.find((c) => c.phone === rec.phone);
      if (existing) return existing.id;
      state.customers.push({ ...rec });
      return rec.id;
    },
    async upsertOrderBundle(bundle) {
      const oIdx = state.orders.findIndex((o) => o.order_number === bundle.orderRecord.order_number);
      if (oIdx >= 0) state.orders[oIdx] = { ...bundle.orderRecord };
      else state.orders.push({ ...bundle.orderRecord });

      for (const it of bundle.itemRecords) {
        const iIdx = state.orderItems.findIndex((x) => x.id === it.id);
        if (iIdx >= 0) state.orderItems[iIdx] = { ...it };
        else state.orderItems.push({ ...it });
      }

      const pIdx = state.paymentTransactions.findIndex((x) => x.id === bundle.paymentRecord.id);
      if (pIdx >= 0) state.paymentTransactions[pIdx] = { ...bundle.paymentRecord };
      else state.paymentTransactions.push({ ...bundle.paymentRecord });

      const jIdx = state.printerJobs.findIndex((x) => x.id === bundle.printerJobRecord.id);
      if (jIdx >= 0) state.printerJobs[jIdx] = { ...bundle.printerJobRecord };
      else state.printerJobs.push({ ...bundle.printerJobRecord });
    },
    async updateBrandOrderSeq(_brandId, seq) {
      state.brandOrderSeq = seq;
    },
  };
}

describe('Phase 7 Data Migration & Reconciliation Verification Suite', () => {
  const brandId = '20000000-0000-0000-0000-000000000001';
  const outletId = '30000000-0000-0000-0000-000000000001';

  it('Normalizes phone numbers, validates totals, and rejects corrupted/duplicate records without silent discard', async () => {
    assert.equal(normalizeLegacyPhone('9919121513'), '+919919121513');
    assert.equal(normalizeLegacyPhone('+91 9876543210'), '+919876543210');

    const docs = [
      {
        orderId: 'TBH-0010',
        orderToken: '11111111-1111-4111-8111-111111111110',
        razorpayOrderId: 'order_rzp_10',
        paymentId: 'pay_rzp_10',
        signature: 'sig10',
        customerName: 'Valid Buyer',
        phone: '9919121513',
        takeawayTime: '8:00 PM',
        items: [{ itemName: 'Awadhi Mutton Biryani', quantity: 2, price: 220, plateSize: 'half' }],
        subtotal: 440,
        gst: 0,
        total: 440,
        paid: true,
        printed: true,
      },
      // Duplicate orderId + duplicate paymentId
      {
        orderId: 'TBH-0010',
        razorpayOrderId: 'order_rzp_dup',
        paymentId: 'pay_rzp_10',
        customerName: 'Duplicate Row',
        phone: '9919121514',
        takeawayTime: '8:10 PM',
        items: [{ itemName: 'Chicken Biryani', quantity: 1, price: 170, plateSize: 'half' }],
        subtotal: 170,
        gst: 0,
        total: 170,
        paid: true,
      },
      // Mismatched total & empty items
      {
        orderId: 'TBH-0011',
        razorpayOrderId: 'order_rzp_11',
        paymentId: 'pay_rzp_11',
        customerName: 'Broken Row',
        phone: '9919121515',
        takeawayTime: '8:15 PM',
        items: [{ itemName: 'Galauti Kebab', quantity: 1, price: 150, plateSize: 'half' }],
        subtotal: 150,
        gst: 0,
        total: 999,
        paid: true,
      },
    ];

    const res = await migrateOrdersBatch(docs, { brandId, outletId, apply: false });
    assert.equal(res.totalSourceDocs, 3);
    assert.equal(res.migratedCount, 1);
    assert.equal(res.rejectedCount, 2);
    assert.equal(res.rejected[0].orderId, 'TBH-0010');
    assert.match(res.rejected[0].reasons.join(' '), /Duplicate orderId/);
    assert.equal(res.rejected[1].orderId, 'TBH-0011');
    assert.match(res.rejected[1].reasons.join(' '), /mismatches total/);

    // Single check helper catches invalid empty items
    const badCheck = validateMongoOrderForMigration({ orderId: 'TBH-9999', items: [] });
    assert.equal(badCheck.valid, false);
  });

  it('Preserves existing Supabase customer UUID on phone match, executes idempotent apply, and passes full reconciliation', async () => {
    const existingCustId = 'cust-existing-otp-uuid';
    const targetStore = createMockTargetStore({
      seededCustomers: [{ id: existingCustId, phone: '+919919121513', full_name: 'OTP User' }],
      initialBrandSeq: 5,
    });

    const sourceDocs = [
      {
        orderId: 'TBH-0041',
        orderToken: 'aaaa1111-1111-4111-8111-111111111141',
        razorpayOrderId: 'order_41',
        paymentId: 'pay_41',
        signature: 'sig41',
        customerName: 'Legacy Buyer',
        phone: '9919121513', // Matches seeded OTP customer
        takeawayTime: '7:00 PM',
        items: [{ itemName: 'Awadhi Mutton Biryani', quantity: 1, price: 420, plateSize: 'full' }],
        subtotal: 420,
        gst: 21,
        total: 441,
        paid: true,
        printed: true,
        createdAt: '2026-10-01T12:00:00Z',
        updatedAt: '2026-10-01T12:03:00Z',
      },
      {
        orderId: 'TBH-0042',
        orderToken: 'bbbb2222-2222-4222-8222-222222222242',
        razorpayOrderId: 'order_42',
        paymentId: 'pay_42',
        signature: 'sig42',
        customerName: 'New Legacy Buyer',
        phone: '9876543210',
        takeawayTime: '8:30 PM',
        items: [
          { itemName: 'Lucknowi Dum Chicken Biryani', quantity: 2, price: 170, plateSize: 'half' },
        ],
        subtotal: 340,
        gst: 0,
        total: 340,
        paid: true,
        printed: false,
        createdAt: '2026-10-02T14:00:00Z',
      },
    ];

    const run1 = await migrateOrdersBatch(sourceDocs, {
      brandId,
      outletId,
      currentBrandSeq: 5,
      mongoMaxSeq: 40,
      apply: true,
      targetStore,
    });
    assert.equal(run1.migratedCount, 2);
    assert.equal(run1.rejectedCount, 0);
    assert.equal(run1.highestSeq, 42);

    // Run a second time to prove strict idempotency (zero duplicate orders/items/payments/jobs)
    const run2 = await migrateOrdersBatch(sourceDocs, {
      brandId,
      outletId,
      currentBrandSeq: targetStore.state.brandOrderSeq,
      mongoMaxSeq: 40,
      apply: true,
      targetStore,
    });
    assert.equal(run2.migratedCount, 2);
    assert.equal(targetStore.state.orders.length, 2);
    assert.equal(targetStore.state.orderItems.length, 2);
    assert.equal(targetStore.state.paymentTransactions.length, 2);
    assert.equal(targetStore.state.printerJobs.length, 2);
    assert.equal(targetStore.state.orders[0].customer_id, existingCustId);
    assert.equal(targetStore.state.printerJobs[0].status, 'printed');
    assert.equal(targetStore.state.printerJobs[1].status, 'queued');

    const reconciliation = reconcileSourceAndTarget(sourceDocs, targetStore.state, {
      brandId,
      outletId,
      expectedMinSeq: 42,
    });
    assert.equal(reconciliation.passed, true);
    assert.equal(reconciliation.summary.sourceTotalPaiseSum, 78100);
    assert.equal(reconciliation.summary.targetTotalPaiseSum, 78100);
    assert.equal(reconciliation.summary.totalPaiseDelta, 0);
    assert.deepEqual(reconciliation.anomalies.missingOrderNumbers, []);

    // Verify reconciliation catches missing records cleanly
    const brokenSnapshot = {
      ...targetStore.state,
      orders: targetStore.state.orders.slice(0, 1),
    };
    const failedRec = reconcileSourceAndTarget(sourceDocs, brokenSnapshot, {
      brandId,
      outletId,
      expectedMinSeq: 42,
    });
    assert.equal(failedRec.passed, false);
    assert.deepEqual(failedRec.anomalies.missingOrderNumbers, ['TBH-0042']);
  });

  it('Requires explicit brandId and outletId foreign keys in transformation helper', () => {
    assert.throws(
      () =>
        transformMongoOrderToPostgresRecords(
          { orderId: 'TBH-1', items: [] },
          { brandId: '', outletId: '' }
        ),
      /brandId and outletId foreign keys are required/
    );
  });
});
