import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2, ShoppingBag, ArrowRight, Tag } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useMenu } from '../context/MenuContext';
import { tbhApi } from '../lib/tbhApi';
import { motion } from 'framer-motion';

export default function Cart() {
  const { cart, removeFromCart, updateQuantity, cartTotal, appliedCoupon, setAppliedCoupon } = useCart();
  const { outlet, offers } = useMenu();
  const [couponInput, setCouponInput] = useState(appliedCoupon || '');
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState('');

  useEffect(() => {
    setCouponInput(appliedCoupon || '');
  }, [appliedCoupon]);

  useEffect(() => {
    let active = true;
    if (!outlet?.id || cart.length === 0) {
      setQuote(null);
      setQuoteError('');
      return;
    }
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
      .then((res) => {
        if (!active) return;
        setQuote(res);
        setQuoteError('');
      })
      .catch((err) => {
        if (!active) return;
        setQuote(null);
        setQuoteError(err?.message || 'Unable to verify server quote.');
      });
    return () => {
      active = false;
    };
  }, [cart, appliedCoupon, outlet?.id]);

  const subtotalRupees = quote ? Math.round(quote.subtotalPaise / 100) : cartTotal;
  const discountRupees = quote ? Math.round((quote.discountPaise || 0) / 100) : 0;
  const taxRupees = quote ? Math.round((quote.taxPaise || 0) / 100) : 0;
  const totalRupees = quote ? Math.round(quote.totalPaise / 100) : cartTotal;

  if (cart.length === 0) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center px-4 text-center pt-28">
        <motion.div 
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="bg-[#FDFBF7] p-6 rounded-full mb-6"
        >
          <ShoppingBag size={64} className="text-gray-400" />
        </motion.div>
        <h2 className="text-3xl font-serif font-bold text-gray-900 mb-4">Your cart is empty</h2>
        <p className="text-gray-600 mb-8 max-w-md">Looks like you haven't added any of our delicious meals to your cart yet.</p>
        <Link 
          to="/menu" 
          className="bg-[#FF8500] hover:bg-red-800 text-white font-semibold py-3 px-8 rounded-full transition-colors flex items-center gap-2"
        >
          Explore Menu <ArrowRight size={20} />
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen pt-28 pb-12 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
      <h1 className="text-4xl font-serif font-bold text-gray-900 mb-8">Your Cart</h1>
      
      <div className="flex flex-col lg:flex-row gap-8">
        {/* Cart Items */}
        <div className="w-full lg:w-2/3">
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <ul className="divide-y divide-gray-200">
              {cart.map((item) => (
                <li key={item.cartKey} className="p-6 flex flex-col sm:flex-row gap-6 items-center sm:items-start">
                  <div className="w-32 h-24 flex-shrink-0 overflow-hidden rounded-xl">
                    <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                  </div>
                  
                  <div className="flex-grow flex flex-col w-full text-center sm:text-left">
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-xl font-bold text-gray-900">{item.name}</h3>
                        {item.plateSize && (
                          <span className="text-xs font-semibold uppercase bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                            {item.plateSize}
                          </span>
                        )}
                      </div>
                      <span className="font-bold text-lg text-[#FF8500] whitespace-nowrap ml-2">₹{item.price * item.quantity}</span>
                    </div>
                    
                    <p className="text-gray-500 text-sm mb-4">₹{item.price} each</p>
                    
                    <div className="flex justify-between items-center mt-auto w-full">
                      <div className="flex items-center border border-gray-300 rounded-lg bg-[#FDFBF7] w-fit">
                        <button 
                          onClick={() => updateQuantity(item.cartKey, item.quantity - 1)}
                          className="px-4 py-2 text-gray-600 hover:bg-gray-200 rounded-l-lg transition-colors"
                        >
                          -
                        </button>
                        <span className="px-4 py-2 font-semibold min-w-[3rem] text-center border-x border-gray-300">
                          {item.quantity}
                        </span>
                        <button 
                          onClick={() => updateQuantity(item.cartKey, item.quantity + 1)}
                          className="px-4 py-2 text-gray-600 hover:bg-gray-200 rounded-r-lg transition-colors"
                        >
                          +
                        </button>
                      </div>
                      
                      <button 
                        onClick={() => removeFromCart(item.cartKey)}
                        className="text-red-500 hover:text-red-700 p-2 hover:bg-red-50 rounded-full transition-colors"
                      >
                        <Trash2 size={20} />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Order Summary */}
        <div className="w-full lg:w-1/3">
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 sticky top-24">
            <h2 className="text-2xl font-bold text-gray-900 mb-6 border-b pb-4">Order Summary</h2>
            
            <div className="space-y-4 mb-6">
              <div className="flex justify-between text-gray-600">
                <span>Subtotal</span>
                <span className="font-medium text-gray-900">₹{subtotalRupees}</span>
              </div>
              {discountRupees > 0 && (
                <div className="flex justify-between text-green-600">
                  <span>Offer Discount ({appliedCoupon})</span>
                  <span className="font-medium">-₹{discountRupees}</span>
                </div>
              )}
              <div className="flex justify-between text-gray-600">
                <span>Taxes & Fees</span>
                <span className="font-medium text-gray-900">₹{taxRupees}</span>
              </div>
            </div>

            {/* Promo Code Input */}
            <div className="mb-6">
              <div className="flex gap-2">
                <div className="relative flex-grow">
                  <Tag size={14} className="absolute left-3 top-3 text-gray-400" />
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Promo code"
                    className="w-full pl-8 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF7900]"
                  />
                </div>
                {appliedCoupon ? (
                  <button
                    type="button"
                    onClick={() => { setAppliedCoupon(''); setCouponInput(''); setQuoteError(''); }}
                    className="px-3 py-2 text-xs font-semibold text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50"
                  >
                    Remove
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAppliedCoupon(couponInput.trim().toUpperCase())}
                    className="px-4 py-2 text-xs font-bold bg-[#FFF3E8] text-[#FF7900] rounded-lg hover:bg-[#ffe7d1]"
                  >
                    Apply
                  </button>
                )}
              </div>
              {quoteError && <p className="text-xs text-red-600 mt-1.5">{quoteError}</p>}
              {offers?.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2.5">
                  {offers.map((offer) => (
                    <button
                      key={offer.id}
                      type="button"
                      onClick={() => {
                        setCouponInput(offer.internal_code);
                        setAppliedCoupon(offer.internal_code);
                      }}
                      className={`px-2.5 py-1 rounded-full border text-xs font-mono font-bold transition-colors ${
                        appliedCoupon === offer.internal_code
                          ? 'bg-[#FF7900] text-white border-[#FF7900]'
                          : 'bg-[#FFF3E8] text-[#FF7900] border-[#FF7900]/30 hover:bg-[#ffe7d1]'
                      }`}
                    >
                      {offer.internal_code}
                    </button>
                  ))}
                </div>
              )}
            </div>
            
            <div className="border-t pt-4 mb-8">
              <div className="flex justify-between items-center">
                <span className="text-xl font-bold text-gray-900">Total</span>
                <span className="text-2xl font-bold text-[#FF8500]">
                  ₹{totalRupees}
                </span>
              </div>
            </div>
            
            <Link 
              to="/checkout"
              className="w-full bg-[#FF7900] hover:bg-[#FF7900] text-white hover:bg-[#FF8500] font-bold py-4 rounded-xl transition-colors shadow-md flex justify-center items-center"
            >
              Proceed to Checkout
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
