import React from 'react';
import { motion } from 'framer-motion';

export default function Gallery() {
  const images = [
    "/images/menu/butter_chicken.png",
    "/images/menu/chicken_changezi.png",
    "/images/menu/chicken_kali_mirch.png",
    "/images/menu/chicken_tikka.png",
    "/images/menu/chicken_seekh_kebab.png",
    "/images/menu/chicken_malai_tikka.png",
    "/images/menu/Mughalai_paratha.png",
    "/images/menu/Rumali.png",
    "/images/menu/lachha.png",
    "/images/menu/fish_tikka.png",
    "/images/menu/galawati_kebab.png",
    "/images/menu/shami_kebab.png"
  ];

  return (
    <div className="min-h-screen pt-28 pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        <div className="text-center mb-16">
          <motion.h1 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-4xl md:text-5xl font-serif font-bold text-gray-900 mb-4"
          >
            Gallery
          </motion.h1>
          <div className="w-24 h-1 bg-[#FF8500] mx-auto mb-8"></div>
          <p className="text-gray-600 max-w-2xl mx-auto text-lg">
            A visual treat of our culinary masterpieces.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          {images.map((src, index) => (
            <motion.div
              key={index}
              initial={{ opacity: 0, scale: 0.9 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true }}
              transition={{ delay: index * 0.1, duration: 0.5 }}
              className="relative group overflow-hidden rounded-xl aspect-square cursor-pointer"
            >
              <img 
                src={src} 
                alt={`Gallery image ${index + 1}`} 
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
              />
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center">
                <span className="text-white border-2 border-white px-6 py-2 rounded-full font-semibold tracking-wider hover:bg-white hover:text-gray-900 transition-colors">
                  VIEW
                </span>
              </div>
            </motion.div>
          ))}
        </div>

      </div>
    </div>
  );
}
