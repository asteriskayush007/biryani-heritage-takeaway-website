import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Search, ChevronLeft, ChevronRight } from 'lucide-react';
import { useMenu } from '../context/MenuContext';
import FoodCard from '../components/FoodCard';
import ChefRecommendationCard from '../components/ChefRecommendationCard';
import { LiveOfferBanner } from '../components/LiveOfferShowcase';

export default function Menu() {
  const { menuItems, categories, isLoading } = useMenu();
  const [searchParams] = useSearchParams();
  const initialSearch = searchParams.get('search') || '';

  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [activeCategory, setActiveCategory] = useState('All');
  const scrollRef = useRef(null);

  const filteredItems = menuItems.filter((item) => {
    const matchesSearch = item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.desc.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = activeCategory === 'All' || item.category === activeCategory;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="min-h-screen pt-28 pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

        <div className="text-center mb-12">
          <motion.h1
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-4xl md:text-5xl font-serif font-bold text-gray-900 mb-4"
          >
            Our Menu
          </motion.h1>
          <div className="w-24 h-1 bg-[#FF8500] mx-auto mb-8"></div>
          <p className="text-gray-600 max-w-2xl mx-auto text-lg">
            Explore our wide range of authentic delicacies prepared with traditional recipes and premium ingredients.
          </p>
        </div>

        <LiveOfferBanner />

        {/* Search and Filter */}
        <div className="mb-12 flex flex-col md:flex-row gap-6 justify-between items-center">
          <div className="w-full md:w-1/3 relative">
            <input
              type="text"
              placeholder="Search for a dish..."
              className="w-full bg-white border border-gray-300 rounded-full py-3 pl-5 pr-12 focus:outline-none focus:ring-2 focus:ring-[#FF8500] shadow-sm"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <Search className="absolute right-4 top-3.5 text-gray-400" size={20} />
          </div>

          <div className="w-full md:w-2/3 relative flex items-center gap-2">
            <div
              ref={scrollRef}
              className="flex gap-3 overflow-x-auto scrollbar-hide scroll-smooth"
              style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
            >
              <button
                onClick={() => setActiveCategory('All')}
                className={`whitespace-nowrap px-6 py-2 rounded-full font-medium transition-colors flex-shrink-0 ${activeCategory === 'All' ? 'bg-[#FF7900] text-white hover:bg-[#FF8500]' : 'bg-white text-gray-900 border border-gray-200 hover:bg-[#FDFBF7]'
                  }`}
              >
                All
              </button>
              {categories.map(cat => (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat)}
                  className={`whitespace-nowrap px-6 py-2 rounded-full font-medium transition-colors flex-shrink-0 ${activeCategory === cat ? 'bg-[#FF7900] text-white hover:bg-[#FF8500]' : 'bg-white text-gray-900 border border-gray-200 hover:bg-[#FDFBF7]'
                    }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="flex gap-1 flex-shrink-0 ml-1">
              <button
                onClick={() => scrollRef.current?.scrollBy({ left: -200, behavior: 'smooth' })}
                className="w-9 h-9 flex items-center justify-center rounded-full border border-gray-200 bg-white hover:bg-[#FDFBF7] text-gray-600 hover:text-[#FF7900] transition-colors shadow-sm"
                aria-label="Scroll categories left"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                onClick={() => scrollRef.current?.scrollBy({ left: 200, behavior: 'smooth' })}
                className="w-9 h-9 flex items-center justify-center rounded-full border border-gray-200 bg-white hover:bg-[#FDFBF7] text-gray-600 hover:text-[#FF7900] transition-colors shadow-sm"
                aria-label="Scroll categories right"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
        </div>

        {/* Menu Grid */}
        {filteredItems.length > 0 ? (
          activeCategory === 'All' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {filteredItems.map(item => (
                <FoodCard key={item.id} item={item} />
              ))}
            </div>
          ) : (
            <div className="flex flex-col lg:flex-row gap-8">
              <div className="w-full lg:w-2/3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {filteredItems.map(item => (
                    <FoodCard key={item.id} item={item} />
                  ))}
                </div>
              </div>
              <div className="w-full lg:w-1/3">
                <ChefRecommendationCard category={activeCategory} categoryItems={filteredItems} />
              </div>
            </div>
          )
        ) : (
          <div className="text-center py-20">
            <h3 className="text-2xl text-gray-500 font-medium mb-2">No items found</h3>
            <p className="text-gray-400">Try adjusting your search or category filter.</p>
            <button
              onClick={() => { setSearchQuery(''); setActiveCategory('All'); }}
              className="mt-6 text-[#FF8500] font-semibold hover:underline"
            >
              Clear filters
            </button>
          </div>
        )}

      </div>
    </div>
  );
}
