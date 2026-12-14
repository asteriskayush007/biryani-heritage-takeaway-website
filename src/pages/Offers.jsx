import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Percent, Flame, Tag } from 'lucide-react';
import { comboMeals } from '../data';
import { useCart } from '../context/CartContext';
import { useMenu } from '../context/MenuContext';
import { useNavigate } from 'react-router-dom';
import { formatDiscountHeadline } from '../components/LiveOfferShowcase';

// Carousel images/banners for the hero section
const carouselSlides = [
  { image: "/images/menu/Combobanner.jpg", title: "Combo Deals", subtitle: "Save up to 50% on meal combos" },
/* { image: "/images/menu/tandoori_chicken.png", title: "Grilled Specials", subtitle: "Premium tandoori combos at unbeatable prices" },
  { image: "/images/menu/mutton_korma.png", title: "Family Packs", subtitle: "Feed the whole family for less" },
  { image: "/images/menu/butter_chicken.png", title: "Bestsellers", subtitle: "Our most loved combo meals" },*/
];

function OfferCard({ combo }) {
  const { addToCart } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);

  const discount = Math.round(((combo.originalPrice - combo.price) / combo.originalPrice) * 100);

  const handleAdd = () => {
    const finalQuantity = parseInt(quantity) || 1;
    addToCart({
      ...combo,
      name: combo.name,
      plateSize: 'full',
      fullPrice: combo.price,
    }, finalQuantity);
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 30 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5 }}
      className="bg-white rounded-2xl overflow-hidden shadow-lg hover:shadow-xl transition-shadow duration-300 border border-gray-100"
    >
      <div className="flex flex-col md:flex-row">
        {/* Left — Offer Photo */}
        <div className="relative w-full md:w-1/2 h-64 md:h-auto md:min-h-[280px] flex-shrink-0">
          <img
            src={combo.image}
            alt={combo.name}
            className="w-full h-full object-cover"
          />
          {/* Discount badge */}
          {discount > 0 && (
            <div className="absolute top-4 left-4 bg-green-500 text-white text-xs font-bold px-3 py-1.5 rounded-full shadow-md">
              {discount}% OFF
            </div>
          )}
          {/* Tag badge */}
          <div className="absolute top-4 right-4 bg-[#FF7900] text-white text-xs font-bold px-3 py-1.5 rounded-full shadow-md flex items-center gap-1">
            <Flame size={12} /> {combo.tag}
          </div>
        </div>

        {/* Right — Text + Controls */}
        <div className="w-full md:w-1/2 p-6 md:p-8 flex flex-col justify-between">
          {/* Combo name */}
          <div>
            <h3 className="text-2xl font-serif font-bold text-gray-900 mb-3">{combo.name}</h3>

            {/* Included items */}
            <p className="text-gray-500 text-sm leading-relaxed mb-5">{combo.desc}</p>

            {/* Pricing */}
            <div className="flex items-baseline gap-3 mb-6">
              <span className="text-3xl font-bold text-[#FF7900]">₹{combo.price}</span>
              {combo.originalPrice > combo.price && (
                <>
                  <span className="text-lg text-gray-400 line-through">₹{combo.originalPrice}</span>
                  <span className="text-sm font-semibold text-green-600 bg-green-50 px-2 py-0.5 rounded">
                    Save ₹{combo.originalPrice - combo.price}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Quantity + Add to Cart */}
          <div className="flex items-center gap-3">
            <div className="flex items-center border border-gray-300 rounded-lg bg-[#FDFBF7]">
              <button
                onClick={() => setQuantity(q => Math.max(1, (parseInt(q) || 1) - 1))}
                className="px-4 py-2.5 text-gray-600 hover:bg-gray-100 rounded-l-lg transition-colors text-lg font-medium"
              >
                −
              </button>
              <input
                type="number"
                min="1"
                value={quantity}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '') setQuantity('');
                  else {
                    const num = parseInt(val);
                    if (!isNaN(num)) setQuantity(Math.max(1, num));
                  }
                }}
                onBlur={() => { if (quantity === '' || quantity < 1) setQuantity(1); }}
                className="w-14 py-2.5 font-semibold text-center border-x border-gray-300 bg-transparent focus:outline-none focus:bg-[#FFF8F0] text-lg [-moz-appearance:_textfield] [&::-webkit-outer-spin-button]:m-0 [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:m-0 [&::-webkit-inner-spin-button]:appearance-none"
              />
              <button
                onClick={() => setQuantity(q => (parseInt(q) || 0) + 1)}
                className="px-4 py-2.5 text-gray-600 hover:bg-gray-100 rounded-r-lg transition-colors text-lg font-medium"
              >
                +
              </button>
            </div>

            <button
              onClick={handleAdd}
              className={`flex-grow py-3 px-6 rounded-xl font-bold text-base transition-all duration-300 ${added
                  ? 'bg-green-500 text-white'
                  : 'bg-[#FF7900] text-white hover:bg-[#FF8500] shadow-md'
                }`}
            >
              {added ? '✓ Added!' : 'Add to Cart'}
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export default function Offers() {
  const [currentSlide, setCurrentSlide] = useState(0);
  const { offers: backendOffers, menuItems } = useMenu();
  const { setAppliedCoupon } = useCart();
  const navigate = useNavigate();

  // Auto-advance carousel
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % carouselSlides.length);
    }, 4000);
    return () => clearInterval(timer);
  }, []);

  const goToSlide = (index) => setCurrentSlide(index);
  const prevSlide = () => setCurrentSlide((prev) => (prev - 1 + carouselSlides.length) % carouselSlides.length);
  const nextSlide = () => setCurrentSlide((prev) => (prev + 1) % carouselSlides.length);

  return (
    <div className="min-h-screen pt-24 pb-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">

        {/* Page Heading */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="text-center mb-10"
        >
          <h1 className="text-4xl sm:text-5xl font-serif font-bold text-gray-900 mb-3" style={{ fontFamily: "Playfair Display, serif" }}>
            Our Offers
          </h1>
          <div className="w-20 h-1 bg-[#FF7900] mx-auto rounded-full mb-4"></div>
          <p className="text-gray-500 text-lg max-w-xl mx-auto">
            Handpicked combo deals crafted to give you the best value and the best taste.
          </p>
        </motion.div>

        {/* Live Global & Brand Promos from Backend (Top of Offers Section) */}
        {backendOffers.length > 0 && (
          <div className="mb-12">
            <h2 className="text-2xl font-serif font-bold text-gray-900 mb-4 flex items-center gap-2">
              <Tag size={22} className="text-[#FF7900]" />
              Live Active Offers ({backendOffers.length})
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {backendOffers.map((offer) => {
                const minRupees = offer.min_order_paise
                  ? Math.round(offer.min_order_paise / 100)
                  : 0;
                return (
                  <div
                    key={offer.id}
                    className="bg-white rounded-2xl border-2 border-[#FF7900]/35 p-5 shadow-md flex items-center justify-between gap-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        <span className="inline-block font-mono text-xs font-bold bg-[#FFF3E8] text-[#FF7900] px-2.5 py-1 rounded-full border border-[#FF7900]/30">
                          {offer.internal_code}
                        </span>
                        <span className="inline-block text-xs font-bold bg-amber-100 text-amber-900 px-2.5 py-1 rounded-full">
                          {formatDiscountHeadline(offer)}
                        </span>
                      </div>
                      <h3 className="font-bold text-gray-900 text-lg">{offer.name}</h3>
                      <p className="text-xs text-gray-500 mt-1">
                        {offer.description || 'Applicable across TBH dishes.'}
                        {minRupees > 0 ? ` • Min order ₹${minRupees}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedCoupon(offer.internal_code);
                        navigate('/menu');
                      }}
                      className="bg-[#FF7900] hover:bg-[#FF8500] text-white text-xs font-bold px-4 py-2.5 rounded-xl whitespace-nowrap cursor-pointer shadow-sm"
                    >
                      Apply &amp; Order
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Hero Carousel */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="relative rounded-3xl overflow-hidden mb-16 shadow-xl"
        >
          <div className="relative h-64 sm:h-80 md:h-96">
            {carouselSlides.map((slide, index) => (
              <div
                key={index}
                className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${index === currentSlide ? 'opacity-100 z-10' : 'opacity-0 z-0'
                  }`}
              >
                <img
                  src={slide.image}
                  alt={slide.title}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/40 to-transparent" />
                <div className="absolute inset-0 flex flex-col justify-center px-8 sm:px-14 z-10">
                  <div className="flex items-center gap-2 mb-3">
                    <Percent size={20} className="text-[#FF9100]" />
                    <span className="text-[#FF9100] text-sm font-bold tracking-widest uppercase">Special Offer</span>
                  </div>
                  <h2 className="text-3xl sm:text-5xl font-serif font-bold text-white mb-2 drop-shadow-lg">
                    {slide.title}
                  </h2>
                  <p className="text-white/80 text-lg max-w-md">{slide.subtitle}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Carousel arrows */}
          <button
            onClick={prevSlide}
            className="absolute left-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 flex items-center justify-center rounded-full bg-white/20 hover:bg-white/40 text-white backdrop-blur-sm transition-colors"
          >
            <ChevronLeft size={22} />
          </button>
          <button
            onClick={nextSlide}
            className="absolute right-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 flex items-center justify-center rounded-full bg-white/20 hover:bg-white/40 text-white backdrop-blur-sm transition-colors"
          >
            <ChevronRight size={22} />
          </button>

          {/* Carousel dots */}
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex gap-2">
            {carouselSlides.map((_, index) => (
              <button
                key={index}
                onClick={() => goToSlide(index)}
                className={`w-2.5 h-2.5 rounded-full transition-all duration-300 ${index === currentSlide
                    ? 'bg-[#FF7900] w-7'
                    : 'bg-white/50 hover:bg-white/80'
                  }`}
              />
            ))}
          </div>
        </motion.div>

        {/* Combo Meal Cards */}
        <div className="space-y-8">
          {(menuItems.filter((m) => m.category === 'Combo Meals').length > 0
            ? menuItems.filter((m) => m.category === 'Combo Meals').map((m) => ({
                ...m,
                price: m.fullPrice,
                originalPrice: m.originalPrice || m.fullPrice,
                tag: 'Chef Combo',
              }))
            : comboMeals
          ).map((combo) => (
            <OfferCard key={combo.id} combo={combo} />
          ))}
        </div>

      </div>
    </div>
  );
}
