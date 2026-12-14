import React, { useRef, useState, useEffect } from 'react';
import { motion } from 'framer-motion';

const showcaseSlides = [
  {
    id: 1,
    image: '/images/showcase/thali.png',
    text: 'Ignite Your Taste Buds',
  },
  {
    id: 2,
    image: '/images/showcase/tandoori.png',
    text: 'Aromatic Delights Await',
  },
  {
    id: 3,
    image: '/images/showcase/biryani.png',
    text: 'A Royal Feast',
  },
  {
    id: 4,
    image: '/images/showcase/kebabs.png',
    text: 'Tradition in Every Bite',
  },
  {
    id: 5,
    image: '/images/showcase/breads.png',
    text: 'Crafted with Passion',
  },
];

export default function ShowcaseCarousel() {
  const scrollRef = useRef(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);

  // Auto-scroll logic
  useEffect(() => {
    if (isHovered) return;

    const interval = setInterval(() => {
      if (!scrollRef.current) return;

      const container = scrollRef.current;
      const cardWidth = container.querySelector('.showcase-card')?.offsetWidth || 0;
      const gap = 24; // gap-6 = 1.5rem = 24px
      const scrollAmount = cardWidth + gap;

      const maxScroll = container.scrollWidth - container.clientWidth;

      if (container.scrollLeft >= maxScroll - 10) {
        // Reset to start smoothly
        container.scrollTo({ left: 0, behavior: 'smooth' });
        setActiveIndex(0);
      } else {
        container.scrollBy({ left: scrollAmount, behavior: 'smooth' });
        setActiveIndex((prev) => Math.min(prev + 1, showcaseSlides.length - 1));
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [isHovered]);

  // Track scroll position for dot indicators
  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;

    const handleScroll = () => {
      const card = container.querySelector('.showcase-card');
      if (!card) return;
      const cardWidth = card.offsetWidth + 24;
      const index = Math.round(container.scrollLeft / cardWidth);
      setActiveIndex(Math.min(index, showcaseSlides.length - 1));
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => container.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToIndex = (index) => {
    if (!scrollRef.current) return;
    const card = scrollRef.current.querySelector('.showcase-card');
    if (!card) return;
    const cardWidth = card.offsetWidth + 24;
    scrollRef.current.scrollTo({ left: index * cardWidth, behavior: 'smooth' });
    setActiveIndex(index);
  };

  return (
    <section className="py-16 overflow-hidden" style={{ backgroundColor: '#F5D6C3' }}>
      <motion.div
        initial={{ opacity: 0, y: 30 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.7 }}
      >
        {/* Scrollable container */}
        <div
          ref={scrollRef}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          className="showcase-scroll flex gap-6 overflow-x-auto px-8 md:px-16 pb-4 snap-x snap-mandatory"
          style={{
            scrollbarWidth: 'none',
            msOverflowStyle: 'none',
            WebkitOverflowScrolling: 'touch',
          }}
        >
          <style>{`
            .showcase-scroll::-webkit-scrollbar { display: none; }
          `}</style>

          {showcaseSlides.map((slide, index) => (
            <motion.div
              key={slide.id}
              className="showcase-card flex-shrink-0 relative rounded-3xl overflow-hidden cursor-pointer group"
              style={{
                width: 'clamp(300px, 40vw, 550px)',
                height: 'clamp(350px, 45vw, 500px)',
              }}
              initial={{ opacity: 0, scale: 0.9 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: index * 0.1 }}
              whileHover={{ scale: 1.02 }}
            >
              {/* Image */}
              <img
                src={slide.image}
                alt={slide.text}
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
              />

              {/* Gradient overlay */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(to top, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.15) 40%, rgba(0,0,0,0.05) 100%)',
                }}
              />

              {/* Text overlay */}
              <div className="absolute inset-0 flex items-end p-8">
                <h3
                  className="text-white text-3xl md:text-4xl lg:text-5xl drop-shadow-2xl"
                  style={{
                    fontFamily: "'Playfair Display', serif",
                    fontStyle: 'italic',
                    fontWeight: 600,
                    lineHeight: 1.2,
                    textShadow: '2px 4px 12px rgba(0,0,0,0.4)',
                  }}
                >
                  {slide.text}
                </h3>
              </div>
            </motion.div>
          ))}
        </div>

        {/* Navigation dots */}
        <div className="flex justify-center gap-2 mt-8">
          {showcaseSlides.map((_, index) => (
            <button
              key={index}
              onClick={() => scrollToIndex(index)}
              className="transition-all duration-300 rounded-full"
              style={{
                width: index === activeIndex ? '28px' : '10px',
                height: '10px',
                backgroundColor: index === activeIndex ? '#8B4513' : '#C4956A',
              }}
              aria-label={`Go to slide ${index + 1}`}
            />
          ))}
        </div>
      </motion.div>
    </section>
  );
}
