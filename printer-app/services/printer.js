/**
 * Thermal Printer Service
 * 
 * Handles USB thermal printer detection and ESC/POS receipt printing.
 * Supports: Epson, XPrinter, POS-58, POS-80, TVS, Rongta
 */

const escpos = require('escpos');
escpos.USB = require('escpos-usb');

/**
 * Auto-detect and return a USB thermal printer device.
 * Returns null if no printer is found.
 */
function detectPrinter() {
  try {
    const devices = escpos.USB.findPrinter();
    if (devices && devices.length > 0) {
      return new escpos.USB();
    }
    return null;
  } catch (error) {
    console.error('Printer detection error:', error.message);
    return null;
  }
}

/**
 * Check if a USB thermal printer is connected
 */
function isPrinterConnected() {
  try {
    const devices = escpos.USB.findPrinter();
    return devices && devices.length > 0;
  } catch {
    return false;
  }
}

/**
 * Format a date object to a readable string
 */
function formatDate(dateStr) {
  const date = new Date(dateStr);
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Print a receipt for the given order data.
 * 
 * @param {Object} order - The order object from MongoDB
 * @returns {Promise<boolean>} - true if printed successfully
 */
function printReceipt(order) {
  return new Promise((resolve, reject) => {
    const device = detectPrinter();

    if (!device) {
      return reject(new Error('No USB thermal printer detected'));
    }

    const options = { encoding: 'GB18030', width: 48 };
    const printer = new escpos.Printer(device, options);

    device.open((err) => {
      if (err) {
        return reject(new Error(`Failed to open printer: ${err.message}`));
      }

      try {
        // ===== RECEIPT HEADER =====
        printer
          .align('CT')
          .style('B')
          .size(2, 2)
          .text('THE BIRYANI')
          .text('HERITAGE')
          .size(1, 1)
          .style('NORMAL')
          .text('================================')
          .feed(1);

        // ===== ORDER INFO =====
        printer
          .align('CT')
          .style('B')
          .text(`Order: ${order.orderId}`)
          .style('NORMAL')
          .text(formatDate(order.createdAt))
          .feed(1);

        // ===== CUSTOMER INFO =====
        printer
          .align('LT')
          .text(`Customer: ${order.customerName}`)
          .text(`Phone:    ${order.phone}`)
          .text(`Pickup:   ${order.takeawayTime}`);

        if (order.note) {
          printer.text(`Note:     ${order.note}`);
        }

        printer
          .text('--------------------------------')
          .feed(1);

        // ===== ORDER ITEMS =====
        printer
          .align('LT')
          .style('B')
          .text('ITEM                   QTY PRICE')
          .style('NORMAL')
          .text('--------------------------------');

        order.items.forEach((item) => {
          const name = item.itemName.substring(0, 22).padEnd(22);
          const qty = String(item.quantity).padStart(3);
          const price = String(item.price * item.quantity).padStart(6);
          printer.text(`${name} ${qty} ${price}`);
        });

        printer
          .text('--------------------------------')
          .feed(1);

        // ===== TOTALS =====
        printer
          .align('RT')
          .text(`Subtotal:  Rs.${String(order.subtotal).padStart(7)}`)
          .text(`GST (5%):  Rs.${String(order.gst).padStart(7)}`)
          .text('--------------------------------')
          .style('B')
          .size(1, 1)
          .text(`TOTAL:     Rs.${String(order.total).padStart(7)}`)
          .style('NORMAL')
          .size(1, 1)
          .feed(1);

        // ===== PAYMENT STATUS =====
        printer
          .align('CT')
          .text('================================')
          .style('B')
          .text('PAID ONLINE')
          .style('NORMAL')
          .text('================================')
          .feed(1);

        // ===== FOOTER =====
        printer
          .align('CT')
          .text('Thank you for choosing')
          .text('The Biryani Heritage!')
          .text('Visit us again :)')
          .feed(3)
          .cut()
          .close(() => {
            console.log(`Receipt printed for order ${order.orderId}`);
            resolve(true);
          });
      } catch (printError) {
        try { device.close(); } catch {}
        reject(new Error(`Print error: ${printError.message}`));
      }
    });
  });
}

module.exports = {
  detectPrinter,
  isPrinterConnected,
  printReceipt,
};
