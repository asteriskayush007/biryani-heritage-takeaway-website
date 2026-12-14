const mongoose = require('mongoose');

/**
 * Counter schema for auto-incrementing order numbers
 * Generates sequential IDs like TBH-0001, TBH-0002, etc.
 */
const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

const Counter = mongoose.model('Counter', counterSchema);

/**
 * Order Item sub-schema
 */
const orderItemSchema = new mongoose.Schema(
  {
    itemName: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true, min: 0 },
    plateSize: { type: String, enum: ['half', 'full'], default: 'full' },
  },
  { _id: false }
);

/**
 * Main Order schema
 * Stores complete order data after Razorpay payment verification
 */
const orderSchema = new mongoose.Schema(
  {
    // Unique sequential order ID (e.g., TBH-0001)
    orderId: {
      type: String,
      unique: true,
    },

    // Secure UUID for accessing the order (prevents IDOR)
    orderToken: {
      type: String,
      default: () => require('crypto').randomUUID(),
    },

    // Razorpay payment details
    razorpayOrderId: { type: String, required: true },
    paymentId: { type: String, required: true },
    signature: { type: String, required: true },

    // Customer details
    customerName: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    email: { type: String, trim: true, default: '' },
    takeawayTime: { type: String, required: true },
    note: { type: String, trim: true, default: '' },

    // Order items
    items: {
      type: [orderItemSchema],
      required: true,
      validate: {
        validator: (arr) => arr.length > 0,
        message: 'Order must have at least one item',
      },
    },

    // Pricing
    subtotal: { type: Number, required: true, min: 0 },
    gst: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },

    // Status flags
    paid: { type: Boolean, default: true },
    printed: { type: Boolean, default: false },
  },
  {
    timestamps: true, // Adds createdAt and updatedAt automatically
  }
);

/**
 * Pre-save hook: Auto-generate sequential orderId
 * Format: TBH-0001, TBH-0002, etc.
 */
orderSchema.pre('save', async function (next) {
  if (this.isNew && !this.orderId) {
    try {
      const counter = await Counter.findByIdAndUpdate(
        'orderId',
        { $inc: { seq: 1 } },
        { new: true, upsert: true }
      );
      this.orderId = `TBH-${String(counter.seq).padStart(4, '0')}`;
      next();
    } catch (error) {
      next(error);
    }
  } else {
    next();
  }
});

const Order = mongoose.model('Order', orderSchema);

module.exports = Order;
