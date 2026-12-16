import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useMenu } from '../context/MenuContext';
import { useCustomerAuth } from '../context/CustomerAuthContext';
import { tbhApi } from '../lib/tbhApi';
import { ChevronLeft, MapPin, Clock } from 'lucide-react';

const loadRazorpayScript = () => {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
};

export default function Checkout() {
  const { cart, cartTotal, cartItemCount, clearCart, appliedCoupon } = useCart();
  const { outlet, razorpayKeyId } = useMenu();
  const { customer } = useCustomerAuth();
  const navigate = useNavigate();
  const isOrderSuccessRef = useRef(false);

  const [formData, setFormData] = useState({
    countryCode: '+91 India',
    phone: '',
    email: '',
    firstName: '',
    lastName: '',
    pickupTime: '',
    note: ''
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [availableTimes, setAvailableTimes] = useState([]);
  const [serverQuote, setServerQuote] = useState(null);
  const [paymentError, setPaymentError] = useState('');

  useEffect(() => {
    if (!customer) return;
    const parts = String(customer.full_name || '').trim().split(/\s+/);
    const first = parts[0] || '';
    const last = parts.slice(1).join(' ');
    const cleanPhone = String(customer.phone || '').replace(/^\+91/, '');
    setFormData((prev) => ({
      ...prev,
      firstName: prev.firstName || first,
      lastName: prev.lastName || last,
      phone: prev.phone || cleanPhone,
      email: prev.email || customer.email || '',
    }));
  }, [customer]);

  useEffect(() => {
    if (cart.length === 0 && !isOrderSuccessRef.current) {
      navigate('/cart');
    }

    // Generate pickup times
    const generatePickupTimes = () => {
      const times = [];
      const now = new Date();

      // Set a 30-minute buffer
      const bufferTime = new Date(now.getTime() + 30 * 60000);

      let current = new Date(now);
      current.setHours(6, 0, 0, 0); // 6:00 AM

      const endTime = new Date(now);
      endTime.setHours(23, 30, 0, 0); // 11:30 PM

      // Start generating from 6:00 AM
      while (current <= endTime) {
        if (current >= bufferTime) {
          const hours = current.getHours();
          const minutes = current.getMinutes();
          const ampm = hours >= 12 ? 'PM' : 'AM';
          const formattedHours = hours % 12 || 12;
          const formattedMinutes = minutes < 10 ? '0' + minutes : minutes;

          times.push(`${formattedHours}:${formattedMinutes} ${ampm}`);
        }
        current = new Date(current.getTime() + 15 * 60000); // 15-minute intervals
      }
      return times;
    };

    const times = generatePickupTimes();
    setAvailableTimes(times);
    if (times.length > 0) {
      setFormData(prev => ({ ...prev, pickupTime: times[0] }));
    }
  }, [cart, navigate]);

  useEffect(() => {
    if (!outlet?.id || cart.length === 0) return;
    tbhApi
      .quoteCart({
        outletId: outlet.id,
        couponCode: appliedCoupon || null,
        items: cart.map((item) => ({
          productId: item.backendProductId || undefined,
          itemName: item.name,
          quantity: item.quantity,
          plateSize: item.plateSize || 'full',
        })),
      })
      .then((q) => setServerQuote(q))
      .catch(() => setServerQuote(null));
  }, [cart, outlet?.id, appliedCoupon]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setPaymentError('');

    const isScriptLoaded = await loadRazorpayScript();

    if (!isScriptLoaded) {
      setPaymentError('Razorpay SDK failed to load. Please check your connection and retry.');
      setIsSubmitting(false);
      return;
    }

    try {
      const orderItems = cart.map((item) => ({
        ...(item.backendProductId ? { productId: item.backendProductId } : {}),
        itemName: item.name,
        quantity: item.quantity,
        plateSize: item.plateSize || 'full',
      }));

      // ===== STEP 1: Create server-priced Razorpay order via Central Backend =====
      const createData = await tbhApi.createPickupRazorpayOrder({
        items: orderItems,
        couponCode: appliedCoupon || null,
        outletId: outlet?.id || null,
      });

      const { id: razorpayOrderId, amount, currency } = createData.order;
      const publicKey = razorpayKeyId || import.meta.env.VITE_RAZORPAY_KEY_ID;

      // ===== STEP 2: Open Razorpay checkout popup =====
      const options = {
        key: publicKey,
        amount,
        currency,
        name: "The Biryani Heritage",
        description: "Pickup / Takeaway Order Payment",
        image: "/images/logo.png",
        order_id: razorpayOrderId,

        // ===== STEP 3: Handle payment authorization & verify signature server-side =====
        handler: async function (response) {
          try {
            const verifyData = await tbhApi.verifyPickupPayment({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              customerName: `${formData.firstName} ${formData.lastName}`.trim(),
              phone: formData.phone,
              email: formData.email,
              takeawayTime: formData.pickupTime,
              note: formData.note,
              items: orderItems,
              couponCode: appliedCoupon || null,
              outletId: outlet?.id || null,
            });

            if (verifyData.success) {
              isOrderSuccessRef.current = true;
              const savedOrders = JSON.parse(localStorage.getItem('biryani-heritage-orders') || '[]');
              savedOrders.unshift({ id: verifyData.orderId, token: verifyData.orderToken });
              localStorage.setItem('biryani-heritage-orders', JSON.stringify(savedOrders));

              sessionStorage.setItem('lastOrder', JSON.stringify({
                orderId: verifyData.orderId,
                pickupTime: formData.pickupTime,
              }));

              clearCart();

              setTimeout(() => {
                navigate('/order-success', {
                  state: {
                    orderId: verifyData.orderId,
                    pickupTime: formData.pickupTime,
                  },
                  replace: true,
                });
              }, 300);
            } else {
              setPaymentError('Payment verification failed. Please retry or contact support.');
            }
          } catch (error) {
            console.error('Verification error:', error);
            setPaymentError(error?.message || 'Unable to verify payment signature. Order was not finalized.');
          }
        },

        prefill: {
          name: `${formData.firstName} ${formData.lastName}`,
          email: formData.email,
          contact: formData.phone,
        },
        notes: {
          pickup_time: formData.pickupTime,
          customer_note: formData.note
        },
        theme: {
          color: "#FF7900"
        }
      };

      if (!options.key) {
        setPaymentError('Razorpay public key is missing from server brand configuration or .env.');
        setIsSubmitting(false);
        return;
      }

      const paymentObject = new window.Razorpay(options);
      paymentObject.on('payment.failed', function (response) {
        setPaymentError(`Payment failed: ${response.error?.description || 'Transaction declined'}. You can safely retry.`);
      });
      paymentObject.open();
    } catch (error) {
      console.error('Error during checkout:', error);
      setPaymentError(error?.message || 'Could not initialize payment order. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const subtotal = serverQuote ? Math.round(serverQuote.subtotalPaise / 100) : cartTotal;
  const discount = serverQuote ? Math.round((serverQuote.discountPaise || 0) / 100) : 0;
  const tax = serverQuote ? Math.round((serverQuote.taxPaise || 0) / 100) : 0;
  const total = serverQuote ? Math.round(serverQuote.totalPaise / 100) : cartTotal;

  return (
    <div className="min-h-screen pt-28 pb-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

        {/* Back Button & Logo */}
        <div className="flex items-center justify-between mb-8">
          <Link to="/cart" className="w-10 h-10 bg-[#FDFBF7] hover:bg-gray-200 rounded-full flex items-center justify-center transition-colors">
            <ChevronLeft size={24} className="text-gray-900" />
          </Link>
          <img src="/images/logo.png" alt="Logo" className="h-12 object-contain" />
          <div className="w-10"></div> {/* Spacer to center logo */}
        </div>

        <div className="bg-[#FDFBF7] p-8 lg:p-12 rounded-3xl shadow-2xl border border-white/50">
          <div className="flex flex-col lg:flex-row gap-12 lg:gap-24">

            {/* Left Column - Contact */}
            <div className="w-full lg:w-1/2">
              <h1 className="text-3xl font-bold text-gray-900 mb-8">Checkout</h1>

              <div className="border-t border-gray-200 pt-8 mb-8">
                <h2 className="text-xl font-bold text-gray-900 mb-6">Contact</h2>

                <form id="checkout-form" onSubmit={handlePlaceOrder} className="space-y-4">
                  <div className="flex gap-4">
                    <select
                      name="countryCode"
                      value={formData.countryCode}
                      onChange={handleInputChange}
                      className="w-1/3 p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#FF7900] focus:border-transparent outline-none bg-white"
                    >
                      <option>+91 India</option>
                    </select>
                    <input
                      type="tel"
                      name="phone"
                      placeholder="Phone number"
                      value={formData.phone}
                      onChange={handleInputChange}
                      required
                      className="w-2/3 p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#FF8500] focus:border-transparent outline-none bg-white"
                    />
                  </div>

                  <input
                    type="email"
                    name="email"
                    placeholder="Email address for receipt"
                    value={formData.email}
                    onChange={handleInputChange}
                    required
                    className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#FF8500] focus:border-transparent outline-none bg-white"
                  />

                  <div className="flex gap-4">
                    <input
                      type="text"
                      name="firstName"
                      placeholder="First name"
                      value={formData.firstName}
                      onChange={handleInputChange}
                      required
                      className="w-1/2 p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#FF8500] focus:border-transparent outline-none bg-white"
                    />
                    <input
                      type="text"
                      name="lastName"
                      placeholder="Last name"
                      value={formData.lastName}
                      onChange={handleInputChange}
                      required
                      className="w-1/2 p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#FF8500] focus:border-transparent outline-none bg-white"
                    />
                  </div>

                  <p className="text-xs text-gray-500 mt-4 leading-relaxed">
                    By providing your contact info, you agree to receive order-related texts and email receipts.
                  </p>
                </form>
              </div>
            </div>

            {/* Right Column - Summary & Pickup */}
            <div className="w-full lg:w-1/2">

              {/* Pickup At */}
              <div className="mb-10">
                <h2 className="text-xl font-bold text-gray-900 mb-6">Pickup at</h2>

                <div className="flex gap-4 mb-6">
                  <MapPin className="text-gray-500 flex-shrink-0 mt-1" size={20} />
                  <div>
                    <p className="font-medium text-gray-900">The Biryani Heritage</p>
                    <p className="text-gray-500 text-sm mt-1 leading-relaxed">
                      Power House Chauraha, opposite Shakuntalam<br />
                      Hotel Sector G, LDA Colony, Lucknow, City 10001
                    </p>
                  </div>
                </div>

                <div className="flex gap-4 items-center">
                  <Clock className="text-gray-500 flex-shrink-0" size={20} />
                  {availableTimes.length > 0 ? (
                    <select
                      name="pickupTime"
                      value={formData.pickupTime}
                      onChange={handleInputChange}
                      className="flex-grow p-2 border-b border-gray-300 focus:border-[#FF7900] outline-none bg-transparent text-gray-900 font-medium"
                    >
                      {availableTimes.map(time => (
                        <option key={time} value={time}>Today at {time}</option>
                      ))}
                    </select>
                  ) : (
                    <p className="text-red-500 font-medium">Sorry, we are closed for pickup today.</p>
                  )}
                </div>
              </div>

              <hr className="border-gray-200 mb-8" />

              {/* Order Summary */}
              <div className="mb-8">
                <h2 className="text-lg font-bold text-gray-900 mb-6 flex justify-between items-center">
                  Order summary ({cartItemCount} items)
                </h2>

                <ul className="space-y-6">
                  {cart.map((item) => (
                    <li key={item.cartKey} className="flex gap-4 items-center">
                      <div className="w-16 h-16 rounded-lg overflow-hidden flex-shrink-0 border border-gray-100">
                        <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                      </div>
                      <div className="flex-grow">
                        <h4 className="font-semibold text-gray-900 text-sm">{item.name}</h4>
                        <p className="text-xs text-gray-500 mt-1 uppercase">{item.plateSize} • Qty: {item.quantity}</p>
                      </div>
                      <span className="font-semibold text-gray-900 text-sm">₹{item.price * item.quantity}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <hr className="border-gray-200 mb-6" />

              {/* Note to Seller */}
              <div className="mb-8">
                <textarea
                  name="note"
                  placeholder="Add a note for the seller"
                  value={formData.note}
                  onChange={handleInputChange}
                  className="w-full p-4 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#FF8500] focus:border-transparent outline-none min-h-[100px] resize-y bg-white"
                ></textarea>
              </div>

              <hr className="border-gray-200 mb-6" />

              {/* Totals */}
              <div className="space-y-3 mb-8">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">Subtotal</span>
                  <span className="font-medium text-gray-900">₹{subtotal}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-sm text-green-600">
                    <span>Promo Discount ({appliedCoupon})</span>
                    <span className="font-medium">-₹{discount}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">Taxes</span>
                  <span className="font-medium text-gray-900">₹{tax}</span>
                </div>
                <div className="flex justify-between font-bold text-gray-900 pt-4 border-t border-gray-100">
                  <span>Order total</span>
                  <span>₹{total}</span>
                </div>
              </div>

              {paymentError && (
                <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
                  {paymentError}
                </div>
              )}

              {/* Place Order Button */}
              <button
                type="submit"
                form="checkout-form"
                disabled={isSubmitting || availableTimes.length === 0}
                className="w-full bg-[#FF7900] hover:bg-[#FF8500] text-white font-bold py-4 rounded-xl transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? 'Processing...' : `Place order ₹${total}`}
              </button>

            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
