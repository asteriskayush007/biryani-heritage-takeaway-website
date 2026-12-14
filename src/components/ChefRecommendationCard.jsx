import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Star } from 'lucide-react';
import { useCart } from '../context/CartContext';

export const recommendedItemIds = {
  "Biryanis": 19,
  "Rolls": 2,
  "Kebabs": 4,
  "Grilled": 5,
  "Chicken Gravy": 10,
  "Mutton Gravy": 16,
  "Breads": 22,
  "Fried": 25,
};

export default function ChefRecommendationCard({ category, categoryItems }) {
  const { addToCart } = useCart();
  const [addedRec, setAddedRec] = useState(false);
  const [recPlateSize, setRecPlateSize] = useState('full');
  const [quantity, setQuantity] = useState(1);

  const recommendedItem = categoryItems.find(item => item.id === recommendedItemIds[category]) || categoryItems[0];

  if (!recommendedItem) return null;

  const currentPrice = recPlateSize === 'half' ? recommendedItem.halfPrice : recommendedItem.fullPrice;
  const hasDiscount = recommendedItem.originalPrice && currentPrice < recommendedItem.originalPrice;
  const discountPercent = hasDiscount ? Math.round(((recommendedItem.originalPrice - currentPrice) / recommendedItem.originalPrice) * 100) : 0;
  const amountSaved = hasDiscount ? recommendedItem.originalPrice - currentPrice : 0;

  const handleAddRec = () => {
    const finalQuantity = parseInt(quantity) || 1;
    addToCart({ ...recommendedItem, price: currentPrice, plateSize: recPlateSize }, finalQuantity);
    setAddedRec(true);
    setTimeout(() => setAddedRec(false), 2000);
  };

  return (
    <motion.div
      initial={{ opacity: 0, x: 30 }}
      whileInView={{ opacity: 1, x: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.6 }}
      className="sticky top-28"
    >
      <div className="flex items-end gap-2 mb-6 h-12 pb-1">
        <Star size={22} className="text-[#FF9100] fill-[#FF9100] mb-0.5" />
        <h4 className="text-xl font-serif font-bold text-gray-900 leading-none">Chef Recommendation</h4>
      </div>

      <div className="bg-gradient-to-br from-[#FF9100]/5 via-[#FF8500]/10 to-[#FF7900]/15 rounded-2xl overflow-hidden shadow-lg border border-[#FF8500]/20 ring-1 ring-[#FF7900]/10">
        <div className="relative">
          <img
            src={recommendedItem.image}
            alt={recommendedItem.name}
            className="w-full h-52 object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#FFF8F0] via-transparent to-transparent" />
          {hasDiscount && (
            <div className="absolute top-3 left-3 bg-green-500 text-white text-xs font-bold px-3 py-1 rounded-full shadow-md z-10">
              {discountPercent}% OFF
            </div>
          )}
          <div className="absolute top-3 right-3 bg-[#FDFBF7] px-3 py-1 rounded-full text-sm font-semibold text-gray-900 shadow-sm z-10">
            {recommendedItem.category}
          </div>
        </div>

        <div className="p-6">
          <div className="flex justify-between items-start mb-2">
            <h4 className="text-xl font-bold text-gray-900 leading-tight">{recommendedItem.name}</h4>
            <div className="text-right ml-2 flex flex-col items-end flex-shrink-0">
              <span className="text-lg font-bold text-[#FF8500] whitespace-nowrap">₹{currentPrice}</span>
              {hasDiscount && (
                <span className="text-xs text-gray-400 line-through whitespace-nowrap">₹{recommendedItem.originalPrice}</span>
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

          <p className="text-gray-600 text-sm mb-4 leading-relaxed">{recommendedItem.desc}</p>

          {recommendedItem.halfPrice && (
            <div className="flex rounded-lg border border-gray-300 overflow-hidden w-full mb-5">
              <button
                onClick={() => setRecPlateSize('half')}
                className={`flex-1 py-2 text-sm font-semibold transition-colors duration-200 ${
                  recPlateSize === 'half'
                    ? 'bg-[#FF7900] text-white hover:bg-[#FF8500]'
                    : 'bg-white text-gray-600 hover:bg-[#FDFBF7]'
                }`}
              >
                Half • ₹{recommendedItem.halfPrice}
              </button>
              <button
                onClick={() => setRecPlateSize('full')}
                className={`flex-1 py-2 text-sm font-semibold transition-colors duration-200 border-l border-gray-300 ${
                  recPlateSize === 'full'
                    ? 'bg-[#FF7900] text-white hover:bg-[#FF8500]'
                    : 'bg-white text-gray-600 hover:bg-[#FDFBF7]'
                }`}
              >
                Full • ₹{recommendedItem.fullPrice}
              </button>
            </div>
          )}

          <div className="flex items-center gap-3 mt-auto">
            <div className="flex items-center border border-gray-300 rounded-lg bg-white">
              <button 
                onClick={() => setQuantity(q => Math.max(1, (parseInt(q) || 1) - 1))}
                className="px-3 py-1.5 text-gray-600 hover:bg-gray-100 rounded-l-lg transition-colors"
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
                className="w-12 py-1.5 font-medium text-center border-x border-gray-300 bg-transparent focus:outline-none focus:bg-[#FFF8F0] [-moz-appearance:_textfield] [&::-webkit-outer-spin-button]:m-0 [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:m-0 [&::-webkit-inner-spin-button]:appearance-none"
              />
              <button 
                onClick={() => setQuantity(q => (parseInt(q) || 0) + 1)}
                className="px-3 py-1.5 text-gray-600 hover:bg-gray-100 rounded-r-lg transition-colors"
              >
                +
              </button>
            </div>
            
            <button
              onClick={handleAddRec}
              className={`flex-grow py-2 px-4 rounded-xl font-bold transition-all duration-300 ${
                addedRec
                  ? 'bg-green-500 text-white'
                  : 'bg-[#FF7900] text-white hover:bg-[#FF8500] shadow-md'
              }`}
            >
              {addedRec ? '✓ Added to Cart!' : 'Add to Cart'}
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
