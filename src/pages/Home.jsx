import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Star } from 'lucide-react';
import { useMenu } from '../context/MenuContext';
import FoodCard from '../components/FoodCard';
import ShowcaseCarousel from '../components/ShowcaseCarousel';
import ChefRecommendationCard from '../components/ChefRecommendationCard';
import { LiveOfferBanner } from '../components/LiveOfferShowcase';
import { useCart } from '../context/CartContext';

export default function Home() {
  const { addToCart } = useCart();
  const { menuItems, categories } = useMenu();

  return (
    <div className="min-h-screen">
      {/* Hero Section - Video Background */}
      <section className="relative h-screen w-full overflow-hidden">
        {/* Video Background - Replace src with your video file path */}
        <video
          autoPlay
          muted
          loop
          playsInline
          className="absolute inset-0 w-full h-full object-cover"
          src="/videos/hero.mp4"
          poster="/images/hero-bg.jpg"
        />

        {/* Scroll indicator */}
        <motion.div
          animate={{ y: [0, 10, 0] }}
          transition={{ duration: 2, repeat: Infinity }}
          className="absolute bottom-8 left-1/2 -translate-x-1/2 z-20"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 13l5 5 5-5" />
            <path d="M7 7l5 5 5-5" />
          </svg>
        </motion.div>
      </section>

      {/* About Section */}
      <section className="pt-10 pb-20 px-6 max-w-6xl mx-auto text-center">
        <div className="mb-12 text-left">
          <LiveOfferBanner />
        </div>
        <motion.div
          animate={{ y: [0, -15, 0] }}
          transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
          className="flex justify-center mb-8"
        >
          <img src="/images/logo.png" alt="Logo" className="w-48 h-48 object-contain drop-shadow-2xl" />
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.8 }}
        >
          <p className="text-xl text-gray-900 leading-relaxed mb-6 font-serif">
            Welcome to The Biryani Heritage, where culinary traditions meet modern passion. We bring you the authentic flavors passed down through generations of royal kitchens, specializing in Awadhi and Hyderabadi masterpieces. Our chefs use only the finest ingredients, hand-picked spices, and traditional slow-cooking techniques (Dum Pukht) to ensure every bite transports you to an era of culinary extravagance.
          </p>
          <p className="text-lg text-gray-600 leading-relaxed font-serif">
            Whether it's our melt-in-the-mouth Galawati kebabs, richly spiced curries, or the iconic aromatic Biryanis, every dish is crafted with love and served with a passion that honors our rich heritage. Join us on this flavorful journey and taste the legacy.
          </p>
        </motion.div>
      </section>

      {/* Featured Items Section */}
      <section className="py-16 bg-[#FDFBF7]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-4xl md:text-5xl font-serif font-bold text-gray-900 mb-4 relative inline-block">
              Featured Items
              <span className="absolute -bottom-4 left-1/2 -translate-x-1/2 w-24 h-1 bg-[#FF8500]"></span>
            </h2>
          </div>

          <div className="space-y-24">
            {categories.map((category) => {
              const categoryItems = menuItems.filter(item => item.category === category);
              if (categoryItems.length === 0) return null;

              return (
                <div key={category} className="scroll-mt-24">
                  <div className="flex flex-col lg:flex-row gap-8">
                    {/* Left Column */}
                    <div className="w-full lg:w-2/3">
                      <div className="h-12 flex items-end mb-6 pb-1">
                        <h3 className="text-3xl font-serif font-semibold text-gray-900 border-l-4 border-[#FF7900] pl-4 leading-none">
                          {category}
                        </h3>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {categoryItems.map((item) => (
                          <FoodCard key={item.id} item={item} />
                        ))}
                      </div>
                    </div>

                    {/* Right Column */}
                    <div className="w-full lg:w-1/3">
                      <ChefRecommendationCard category={category} categoryItems={categoryItems} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Showcase Auto-Scroll Section */}
      <ShowcaseCarousel />
    </div>
  );
}
