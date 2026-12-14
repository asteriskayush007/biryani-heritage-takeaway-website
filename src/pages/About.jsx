import React from 'react';
import { motion } from 'framer-motion';

export default function About() {
  return (
    <div className="min-h-screen pt-28 pb-20 bg-[#FDFBF7]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        <div className="text-center mb-16">
          <motion.h1 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-4xl md:text-5xl font-serif font-bold text-gray-900 mb-4"
          >
            Our Story
          </motion.h1>
          <div className="w-24 h-1 bg-[#FF8500] mx-auto"></div>
        </div>

        <div className="flex flex-col md:flex-row gap-12 items-center mb-20">
          <motion.div 
            initial={{ opacity: 0, x: -50 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            className="w-full md:w-1/2"
          >
            <img 
              src="/images/plate.jpg" 
              alt="Spices and ingredients" 
              className="w-full h-[400px] object-cover rounded-2xl shadow-xl"
            />
          </motion.div>
          
          <motion.div 
            initial={{ opacity: 0, x: 50 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            className="w-full md:w-1/2"
          >
            <h2 className="text-3xl font-serif font-bold text-gray-900 mb-6">A Legacy of Spices</h2>
            <p className="text-lg text-gray-600 mb-4 leading-relaxed">
              At The Biryani Heritage, our journey began with a simple yet profound vision: to bring the authentic, royal flavors of Awadh and Hyderabad to your plate. Our recipes have been carefully guarded and passed down through generations, ensuring that every dish we serve is a testament to our rich culinary heritage.
            </p>
            <p className="text-lg text-gray-600 leading-relaxed">
              We believe that true flavor lies in the details. From hand-picking the freshest spices at dawn to slow-cooking our biryanis in traditional handis over a low flame (Dum Pukht), we cut no corners. It's this dedication to authenticity that makes every bite a memorable experience.
            </p>
          </motion.div>
        </div>

        <div className="flex flex-col-reverse md:flex-row gap-12 items-center">
          <motion.div 
            initial={{ opacity: 0, x: -50 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            className="w-full md:w-1/2"
          >
            <h2 className="text-3xl font-serif font-bold text-gray-900 mb-6">Crafted with Love</h2>
            <p className="text-lg text-gray-600 mb-4 leading-relaxed">
              Food is more than just sustenance; it's a language of love, celebration, and togetherness. Our chefs pour their hearts into every preparation, blending premium ingredients with a passion for perfection.
            </p>
            <p className="text-lg text-gray-600 leading-relaxed">
              Whether you're indulging in our succulent kebabs, wiping the bowl clean of our rich curries with a soft rumali roti, or diving into our fragrant biryanis, you're not just eating—you're experiencing the soul of Indian cuisine. Welcome to our family.
            </p>
          </motion.div>
          
          <motion.div 
            initial={{ opacity: 0, x: 50 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            className="w-full md:w-1/2"
          >
            <img 
              src="/images/chef.png" 
              alt="Chef cooking" 
              className="w-full h-[400px] object-cover rounded-2xl shadow-xl"
            />
          </motion.div>
        </div>

      </div>
    </div>
  );
}
