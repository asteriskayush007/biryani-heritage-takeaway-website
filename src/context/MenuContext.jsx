import React, { createContext, useContext, useEffect, useState } from 'react';
import { menuItems as fallbackItems, categories as fallbackCategories } from '../data';
import { tbhApi } from '../lib/tbhApi';

const MenuContext = createContext(null);

export function MenuProvider({ children }) {
  const [menuItems, setMenuItems] = useState(fallbackItems);
  const [categories, setCategories] = useState(fallbackCategories);
  const [offers, setOffers] = useState([]);
  const [outlet, setOutlet] = useState(null);
  const [razorpayKeyId, setRazorpayKeyId] = useState(
    import.meta.env.VITE_RAZORPAY_KEY_ID || ''
  );
  const [isBackendSynced, setIsBackendSynced] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const refreshMenu = async () => {
    setIsLoading(true);
    try {
      const cfg = await tbhApi.fetchBrandConfig();
      const defaultOutlet = cfg.outlets?.[0] || null;
      setOutlet(defaultOutlet);
      if (cfg.payment?.publicKeyId) {
        setRazorpayKeyId(cfg.payment.publicKeyId);
      }

      const [menuRes, offersRes] = await Promise.all([
        tbhApi.fetchMenu(defaultOutlet?.id || null),
        tbhApi.fetchApplicableOffers(defaultOutlet?.id || null),
      ]);

      if (menuRes.items.length > 0) {
        setMenuItems(menuRes.items);
        setCategories(menuRes.categories);
      }
      setOffers(offersRes || []);
      setIsBackendSynced(true);
    } catch {
      // Preserve clean storefront layout if backend is temporarily unreachable
      setIsBackendSynced(false);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void refreshMenu();
    const handleFocus = () => {
      void refreshMenu();
    };
    window.addEventListener('focus', handleFocus);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshMenu();
      }
    }, 15000);
    return () => {
      window.removeEventListener('focus', handleFocus);
      window.clearInterval(intervalId);
    };
  }, []);

  return (
    <MenuContext.Provider
      value={{
        menuItems,
        categories,
        offers,
        outlet,
        razorpayKeyId,
        isBackendSynced,
        isLoading,
        refreshMenu,
      }}
    >
      {children}
    </MenuContext.Provider>
  );
}

export const useMenu = () => useContext(MenuContext);
