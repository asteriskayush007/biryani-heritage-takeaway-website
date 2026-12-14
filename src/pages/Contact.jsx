import React from 'react';
import { motion } from 'framer-motion';
import { MapPin, Phone, Mail, Clock } from 'lucide-react';

export default function Contact() {
  return (
    <div className="min-h-screen pt-28 pb-20 bg-[#FDFBF7]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        <div className="text-center mb-16">
          <motion.h1 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-4xl md:text-5xl font-serif font-bold text-gray-900 mb-4"
          >
            Contact Us
          </motion.h1>
          <div className="w-24 h-1 bg-[#FF8500] mx-auto mb-8"></div>
          <p className="text-gray-600 max-w-2xl mx-auto text-lg">
            We'd love to hear from you. Get in touch with us for large orders, catering, or any inquiries.
          </p>
        </div>

        <div className="flex flex-col lg:flex-row gap-12">
          {/* Contact Information */}
          <motion.div 
            initial={{ opacity: 0, x: -50 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            className="w-full lg:w-1/3 space-y-8"
          >
            <div className="bg-white p-8 rounded-2xl shadow-lg border border-gray-100">
              <h3 className="text-2xl font-serif font-bold text-gray-900 mb-6">Get In Touch</h3>
              
              <div className="space-y-6">
                <div className="flex items-start">
                  <div className="bg-red-50 p-3 rounded-full mr-4">
                    <MapPin className="text-[#FF8500]" size={24} />
                  </div>
                  <div>
  <h4 className="font-semibold text-gray-900 text-lg">Our Location</h4>

  <a
    href="https://www.google.com/maps/search/?api=1&query=Power+House+Chauraha+opposite+Shakuntalam+Hotel+Sector+G+LDA+Colony+Lucknow"
    target="_blank"
    rel="noopener noreferrer"
    className="text-gray-600 hover:text-orange-600 transition-colors"
  >
    Power House Chauraha, opposite Shakuntalam Hotel Sector G, LDA Colony, Lucknow
  </a>
</div>
                </div>

                <div className="flex items-start">
                  <div className="bg-red-50 p-3 rounded-full mr-4">
                    <Phone className="text-[#FF8500]" size={24} />
                  </div>
                  <div>
  <h4 className="font-semibold text-gray-900 text-lg">Phone Number</h4>

  <a
    href="tel:+919919121513"
    className="text-gray-600 hover:text-orange-600 transition-colors"
  >
    +91 99191 21513
  </a>
</div>
                </div>

                <div className="flex items-start">
                  <div className="bg-red-50 p-3 rounded-full mr-4">
                    <Mail className="text-[#FF8500]" size={24} />
                  </div>
                  <div>
  <h4 className="font-semibold text-gray-900 text-lg">Email Address</h4>

  <a
    href="mailto:heritagethebiryani@gmail.com"
    className="text-gray-600 hover:text-orange-600 transition-colors"
  >
    heritagethebiryani@gmail.com
  </a>
</div>
                </div>

                <div className="flex items-start">
                  <div className="bg-red-50 p-3 rounded-full mr-4">
                    <Clock className="text-[#FF8500]" size={24} />
                  </div>
                  <div>
                    <h4 className="font-semibold text-gray-900 text-lg">Opening Hours</h4>
                    <p className="text-gray-600">Mon - Sun: 6:00 AM - 11:30 PM</p>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>

          {/* Contact Form */}
          <motion.div 
            initial={{ opacity: 0, x: 50 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            className="w-full lg:w-2/3"
          >
            <div className="bg-white p-8 md:p-10 rounded-2xl shadow-lg border border-gray-100">
              <h3 className="text-2xl font-serif font-bold text-gray-900 mb-6">Send us a Message</h3>
              <form className="space-y-6" onSubmit={(e) => e.preventDefault()}>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-sm font-medium text-gray-900 mb-2">First Name</label>
                    <input 
                      type="text" 
                      className="w-full bg-[#FDFBF7] border border-gray-300 rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#FF8500] focus:border-transparent transition-shadow"
                      placeholder="John"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-900 mb-2">Last Name</label>
                    <input 
                      type="text" 
                      className="w-full bg-[#FDFBF7] border border-gray-300 rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#FF8500] focus:border-transparent transition-shadow"
                      placeholder="Doe"
                    />
                  </div>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-sm font-medium text-gray-900 mb-2">Email Address</label>
                    <input 
                      type="email" 
                      className="w-full bg-[#FDFBF7] border border-gray-300 rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#FF8500] focus:border-transparent transition-shadow"
                      placeholder="john@example.com"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-900 mb-2">Phone Number</label>
                    <input 
                      type="tel" 
                      className="w-full bg-[#FDFBF7] border border-gray-300 rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#FF8500] focus:border-transparent transition-shadow"
                      placeholder="+91"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-900 mb-2">Message</label>
                  <textarea 
                    rows={4}
                    className="w-full bg-[#FDFBF7] border border-gray-300 rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#FF8500] focus:border-transparent transition-shadow"
                    placeholder="How can we help you?"
                  ></textarea>
                </div>

                <button 
                  type="submit"
                  className="w-full md:w-auto bg-[#FF7900] hover:bg-[#FF7900] text-white hover:bg-[#FF8500] font-bold py-3 px-8 rounded-lg transition-colors duration-300 shadow-md"
                >
                  Send Message
                </button>
              </form>
            </div>
          </motion.div>
        </div>

      </div>
    </div>
  );
}
