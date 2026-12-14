import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Search, Flame, Star, Clock, ChefHat } from 'lucide-react';
import { useMenu } from '../context/MenuContext';
import FoodCard from '../components/FoodCard';
import { useCart } from '../context/CartContext';

export default function Biryanis() {
  const { menuItems } = useMenu();
  const [searchQuery, setSearchQuery] = useState('');
  const [addedSpecial, setAddedSpecial] = useState(null);
  const [featuredPlateSize, setFeaturedPlateSize] = useState('full');
  const { addToCart } = useCart();

  const biryaniItems = menuItems.filter(item => item.category === 'Biryanis');

  const filteredBiryanis = biryaniItems.filter((item) =>
    item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    item.desc.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleAddSpecial = (item) => {
    const price = featuredPlateSize === 'half' ? item.halfPrice : item.fullPrice;
    addToCart({ ...item, price, plateSize: featuredPlateSize }, 1);
    setAddedSpecial(item.id);
    setTimeout(() => setAddedSpecial(null), 2000);
  };

  // Pick a featured biryani (first item)
  const featuredBiryani = biryaniItems[0];

  return (
    <div className="min-h-screen">
      {/* Hero Banner */}
      <section className="relative h-[50vh] md:h-[60vh] overflow-hidden">
        <div className="absolute inset-0">
          <img
            src="/images/showcase/biryani.png"
            alt="Biryani Heritage"
            className="w-full h-full object-cover"
          />
          <div
            className="absolute inset-0"
            style={{
              background: 'linear-gradient(to bottom, rgba(0,0,0,0.3) 0%, rgba(0,0,0,0.6) 100%)',
            }}
          />
        </div>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 z-10">
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.8 }}
            className="mb-6"
          >
            <span className="inline-flex items-center gap-2 bg-[#FF7900]/90 text-white px-5 py-2 rounded-full text-sm font-semibold tracking-wide backdrop-blur-sm">
              <Flame size={16} /> Signature Collection
            </span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.2 }}
            className="text-5xl md:text-7xl font-bold text-white mb-4 drop-shadow-2xl"
            style={{ fontFamily: "'Playfair Display', serif" }}
          >
            Our Biryanis
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.4 }}
            className="text-lg md:text-xl text-white/90 max-w-2xl leading-relaxed"
            style={{ fontFamily: "'Playfair Display', serif" }}
          >
            Slow-cooked to perfection with fragrant basmati rice, aromatic spices, and tender meats — 
            a royal legacy in every pot.
          </motion.p>
        </div>

        {/* Decorative bottom curve */}
        <div className="absolute bottom-0 left-0 right-0">
          <svg viewBox="0 0 1440 80" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M0 80H1440V40C1440 40 1200 0 720 0C240 0 0 40 0 40V80Z" fill="#FDFBF7" />
          </svg>
        </div>
      </section>

      {/* Info Badges */}
      <section className="max-w-5xl mx-auto px-4 -mt-2 mb-12">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.5 }}
          className="flex flex-wrap justify-center gap-4 md:gap-8"
        >
          {[
            { icon: <Flame size={20} />, label: 'Dum Pukht Style' },
            { icon: <Star size={20} />, label: 'Premium Basmati' },
            { icon: <Clock size={20} />, label: 'Slow Cooked 2hrs' },
          ].map((badge, i) => (
            <div
              key={i}
              className="flex items-center gap-2 bg-[#FDFBF7] border border-[#FF7900]/20 px-5 py-3 rounded-full shadow-sm"
            >
              <span className="text-[#FF7900]">{badge.icon}</span>
              <span className="text-sm font-semibold text-gray-900">{badge.label}</span>
            </div>
          ))}
        </motion.div>
      </section>

      {/* Main Content */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20">
        {/* Search Bar */}
        <div className="mb-12 flex justify-center">
          <div className="w-full md:w-1/2 relative">
            <input
              type="text"
              placeholder="Search biryanis..."
              className="w-full bg-white border border-gray-300 rounded-full py-3 pl-5 pr-12 focus:outline-none focus:ring-2 focus:ring-[#FF8500] shadow-sm text-lg"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <Search className="absolute right-4 top-3.5 text-gray-400" size={22} />
          </div>
        </div>

        {/* Featured Biryani Highlight */}
        {featuredBiryani && !searchQuery && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
            className="mb-16 bg-gradient-to-r from-[#FFF8F0] to-[#FEF3E2] rounded-3xl overflow-hidden shadow-lg border border-[#FF7900]/15"
          >
            <div className="flex flex-col md:flex-row">
              <div className="md:w-1/2 relative overflow-hidden">
                <img
                  src={featuredBiryani.image}
                  alt={featuredBiryani.name}
                  className="w-full h-64 md:h-full object-cover"
                />
                <div className="absolute top-4 left-4">
                  <span className="bg-[#FF7900] text-white hover:bg-[#FF8500] px-4 py-1.5 rounded-full text-sm font-bold flex items-center gap-1.5 shadow-lg">
                    <Star size={14} className="fill-white" /> Chef's Special
                  </span>
                </div>
              </div>

              <div className="md:w-1/2 p-8 md:p-10 flex flex-col justify-center">
                <div className="flex items-center gap-2 mb-3">
                  <Flame size={18} className="text-[#FF7900]" />
                  <span className="text-[#FF7900] font-semibold text-sm tracking-wide uppercase">Featured Biryani</span>
                </div>

                <h3
                  className="text-3xl md:text-4xl font-bold text-gray-900 mb-4"
                  style={{ fontFamily: "'Playfair Display', serif" }}
                >
                  {featuredBiryani.name}
                </h3>

                <p className="text-gray-600 text-lg leading-relaxed mb-6">
                  {featuredBiryani.desc} Our signature recipe uses hand-picked saffron, whole garam masala, and is slow-cooked
                  in the traditional <em>Dum</em> style for over 2 hours.
                </p>

                <div className="flex rounded-lg border border-gray-300 overflow-hidden w-full md:w-2/3 mb-6">
                  <button
                    onClick={() => setFeaturedPlateSize('half')}
                    className={`flex-1 py-2 text-sm font-semibold transition-colors duration-200 ${
                      featuredPlateSize === 'half'
                        ? 'bg-[#FF7900] text-white hover:bg-[#FF8500]'
                        : 'bg-white text-gray-600 hover:bg-[#FDFBF7]'
                    }`}
                  >
                    Half • ₹{featuredBiryani.halfPrice}
                  </button>
                  <button
                    onClick={() => setFeaturedPlateSize('full')}
                    className={`flex-1 py-2 text-sm font-semibold transition-colors duration-200 border-l border-gray-300 ${
                      featuredPlateSize === 'full'
                        ? 'bg-[#FF7900] text-white hover:bg-[#FF8500]'
                        : 'bg-white text-gray-600 hover:bg-[#FDFBF7]'
                    }`}
                  >
                    Full • ₹{featuredBiryani.fullPrice}
                  </button>
                </div>

                <button
                  onClick={() => handleAddSpecial(featuredBiryani)}
                  className={`w-full md:w-auto px-10 py-3.5 rounded-xl font-bold text-lg transition-all duration-300 shadow-md ${
                    addedSpecial === featuredBiryani.id
                      ? 'bg-green-500 text-white'
                      : 'bg-[#FF7900] text-white hover:bg-[#FF8500] hover:bg-red-800 hover:shadow-lg'
                  }`}
                >
                  {addedSpecial === featuredBiryani.id ? '✓ Added to Cart!' : 'Order Now'}
                </button>
              </div>
            </div>
          </motion.div>
        )}

        {/* Section Title */}
        <div className="text-center mb-12">
          <h2 className="text-3xl md:text-4xl font-serif font-bold text-gray-900 mb-4 relative inline-block">
            All Biryanis
            <span className="absolute -bottom-3 left-1/2 -translate-x-1/2 w-20 h-1 bg-[#FF8500]"></span>
          </h2>
        </div>

        {/* Biryani Cards Grid */}
        {filteredBiryanis.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {filteredBiryanis.map(item => (
              <FoodCard key={item.id} item={item} />
            ))}
          </div>
        ) : (
          <div className="text-center py-20">
            <h3 className="text-2xl text-gray-500 font-medium mb-2">No biryanis found</h3>
            <p className="text-gray-400">Try adjusting your search.</p>
            <button
              onClick={() => setSearchQuery('')}
              className="mt-6 text-[#FF8500] font-semibold hover:underline"
            >
              Clear search
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
