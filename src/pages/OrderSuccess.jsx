import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckCircle, Clock, ArrowRight, Package } from 'lucide-react';

export default function OrderSuccess() {
  const location = useLocation();
  const getOrderState = () => {
    if (location.state && location.state.orderId) {
      return location.state;
    }
    try {
      const saved = sessionStorage.getItem('lastOrder');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  };

  const { orderId, pickupTime } = getOrderState();

  return (
    <div className="min-h-screen pt-28 pb-20 flex items-center justify-center">
      <div className="max-w-lg mx-auto px-4 text-center">
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 200, damping: 15 }}
          className="mb-8"
        >
          <div className="w-24 h-24 bg-green-100 rounded-full flex items-center justify-center mx-auto">
            <CheckCircle size={56} className="text-green-500" />
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3, duration: 0.6 }}
        >
          <h1 className="text-3xl font-serif font-bold text-gray-900 mb-4">
            Order Placed Successfully!
          </h1>

          <p className="text-gray-600 text-lg mb-8 leading-relaxed">
            Your payment has been confirmed and your order is being prepared with love.
          </p>

          {orderId && (
            <div className="bg-white rounded-2xl shadow-lg border border-gray-100 p-6 mb-8">
              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <span className="text-gray-500 text-sm">Order ID</span>
                  <span className="font-bold text-[#FF7900] text-lg">{orderId}</span>
                </div>
                {pickupTime && (
                  <div className="flex justify-between items-center border-t border-gray-100 pt-4">
                    <span className="text-gray-500 text-sm flex items-center gap-2">
                      <Clock size={16} /> Pickup Time
                    </span>
                    <span className="font-semibold text-gray-900">{pickupTime}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="bg-[#FFF8F0] rounded-xl p-4 mb-8 border border-[#FF8500]/20">
            <p className="text-sm text-[#FF7900] font-medium">
              🖨️ Your receipt is being printed at The Biryani Heritage automatically.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              to="/menu"
              className="flex items-center justify-center gap-2 bg-[#FF7900] hover:bg-[#FF8500] text-white font-semibold py-3 px-8 rounded-xl transition-colors shadow-md"
            >
              Order More <ArrowRight size={18} />
            </Link>
            <Link
              to="/my-orders"
              className="flex items-center justify-center gap-2 bg-white hover:bg-gray-50 text-gray-700 font-semibold py-3 px-8 rounded-xl transition-colors border border-gray-200"
            >
              <Package size={18} /> View My Orders
            </Link>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
