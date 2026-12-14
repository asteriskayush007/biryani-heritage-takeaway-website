import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Package, Clock, Phone, User, MapPin, FileText, ChevronDown, ChevronUp, ShoppingBag, ArrowRight, RotateCcw } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useMenu } from '../context/MenuContext';
import { tbhApi } from '../lib/tbhApi';

function OrderCard({ order, index, onReorder }) {
  const [expanded, setExpanded] = useState(index === 0);

  const date = new Date(order.createdAt);
  const formattedDate = date.toLocaleDateString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
  const formattedTime = date.toLocaleTimeString('en-IN', {
    hour: '2-digit', minute: '2-digit', hour12: true,
  });

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.1, duration: 0.4 }}
      className="bg-white rounded-2xl shadow-md border border-gray-100 overflow-hidden hover:shadow-lg transition-shadow"
    >
      {/* Header — always visible */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between p-5 sm:p-6 text-left"
      >
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-[#FFF3E8] flex items-center justify-center flex-shrink-0">
            <Package size={22} className="text-[#FF7900]" />
          </div>
          <div>
            <h3 className="font-bold text-gray-900 text-lg">{order.orderId}</h3>
            <p className="text-gray-500 text-sm">{formattedDate} • {formattedTime}</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right hidden sm:block">
            <p className="font-bold text-[#FF7900] text-lg">₹{order.total}</p>
            <span className="text-xs font-semibold text-green-600 bg-green-50 px-2 py-0.5 rounded-full">
              PAID
            </span>
          </div>
          {expanded ? (
            <ChevronUp size={20} className="text-gray-400" />
          ) : (
            <ChevronDown size={20} className="text-gray-400" />
          )}
        </div>
      </button>

      {/* Expanded details */}
      {expanded && (
        <div className="border-t border-gray-100 px-5 sm:px-6 pb-6">

          {/* Mobile price (visible only on small screens) */}
          <div className="sm:hidden flex items-center justify-between py-3 border-b border-gray-50">
            <span className="font-bold text-[#FF7900] text-lg">₹{order.total}</span>
            <span className="text-xs font-semibold text-green-600 bg-green-50 px-2 py-0.5 rounded-full">
              PAID
            </span>
          </div>

          {/* Customer Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-5 border-b border-gray-50">
            <div className="flex items-center gap-3">
              <User size={16} className="text-gray-400" />
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wider">Customer</p>
                <p className="text-sm font-semibold text-gray-900">{order.customerName}</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Phone size={16} className="text-gray-400" />
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wider">Phone</p>
                <p className="text-sm font-semibold text-gray-900">{order.phone}</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Clock size={16} className="text-gray-400" />
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wider">Pickup Time</p>
                <p className="text-sm font-semibold text-gray-900">{order.takeawayTime}</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <MapPin size={16} className="text-gray-400" />
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wider">Pickup At</p>
                <p className="text-sm font-semibold text-gray-900">Power House Chauraha, opposite Shakuntalam Hotel Sector G, LDA Colony, Lucknow
</p>
              </div>
            </div>
          </div>

          {/* Note */}
          {order.note && (
            <div className="flex items-start gap-3 py-4 border-b border-gray-50">
              <FileText size={16} className="text-gray-400 mt-0.5" />
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">Note</p>
                <p className="text-sm text-gray-600 italic">"{order.note}"</p>
              </div>
            </div>
          )}

          {/* Items */}
          <div className="py-4">
            <p className="text-xs text-gray-400 uppercase tracking-wider mb-3">Ordered Items</p>
            <div className="space-y-3">
              {order.items.map((item, i) => (
                <div key={i} className="flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#FFF3E8] text-[#FF7900] text-xs font-bold flex items-center justify-center flex-shrink-0">
                      {item.quantity}
                    </span>
                    <span className="text-sm text-gray-800 font-medium">{item.itemName}</span>
                    {item.plateSize && item.plateSize !== 'full' && (
                      <span className="text-xs text-gray-400 uppercase">({item.plateSize})</span>
                    )}
                  </div>
                  <span className="text-sm font-semibold text-gray-900">₹{item.price * item.quantity}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Totals */}
          <div className="border-t border-gray-100 pt-4 space-y-2">
            <div className="flex justify-between text-sm text-gray-500">
              <span>Subtotal</span>
              <span>₹{order.subtotal}</span>
            </div>
            {/*   <div className="flex justify-between text-sm text-gray-500">
              <span>GST</span>
              <span>₹{order.gst}</span>
            </div>*/}
            <div className="flex justify-between font-bold text-gray-900 text-base pt-2 border-t border-gray-100">
              <span>Total Paid</span>
              <span className="text-[#FF7900]">₹{order.subtotal}</span>
            </div>
          </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-gray-500">
                Status: <strong className="uppercase text-gray-800">{order.status || 'confirmed'}</strong>
              </span>
              <button
                type="button"
                onClick={() => onReorder(order)}
                className="inline-flex items-center gap-1.5 text-xs font-bold bg-[#FFF3E8] text-[#FF7900] hover:bg-[#ffe7d1] px-4 py-2 rounded-lg transition-colors"
              >
                <RotateCcw size={14} /> Reorder to Cart
              </button>
            </div>
        </div>
      )}
    </motion.div>
  );
}

export default function MyOrders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { addToCart, clearCart } = useCart();
  const { menuItems } = useMenu();
  const navigate = useNavigate();

  const handleReorder = (order) => {
    clearCart();
    for (const item of order.items || []) {
      const liveItem = menuItems.find(
        (m) => m.name.toLowerCase() === String(item.itemName || '').toLowerCase()
      );
      if (liveItem && liveItem.isAvailable === false) continue;
      const plateSize = item.plateSize === 'half' && liveItem?.halfPrice ? 'half' : 'full';
      const price = liveItem
        ? plateSize === 'half'
          ? liveItem.halfPrice
          : liveItem.fullPrice
        : item.price;
      addToCart(
        {
          id: liveItem?.id || item.itemName,
          backendProductId: liveItem?.backendProductId || undefined,
          name: liveItem?.name || item.itemName,
          image: liveItem?.image || '/images/showcase/biryani.png',
          price,
          plateSize,
        },
        item.quantity || 1
      );
    }
    navigate('/cart');
  };

  useEffect(() => {
    const fetchOrders = async () => {
      try {
        const savedOrders = JSON.parse(localStorage.getItem('biryani-heritage-orders') || '[]');
        const secureOrders = savedOrders.filter(order => typeof order === 'object' && order.id && order.token);

        if (secureOrders.length === 0) {
          setOrders([]);
          setLoading(false);
          return;
        }

        const data = await tbhApi.fetchMyOrders(secureOrders);

        if (data.success) {
          setOrders(data.orders);
        } else {
          setError('Failed to load orders.');
        }
      } catch (err) {
        console.error('Error fetching orders:', err);
        setError('Could not connect to server.');
      } finally {
        setLoading(false);
      }
    };

    fetchOrders();
  }, []);

  return (
    <div className="min-h-screen pt-28 pb-16">
      <div className="max-w-3xl mx-auto px-4 sm:px-6">

        {/* Heading */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-10"
        >
          <h1 className="text-4xl md:text-5xl font-serif font-bold text-gray-900 mb-3">
            My Orders
          </h1>
          <div className="w-20 h-1 bg-[#FF7900] mx-auto rounded-full mb-4"></div>
          <p className="text-gray-500">
            Track your past orders and pickup details
          </p>
        </motion.div>

        {/* Loading */}
        {loading && (
          <div className="text-center py-20">
            <div className="w-10 h-10 border-3 border-[#FF7900] border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
            <p className="text-gray-500">Loading your orders...</p>
          </div>
        )}

        {/* Error */}
        {error && !loading && (
          <div className="text-center py-20">
            <p className="text-red-500 mb-4">{error}</p>
            <button
              onClick={() => window.location.reload()}
              className="text-[#FF7900] font-semibold hover:underline"
            >
              Try again
            </button>
          </div>
        )}

        {/* Empty state */}
        {!loading && !error && orders.length === 0 && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="text-center py-20"
          >
            <div className="bg-[#FDFBF7] p-6 rounded-full mb-6 inline-block">
              <ShoppingBag size={64} className="text-gray-300" />
            </div>
            <h3 className="text-2xl font-semibold text-gray-800 mb-2">No orders yet</h3>
            <p className="text-gray-500 mb-8 max-w-sm mx-auto">
              Once you place your first order, it will appear here with all the details.
            </p>
            <Link
              to="/menu"
              className="bg-[#FF7900] hover:bg-[#FF8500] text-white font-semibold py-3 px-8 rounded-full transition-colors inline-flex items-center gap-2"
            >
              Browse Menu <ArrowRight size={18} />
            </Link>
          </motion.div>
        )}

        {/* Orders list */}
        {!loading && !error && orders.length > 0 && (
          <div className="space-y-4">
            {orders.map((order, index) => (
              <OrderCard key={order.orderId} order={order} index={index} onReorder={handleReorder} />
            ))}
          </div>
        )}

      </div>
    </div>
  );
}
