import React, { createContext, useContext, useEffect, useState } from 'react';
import { tbhApi } from '../lib/tbhApi';

const STORAGE_KEY = 'tbh_customer_auth_v1';
const CustomerAuthContext = createContext(null);

export function CustomerAuthProvider({ children }) {
  const [token, setToken] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      return saved?.token || null;
    } catch {
      return null;
    }
  });
  const [customer, setCustomer] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      return saved?.customer || null;
    } catch {
      return null;
    }
  });
  const [loyalty, setLoyalty] = useState(null);
  const [hydrating, setHydrating] = useState(Boolean(token));

  const persistSession = (nextToken, nextCustomer, nextLoyalty = null) => {
    setToken(nextToken);
    setCustomer(nextCustomer);
    if (nextLoyalty !== undefined) setLoyalty(nextLoyalty);
    try {
      if (nextToken) {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ token: nextToken, customer: nextCustomer })
        );
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
  };

  useEffect(() => {
    let active = true;
    if (!token) {
      setHydrating(false);
      return;
    }
    tbhApi
      .getCustomerProfile(token)
      .then((res) => {
        if (!active) return;
        persistSession(token, res.customer, res.loyalty);
      })
      .catch((err) => {
        if (!active) return;
        if (err?.status === 401) {
          persistSession(null, null, null);
        }
      })
      .finally(() => {
        if (active) setHydrating(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const registerWithEmail = async (payload) => {
    const res = await tbhApi.registerWithEmail(payload);
    persistSession(res.accessToken, res.customer, res.loyalty);
    return res;
  };

  const loginWithEmail = async (payload) => {
    const res = await tbhApi.loginWithEmail(payload);
    persistSession(res.accessToken, res.customer, res.loyalty);
    return res;
  };

  const sendOtp = async (phone) => {
    return tbhApi.sendOtp(phone);
  };

  const verifyOtp = async (phone, code) => {
    const res = await tbhApi.verifyOtp(phone, code);
    persistSession(res.accessToken, res.customer, res.loyalty);
    return res;
  };

  const updateProfile = async (patch) => {
    if (!token) throw new Error('Please sign in first.');
    const updated = await tbhApi.updateCustomerProfile(token, patch);
    persistSession(token, updated, loyalty);
    return updated;
  };

  const logout = () => {
    persistSession(null, null, null);
  };

  return (
    <CustomerAuthContext.Provider
      value={{
        token,
        customer,
        loyalty,
        hydrating,
        isAuthenticated: Boolean(token && customer),
        registerWithEmail,
        loginWithEmail,
        sendOtp,
        verifyOtp,
        updateProfile,
        logout,
      }}
    >
      {children}
    </CustomerAuthContext.Provider>
  );
}

export function useCustomerAuth() {
  const ctx = useContext(CustomerAuthContext);
  if (!ctx) throw new Error('useCustomerAuth must be used inside CustomerAuthProvider');
  return ctx;
}
