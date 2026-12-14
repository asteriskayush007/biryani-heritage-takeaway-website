import React from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Phone, Mail } from 'lucide-react';

export default function Footer() {
  return (
    <footer className="bg-[#FF7900] text-white pt-12 pb-8 mt-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-8">
          <div>
            <img src="/images/logo.png" alt="The Biryani Heritage" className="h-16 bg-white p-1 rounded mb-4" />
            <p className="text-orange-100 mb-4">
              Crafted with Love, Served with Passion. The true taste of authentic Awadhi and Hyderabadi recipes.
            </p>
            <div className="flex space-x-4">
              <a href="https://www.facebook.com/p/The-Biryani-Heritage-61578599369790/" className="text-orange-100 hover:text-white text-sm font-semibold">Facebook</a>
              <a href="https://www.instagram.com/thebiryaniheritage?utm_source=ig_web_button_share_sheet&igsh=ZDNlZDc0MzIxNw==" className="text-orange-100 hover:text-white text-sm font-semibold">Instagram</a>
              <a href="https://wa.me/919919121513?text=Hello%2C%20I%20would%20like%20to%20place%20an%20order%20for%20takeaway.%20I%20am%20interested%20in%20your%20Hyderabadi%20Dum%20Biryani" className="text-orange-100 hover:text-white text-sm font-semibold">Whatsapp</a>
            </div>
          </div>
          
          <div>
            <h3 className="text-lg font-semibold mb-4 border-b border-orange-300 pb-2 inline-block">Quick Links</h3>
            <ul className="space-y-2">
              <li><Link to="/" className="text-orange-100 hover:text-white">Home</Link></li>
              <li><Link to="/menu" className="text-orange-100 hover:text-white">Our Menu</Link></li>
              <li><Link to="/about" className="text-orange-100 hover:text-white">About Us</Link></li>
              <li><Link to="/gallery" className="text-orange-100 hover:text-white">Gallery</Link></li>
              <li><Link to="/contact" className="text-orange-100 hover:text-white">Contact Us</Link></li>
            </ul>
          </div>
          
          <div>
            <h3 className="text-lg font-semibold mb-4 border-b border-orange-300 pb-2 inline-block">Contact Info</h3>
            <ul className="space-y-4">
              <li className="flex items-start">
  <MapPin className="mr-2 text-white flex-shrink-0" size={20} />
  
  <a
    href="https://www.google.com/maps/search/?api=1&query=Power+House+Chauraha+opposite+Shakuntalam+Hotel+Sector+G+LDA+Colony+Lucknow"
    target="_blank"
    rel="noopener noreferrer"
    className="text-orange-100 hover:text-white transition-colors"
  >
    Power House Chauraha, opposite Shakuntalam Hotel
    Sector G, LDA Colony, Lucknow
  </a>
</li>
              <li className="flex items-start">
  <Phone className="mr-2 text-white flex-shrink-0 mt-1" size={20} />

  <div className="flex flex-col">
  <a
    href="tel:+919919121513"
    className="text-orange-100 hover:text-white transition-colors"
  >
    +91 99191 21513
  </a>
</div>
</li>
              <li className="flex items-center">
  <Mail className="mr-2 text-white flex-shrink-0" size={20} />
  
  <a
    href="mailto:heritagethebiryani@gmail.com"
    className="text-orange-100 hover:text-white transition-colors"
  >
    heritagethebiryani@gmail.com
  </a>
</li>
            </ul>
          </div>
        </div>
        
        <div className="border-t border-orange-600 pt-8 text-center text-orange-100 text-sm">
          <p>&copy; {new Date().getFullYear()} The Biryani Heritage. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
}
