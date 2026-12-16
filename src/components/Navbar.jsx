import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X, ShoppingCart, User } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useCustomerAuth } from '../context/CustomerAuthContext';

export default function Navbar() {
  const [isOpen, setIsOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const dropdownRef = useRef(null);
  const menuButtonRef = useRef(null);
  const { cartItemCount } = useCart();
  const { isAuthenticated, customer } = useCustomerAuth();
  const location = useLocation();
  const hasHero = location.pathname === '/' || location.pathname === '/biryanis';

  // Track scroll position for background
  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 50);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Close dropdown on route change
  useEffect(() => {
    setIsOpen(false);
  }, [location.pathname]);

  const navLinks = [
    { name: 'Home', path: '/' },
    { name: 'About Us', path: '/about' },
    { name: 'Biryanis', path: '/biryanis' },
    { name: 'Menu', path: '/menu' },
    { name: 'Offers', path: '/offers' },
    { name: 'Gallery', path: '/gallery' },
    { name: 'Contact Us', path: '/contact' },
    { name: 'My Orders', path: '/my-orders' },
    ...(isAuthenticated
      ? [{ name: `Profile (${customer?.full_name?.split(' ')[0] || 'Account'})`, path: '/profile' }]
      : [
          { name: 'Login', path: '/login' },
          { name: 'Register', path: '/register' },
        ]),
  ];

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        isOpen &&
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target) &&
        menuButtonRef.current &&
        !menuButtonRef.current.contains(event.target)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const showBg = !hasHero || scrolled;

  return (
    <nav
      className="fixed top-0 left-0 right-0 z-50"
      style={{
        padding: '12px 0',
        background: showBg ? 'rgba(255, 255, 255, 0.95)' : 'transparent',
        backdropFilter: showBg ? 'blur(12px)' : 'none',
        WebkitBackdropFilter: showBg ? 'blur(12px)' : 'none',
        boxShadow: showBg ? '0 2px 20px rgba(0,0,0,0.3)' : 'none',
        transition: 'background 0.4s ease, box-shadow 0.4s ease, backdrop-filter 0.4s ease',
      }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center" style={{ minHeight: '48px' }}>
          {/* Logo */}
          <div className="flex-shrink-0 flex items-center">
            <Link to="/">
              <img
                className="h-12 sm:h-14 md:h-16 w-auto object-contain drop-shadow-lg"
                src="/images/logo.png"
                alt="The Biryani Heritage Logo"
              />
            </Link>
          </div>

          {/* Right side: Offers + ORDER NOW + Cart + Hamburger */}
          <div className="flex items-center gap-2 sm:gap-4">
            {/* Offers Button */}
            <Link
              to="/offers"
              className="hidden sm:inline-block"
              style={{
                border: '2px solid #FF7900',
                borderRadius: '9999px',
                padding: '8px 20px',
                fontSize: '13px',
                fontWeight: '700',
                letterSpacing: '1.5px',
                color: '#FF7900',
                textTransform: 'uppercase',
                textDecoration: 'none',
                transition: 'all 0.3s ease',
                background: '#FFF3E8',
                whiteSpace: 'nowrap',
                boxShadow: '0 4px 14px rgba(255, 121, 0, 0.15)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = '#FF7900';
                e.currentTarget.style.color = '#ffffff';
                e.currentTarget.style.transform = 'translateY(-1px)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = '#FFF3E8';
                e.currentTarget.style.color = '#FF7900';
                e.currentTarget.style.transform = 'translateY(0)';
              }}
            >
              Offers
            </Link>

            {/* ORDER NOW Button */}
            <Link
              to="/menu"
              className="hidden sm:inline-block"
              style={{
                border: '2px solid #3D0C02',
                borderRadius: '9999px',
                padding: '8px 20px',
                fontSize: '13px',
                fontWeight: '700',
                letterSpacing: '1.5px',
                color: '#ffffff',
                textTransform: 'uppercase',
                textDecoration: 'none',
                transition: 'all 0.3s ease',
                background: '#FF7900',
                whiteSpace: 'nowrap',
                boxShadow: '0 4px 14px rgba(255, 121, 0, 0.3)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = '#FF8500';
                e.currentTarget.style.color = '#ffffff';
                e.currentTarget.style.transform = 'translateY(-1px)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = '#FF7900';
                e.currentTarget.style.color = '#ffffff';
                e.currentTarget.style.transform = 'translateY(0)';
              }}
            >
              Order Now
            </Link>

            {/* Account Link */}
            <Link
              to={isAuthenticated ? '/profile' : '/login'}
              className="hidden md:inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold border transition"
              style={{
                borderColor: showBg ? '#3D0C02' : 'rgba(255,255,255,0.6)',
                color: showBg ? '#3D0C02' : '#ffffff',
                background: showBg ? 'rgba(255, 243, 232, 0.7)' : 'rgba(0,0,0,0.2)',
              }}
            >
              <User size={14} />
              {isAuthenticated ? (customer?.full_name?.split(' ')[0] || 'Profile') : 'Login'}
            </Link>

            {/* Cart Button */}
            <Link
              to="/cart"
              style={{
                position: 'relative',
                color: showBg ? '#111827' : '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '6px',
                transition: 'color 0.3s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#FF7900')}
              onMouseLeave={(e) => (e.currentTarget.style.color = showBg ? '#111827' : '#ffffff')}
            >
              <ShoppingCart size={22} />
              {cartItemCount > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: '0',
                    right: '-2px',
                    background: '#FF8500',
                    color: '#fff',
                    borderRadius: '9999px',
                    height: '18px',
                    width: '18px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '10px',
                    fontWeight: '700',
                    lineHeight: '1',
                  }}
                >
                  {cartItemCount}
                </span>
              )}
            </Link>

            {/* Hamburger / Close Button */}
            <button
              ref={menuButtonRef}
              onClick={() => setIsOpen(!isOpen)}
              style={{
                color: showBg ? '#111827' : '#ffffff',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                padding: '4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'color 0.3s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#FF7900')}
              onMouseLeave={(e) => (e.currentTarget.style.color = showBg ? '#111827' : '#ffffff')}
              aria-label="Toggle navigation menu"
            >
              {isOpen ? <X size={26} strokeWidth={2} /> : <Menu size={26} strokeWidth={2} />}
            </button>
          </div>
        </div>
      </div>

      {/* Dropdown Menu */}
      <div
        ref={dropdownRef}
        style={{
          position: 'absolute',
          top: '100%',
          right: '16px',
          left: window.innerWidth < 640 ? '16px' : 'auto',
          minWidth: '200px',
          background: 'rgba(255, 255, 255, 0.98)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          border: '1px solid rgba(255, 121, 0, 0.25)',
          borderRadius: '10px',
          overflow: 'hidden',
          opacity: isOpen ? 1 : 0,
          transform: isOpen ? 'translateY(4px)' : 'translateY(-8px)',
          pointerEvents: isOpen ? 'auto' : 'none',
          transition: 'opacity 0.25s ease, transform 0.25s ease',
          boxShadow: '0 12px 40px rgba(0,0,0,0.5)',
        }}
      >
        {navLinks.map((link, index) => (
          <Link
            key={link.name}
            to={link.path}
            onClick={() => setIsOpen(false)}
            style={{
              display: 'block',
              padding: '14px 24px',
              color: location.pathname === link.path ? '#FF7900' : '#111827',
              textDecoration: 'none',
              fontSize: '15px',
              fontWeight: location.pathname === link.path ? '700' : '600',
              letterSpacing: '0.5px',
              borderBottom: index < navLinks.length - 1 ? '1px solid rgba(255, 121, 0, 0.12)' : 'none',
              transition: 'all 0.2s ease',
              background: location.pathname === link.path ? 'rgba(255, 121, 0, 0.08)' : 'transparent',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(255, 121, 0, 0.12)';
              e.currentTarget.style.color = '#FF8500';
              e.currentTarget.style.paddingLeft = '30px';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = location.pathname === link.path ? 'rgba(255, 121, 0, 0.08)' : 'transparent';
              e.currentTarget.style.color = location.pathname === link.path ? '#FF7900' : '#111827';
              e.currentTarget.style.paddingLeft = '24px';
            }}
          >
            {link.name}
          </Link>
        ))}

        {/* Mobile-only Order Now link */}
        <Link
          to="/menu"
          onClick={() => setIsOpen(false)}
          className="sm:hidden"
          style={{
            display: 'block',
            padding: '14px 24px',
            color: '#ffffff',
            background: '#FF7900',
            textDecoration: 'none',
            fontSize: '14px',
            fontWeight: '700',
            letterSpacing: '1px',
            textTransform: 'uppercase',
            textAlign: 'center',
            transition: 'all 0.2s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = '#FF8500';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = '#FF7900';
          }}
        >
          Order Now
        </Link>
      </div>
    </nav>
  );
}
