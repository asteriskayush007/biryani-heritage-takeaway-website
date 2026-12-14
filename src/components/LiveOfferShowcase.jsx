import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, Tag, X, Copy, Check } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useMenu } from '../context/MenuContext';
import { useCart } from '../context/CartContext';

const DISMISSED_KEY = 'tbh_dismissed_offer_popups_v1';

export function formatDiscountHeadline(offer) {
  if (!offer) return 'Special Offer';
  const kind = String(offer.discount_kind || '').toLowerCase();
  const cap = offer.max_discount_cap_paise
    ? ` up to ₹${Math.round(offer.max_discount_cap_paise / 100)}`
    : '';
  if (kind === 'percentage' && offer.percentage_value) {
    return `${Math.round(Number(offer.percentage_value))}% OFF${cap}`;
  }
  if ((kind === 'flat' || kind === 'product_specific') && (offer.flat_amount_paise || offer.product_discount_paise)) {
    const paise = offer.flat_amount_paise || offer.product_discount_paise;
    return `Flat ₹${Math.round(Number(paise) / 100)} OFF`;
  }
  if (kind === 'bogo') {
    return `Buy ${offer.bogo_buy_qty || 1} Get ${offer.bogo_get_qty || 1} Free`;
  }
  return offer.name || 'Special Offer';
}

function getDismissedSet() {
  try {
    const raw = sessionStorage.getItem(DISMISSED_KEY);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
}

function addDismissedId(offerId) {
  try {
    const set = getDismissedSet();
    set.add(offerId);
    sessionStorage.setItem(DISMISSED_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore storage errors
  }
}

export function LiveOfferBanner() {
  const { offers } = useMenu();
  const { setAppliedCoupon, cart } = useCart();
  const navigate = useNavigate();
  const [copiedId, setCopiedId] = useState(null);

  if (!offers || offers.length === 0) return null;

  const primary = offers[0];
  const minOrder = primary.min_order_paise ? Math.round(primary.min_order_paise / 100) : 0;

  const handleApply = () => {
    setAppliedCoupon(primary.internal_code);
    navigate(cart.length > 0 ? '/cart' : '/menu');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(primary.internal_code);
    } catch {
      // ignore clipboard restrictions
    }
    setCopiedId(primary.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 my-6">
      <div className="relative overflow-hidden rounded-2xl border border-[#FF7900]/30 bg-gradient-to-r from-[#2B1206] via-[#4A1C08] to-[#FF7900]/90 text-white shadow-lg p-5 sm:p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-200">
            <Sparkles size={13} /> Live Heritage Offer
          </div>
          <h3 className="text-xl sm:text-2xl font-serif font-bold tracking-tight">
            {formatDiscountHeadline(primary)} — {primary.name}
          </h3>
          <p className="text-sm text-amber-100/90 max-w-2xl">
            {primary.description || 'Freshly prepared Dum Pukht dishes with exclusive savings.'}
            {minOrder > 0 ? ` (Min order ₹${minOrder})` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-amber-300/70 bg-black/30 px-3.5 py-2 text-xs font-mono font-bold text-amber-200 hover:bg-black/50 transition-colors cursor-pointer"
          >
            <Tag size={13} />
            {primary.internal_code}
            {copiedId === primary.id ? <Check size={13} className="text-emerald-300" /> : <Copy size={13} />}
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="rounded-xl bg-white text-[#2B1206] hover:bg-amber-100 px-4 py-2 text-xs font-extrabold uppercase tracking-wider shadow cursor-pointer transition-colors"
          >
            Apply &amp; Order
          </button>
          {offers.length > 1 && (
            <button
              type="button"
              onClick={() => navigate('/offers')}
              className="rounded-xl border border-white/30 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              +{offers.length - 1} More
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function LiveOfferPopup() {
  const { offers } = useMenu();
  const { setAppliedCoupon, cart } = useCart();
  const navigate = useNavigate();
  const [dismissedVersion, setDismissedVersion] = useState(0);

  const activePopupOffer = useMemo(() => {
    const dismissed = getDismissedSet();
    return (offers || []).find((o) => !dismissed.has(o.id)) || null;
  }, [offers, dismissedVersion]);

  useEffect(() => {
    setDismissedVersion((v) => v + 1);
  }, [offers]);

  if (!activePopupOffer) return null;

  const minOrder = activePopupOffer.min_order_paise
    ? Math.round(activePopupOffer.min_order_paise / 100)
    : 0;

  const closePopup = () => {
    addDismissedId(activePopupOffer.id);
    setDismissedVersion((v) => v + 1);
  };

  const applyAndClose = () => {
    setAppliedCoupon(activePopupOffer.internal_code);
    addDismissedId(activePopupOffer.id);
    setDismissedVersion((v) => v + 1);
    navigate(cart.length > 0 ? '/cart' : '/menu');
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 12 }}
          className="relative w-full max-w-md overflow-hidden rounded-3xl bg-[#FDFBF7] border-2 border-[#FF7900]/40 shadow-2xl"
        >
          <div className="bg-gradient-to-r from-[#2B1206] via-[#4A1C08] to-[#FF7900] px-6 py-5 text-white">
            <button
              type="button"
              onClick={closePopup}
              aria-label="Close offer"
              className="absolute top-4 right-4 rounded-full bg-white/15 p-1.5 text-white hover:bg-white/25 cursor-pointer"
            >
              <X size={16} />
            </button>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-200 mb-2">
              <Sparkles size={12} /> Royal Special Offer
            </div>
            <h3 className="text-2xl font-serif font-bold">
              {formatDiscountHeadline(activePopupOffer)}
            </h3>
            <p className="text-sm text-amber-100 mt-1">{activePopupOffer.name}</p>
          </div>

          <div className="p-6 space-y-4">
            <p className="text-sm text-gray-600">
              {activePopupOffer.description ||
                'Exclusive deal just unlocked for The Biryani Heritage kitchen.'}
            </p>

            <div className="flex items-center justify-between rounded-2xl border-2 border-dashed border-[#FF7900]/50 bg-[#FFF3E8] px-4 py-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                  Promo Code
                </p>
                <p className="font-mono text-lg font-extrabold text-[#C2410C]">
                  {activePopupOffer.internal_code}
                </p>
              </div>
              {minOrder > 0 && (
                <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-gray-700 border border-[#FF7900]/20">
                  Min ₹{minOrder}
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={applyAndClose}
                className="flex-1 rounded-xl bg-[#FF7900] hover:bg-[#FF8500] text-white font-bold text-sm py-3 px-4 transition-colors cursor-pointer"
              >
                Apply Code &amp; Order
              </button>
              <button
                type="button"
                onClick={closePopup}
                className="rounded-xl border border-gray-300 px-4 py-3 text-sm font-semibold text-gray-600 hover:bg-gray-100 cursor-pointer"
              >
                Later
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
