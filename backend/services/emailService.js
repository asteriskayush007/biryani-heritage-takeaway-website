const nodemailer = require('nodemailer');
const { escapeHtml } = require('../utils/crypto');

function createTransporter() {
  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.SMTP_EMAIL,
      pass: process.env.SMTP_PASSWORD,
    },
  });
}

function buildReceiptHTML({ order, brand }) {
  const brandTitle = escapeHtml((brand?.name || order.brandName || 'THE BIRYANI HERITAGE').toUpperCase());
  const accentColor = brand?.accent_hex || '#FF7900';
  const orderNumber = escapeHtml(order.orderId || order.order_number);
  const customerName = escapeHtml(order.customerName);
  const phone = escapeHtml(order.phone);
  const takeawayOrAddress = escapeHtml(order.takeawayTime || order.deliveryAddressLabel || 'ASAP');
  const note = escapeHtml(order.note);

  const itemsHTML = (order.items || [])
    .map(
      (item) => `
      <tr>
        <td style="padding: 10px 0; border-bottom: 1px solid #f0f0f0; font-size: 15px; color: #333;">
          ${escapeHtml(item.itemName)} x${Number(item.quantity)}
        </td>
        <td style="padding: 10px 0; border-bottom: 1px solid #f0f0f0; font-size: 15px; color: #333; text-align: right; font-weight: 600;">
          ₹${Number(item.price) * Number(item.quantity)}
        </td>
      </tr>`
    )
    .join('');

  const gstLabel = order.gst > 0 ? 'GST / Taxes' : 'GST (0%)';
  const paidBadge =
    order.paymentMethod === 'cod'
      ? 'CASH ON DELIVERY'
      : order.isFreeReward
      ? 'LOYALTY 9TH FREE REWARD'
      : 'PAID ONLINE';

  return `
  <!DOCTYPE html>
  <html>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
  </head>
  <body style="margin: 0; padding: 0; background-color: #f7f5f0; font-family: 'Segoe UI', Arial, sans-serif;">
    <div style="max-width: 480px; margin: 30px auto; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.08);">
      <div style="background: ${escapeHtml(accentColor)}; padding: 28px 24px; text-align: center;">
        <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 700; letter-spacing: 1px;">
          ${brandTitle}
        </h1>
        <p style="margin: 8px 0 0; color: rgba(255,255,255,0.9); font-size: 13px; letter-spacing: 2px;">
          ORDER RECEIPT
        </p>
      </div>
      <div style="background: #FFF8F0; padding: 14px 24px; text-align: center; border-bottom: 1px solid #FFE8CC;">
        <span style="font-size: 14px; color: ${escapeHtml(accentColor)}; font-weight: 700;">
          Order ${orderNumber}
        </span>
      </div>
      <div style="padding: 24px;">
        <div style="margin-bottom: 20px; padding-bottom: 20px; border-bottom: 2px dashed #e8e8e8;">
          <table style="width: 100%; border-collapse: collapse;">
            <tr>
              <td style="padding: 6px 0; font-size: 14px; color: #888;">Customer</td>
              <td style="padding: 6px 0; font-size: 15px; color: #222; text-align: right; font-weight: 600;">${customerName}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; font-size: 14px; color: #888;">Phone</td>
              <td style="padding: 6px 0; font-size: 15px; color: #222; text-align: right; font-weight: 600;">${phone}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; font-size: 14px; color: #888;">Fulfillment</td>
              <td style="padding: 6px 0; font-size: 15px; color: #222; text-align: right; font-weight: 600;">${takeawayOrAddress}</td>
            </tr>
            ${note ? `<tr><td style="padding: 6px 0; font-size: 14px; color: #888;">Note</td><td style="padding: 6px 0; font-size: 14px; color: #555; text-align: right; font-style: italic;">${note}</td></tr>` : ''}
          </table>
        </div>
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
          <tr>
            <td style="padding: 8px 0; font-size: 12px; color: #999; text-transform: uppercase; border-bottom: 2px solid #222;">Item</td>
            <td style="padding: 8px 0; font-size: 12px; color: #999; text-transform: uppercase; border-bottom: 2px solid #222; text-align: right;">Price</td>
          </tr>
          ${itemsHTML}
        </table>
        <div style="border-top: 2px dashed #e8e8e8; padding-top: 16px;">
          <table style="width: 100%; border-collapse: collapse;">
            <tr>
              <td style="padding: 6px 0; font-size: 14px; color: #666;">Subtotal</td>
              <td style="padding: 6px 0; font-size: 14px; color: #333; text-align: right;">₹${Number(order.subtotal)}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; font-size: 14px; color: #666;">${gstLabel}</td>
              <td style="padding: 6px 0; font-size: 14px; color: #333; text-align: right;">₹${Number(order.gst)}</td>
            </tr>
            ${order.discount > 0 ? `<tr><td style="padding: 6px 0; font-size: 14px; color: #2e7d32;">Discount</td><td style="padding: 6px 0; font-size: 14px; color: #2e7d32; text-align: right;">-₹${Number(order.discount)}</td></tr>` : ''}
            <tr>
              <td style="padding: 12px 0 6px; font-size: 20px; color: #222; font-weight: 700; border-top: 2px solid #222;">TOTAL</td>
              <td style="padding: 12px 0 6px; font-size: 20px; color: ${escapeHtml(accentColor)}; font-weight: 700; text-align: right; border-top: 2px solid #222;">₹${Number(order.total)}</td>
            </tr>
          </table>
        </div>
        <div style="margin-top: 20px; text-align: center;">
          <span style="display: inline-block; background: #e8f5e9; color: #2e7d32; padding: 8px 24px; border-radius: 20px; font-size: 13px; font-weight: 700;">
            ${paidBadge}
          </span>
        </div>
      </div>
    </div>
  </body>
  </html>`;
}

function buildReceiptText({ order, brand }) {
  const brandTitle = (brand?.name || order.brandName || 'THE BIRYANI HERITAGE').toUpperCase();
  const divider = '----------------------------';
  const items = (order.items || [])
    .map((item) => `${item.itemName} x${item.quantity} - Rs.${item.price * item.quantity}`)
    .join('\n');

  return `
${brandTitle}
Order: ${order.orderId || order.order_number}
${divider}
Customer: ${order.customerName}
Phone: ${order.phone}
Fulfillment: ${order.takeawayTime || order.deliveryAddressLabel || 'ASAP'}
${order.note ? `Note: ${order.note}` : ''}
${divider}
${items}
${divider}
Subtotal: Rs.${order.subtotal}
GST: Rs.${order.gst}
${order.discount > 0 ? `Discount: -Rs.${order.discount}\n` : ''}TOTAL: Rs.${order.total}
  `.trim();
}

async function sendReceiptEmails(order, brand = null) {
  try {
    if (!process.env.SMTP_EMAIL || !process.env.SMTP_PASSWORD) {
      return { sent: false, skipped: true };
    }

    const transporter = createTransporter();
    const sellerEmail = brand?.support_email || process.env.SELLER_EMAIL || process.env.SMTP_EMAIL;
    const brandName = brand?.name || order.brandName || 'The Biryani Heritage';

    const html = buildReceiptHTML({ order, brand });
    const text = buildReceiptText({ order, brand });

    if (order.email) {
      await transporter.sendMail({
        from: `"${brandName}" <${process.env.SMTP_EMAIL}>`,
        to: order.email,
        subject: `Order ${order.orderId || order.order_number} Confirmed — ${brandName}`,
        html,
        text,
      });
    }

    await transporter.sendMail({
      from: `"${brandName} Orders" <${process.env.SMTP_EMAIL}>`,
      to: sellerEmail,
      subject: `New Order ${order.orderId || order.order_number} — ₹${order.total} | ${order.customerName}`,
      html,
      text,
    });

    return { sent: true, skipped: false };
  } catch (error) {
    console.error('❌ Email send error:', error.message);
    return { sent: false, error: error.message };
  }
}

module.exports = {
  buildReceiptHTML,
  buildReceiptText,
  sendReceiptEmails,
};
