import React, { useState } from 'react';
import { useCart } from '../context/CartContext';
import { motion } from 'framer-motion';

export default function FoodCard({ item }) {
  const { addToCart } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [plateSize, setPlateSize] = useState('full');

  const isSoldOut = item.isAvailable === false;
  const isLowStock = !isSoldOut && item.manualStatus === 'low_stock';
  const currentPrice = plateSize === 'half' ? item.halfPrice : item.fullPrice;
  const hasDiscount = item.originalPrice && currentPrice < item.originalPrice;
  const discountPercent = hasDiscount ? Math.round(((item.originalPrice - currentPrice) / item.originalPrice) * 100) : 0;
  const amountSaved = hasDiscount ? item.originalPrice - currentPrice : 0;

  const handleAdd = () => {
    if (isSoldOut) return;
    const finalQuantity = parseInt(quantity) || 1;
    addToCart({
      ...item,
      productId: item.backendProductId || undefined,
      price: currentPrice,
      plateSize,
    }, finalQuantity);
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      className={`bg-white rounded-2xl overflow-hidden shadow-lg hover:shadow-xl transition-shadow duration-300 border flex flex-col h-full ${
        isLowStock
          ? 'border-amber-400 ring-1 ring-amber-300/70'
          : 'border-gray-100'
      }`}
    >
      <div className="relative h-48 overflow-hidden">
        <img 
          src={item.image} 
          alt={item.name} 
          className={`w-full h-full object-cover transition-transform duration-500 hover:scale-110 ${
            isSoldOut ? 'opacity-45 grayscale' : ''
          }`}
        />
        {isSoldOut && (
          <div className="absolute inset-0 bg-black/35 flex items-center justify-center z-20">
            <span className="bg-red-800/95 text-white text-xs font-extrabold tracking-widest uppercase px-4 py-1.5 rounded-full border border-white/40 shadow-md">
              Sold Out
            </span>
          </div>
        )}
        <div className="absolute top-3 right-3 bg-[#FDFBF7] px-3 py-1 rounded-full text-sm font-semibold text-gray-900 shadow-sm z-10">
          {item.category}
        </div>
        {isLowStock && (
          <div className="absolute bottom-3 left-3 bg-amber-100 text-amber-900 border border-amber-400 text-xs font-extrabold tracking-wide uppercase px-3 py-1 rounded-full shadow-sm z-10">
            Low Stock • Few Left
          </div>
        )}
        {hasDiscount && (
          <div className="absolute top-3 left-3 bg-green-500 text-white text-xs font-bold px-3 py-1 rounded-full shadow-md z-10">
            {discountPercent}% OFF
          </div>
        )}
      </div>
      
      <div className="p-5 flex flex-col flex-grow">
        <div className="flex justify-between items-start mb-2">
          <h3 className="text-xl font-bold text-gray-900 leading-tight">{item.name}</h3>
          <div className="text-right ml-2 flex flex-col items-end flex-shrink-0">
            <span className="text-lg font-bold text-[#FF8500] whitespace-nowrap">₹{currentPrice}</span>
            {hasDiscount && (
              <span className="text-xs text-gray-400 line-through whitespace-nowrap">₹{item.originalPrice}</span>
            )}
          </div>
        </div>
        
        {hasDiscount && (
          <div className="mb-2">
            <span className="text-xs font-semibold text-green-600 bg-green-50 px-2 py-0.5 rounded inline-block">
              Save ₹{amountSaved}
            </span>
          </div>
        )}
        
        <p className="text-gray-600 text-sm mb-4 flex-grow">{item.desc}</p>
        {isLowStock && (
          <p className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1 mb-3">
            Limited portions left — order before it sells out!
          </p>
        )}
        
        {/* Plate Size Selector */}
        {item.halfPrice && (
          <div className="flex items-center gap-3 mb-4">
            <div className="flex rounded-lg border border-gray-300 overflow-hidden w-full">
              <button
                onClick={() => setPlateSize('half')}
                className={`flex-1 py-2 text-sm font-semibold transition-colors duration-200 ${
                  plateSize === 'half'
                    ? 'bg-[#FF7900] text-white hover:bg-[#FF8500]'
                    : 'bg-white text-gray-600 hover:bg-[#FDFBF7]'
                }`}
              >
                Half • ₹{item.halfPrice}
              </button>
              <button
                onClick={() => setPlateSize('full')}
                className={`flex-1 py-2 text-sm font-semibold transition-colors duration-200 border-l border-gray-300 ${
                  plateSize === 'full'
                    ? 'bg-[#FF7900] text-white hover:bg-[#FF8500]'
                    : 'bg-white text-gray-600 hover:bg-[#FDFBF7]'
                }`}
              >
                Full • ₹{item.fullPrice}
              </button>
            </div>
          </div>
        )}
        
        <div className="flex items-center gap-3 mt-auto">
          <div className="flex items-center border border-gray-300 rounded-lg">
            <button 
              onClick={() => setQuantity(q => Math.max(1, (parseInt(q) || 1) - 1))}
              className="px-3 py-1.5 text-gray-600 hover:bg-[#FDFBF7] rounded-l-lg transition-colors"
            >
              -
            </button>
            <input 
              type="number"
              min="1"
              value={quantity}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '') {
                  setQuantity('');
                } else {
                  const num = parseInt(val);
                  if (!isNaN(num)) setQuantity(Math.max(1, num));
                }
              }}
              onBlur={() => {
                if (quantity === '' || quantity < 1) setQuantity(1);
              }}
              className="w-12 py-1.5 font-medium text-center border-x border-gray-300 focus:outline-none focus:bg-[#FFF8F0] [-moz-appearance:_textfield] [&::-webkit-outer-spin-button]:m-0 [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:m-0 [&::-webkit-inner-spin-button]:appearance-none"
            />
            <button 
              onClick={() => setQuantity(q => (parseInt(q) || 0) + 1)}
              className="px-3 py-1.5 text-gray-600 hover:bg-[#FDFBF7] rounded-r-lg transition-colors"
            >
              +
            </button>
          </div>
          
          <button 
            onClick={handleAdd}
            disabled={isSoldOut}
            className={`flex-grow py-2 px-4 rounded-lg font-semibold transition-colors duration-300 ${
              isSoldOut
                ? 'bg-gray-200 text-gray-500 cursor-not-allowed'
                : added
                ? 'bg-green-500 text-white'
                : 'bg-[#FF7900] text-white hover:bg-[#FF8500]'
            }`}
          >
            {isSoldOut ? 'Sold Out' : added ? 'Added!' : 'Add to Cart'}
          </button>
        </div>
      </div>
    </motion.div>
  );
}
