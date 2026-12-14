import React, { createContext, useContext, useState, useEffect } from 'react';

const CartContext = createContext();

export function CartProvider({ children }) {
  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem('biryani-heritage-cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [appliedCoupon, setAppliedCoupon] = useState(() => {
    try {
      return localStorage.getItem('biryani-heritage-coupon') || '';
    } catch {
      return '';
    }
  });

  // Sync cart to localStorage on every change
  useEffect(() => {
    localStorage.setItem('biryani-heritage-cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    if (appliedCoupon) {
      localStorage.setItem('biryani-heritage-coupon', appliedCoupon);
    } else {
      localStorage.removeItem('biryani-heritage-coupon');
    }
  }, [appliedCoupon]);

  const addToCart = (item, quantity = 1) => {
    setCart((prevCart) => {
      // Use a composite key: item id + plate size so half & full are separate entries
      const cartKey = `${item.id}-${item.plateSize || 'full'}`;
      const existingItem = prevCart.find((cartItem) => cartItem.cartKey === cartKey);
      if (existingItem) {
        return prevCart.map((cartItem) =>
          cartItem.cartKey === cartKey
            ? { ...cartItem, quantity: cartItem.quantity + quantity }
            : cartItem
        );
      }
      return [...prevCart, { ...item, cartKey, quantity }];
    });
  };

  const removeFromCart = (cartKey) => {
    setCart((prevCart) => prevCart.filter((item) => item.cartKey !== cartKey));
  };

  const updateQuantity = (cartKey, quantity) => {
    if (quantity < 1) return;
    setCart((prevCart) =>
      prevCart.map((item) => (item.cartKey === cartKey ? { ...item, quantity } : item))
    );
  };

  const clearCart = () => {
    setCart([]);
    setAppliedCoupon('');
  };

  const cartTotal = cart.reduce((total, item) => total + item.price * item.quantity, 0);
  const cartItemCount = cart.reduce((count, item) => count + item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        cart,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        cartTotal,
        cartItemCount,
        appliedCoupon,
        setAppliedCoupon,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export const useCart = () => useContext(CartContext);
