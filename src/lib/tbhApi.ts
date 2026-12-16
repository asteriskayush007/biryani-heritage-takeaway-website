const env = (import.meta as unknown as { env?: Record<string, unknown> }).env ?? {};
export const TBH_BRAND_SLUG =
  (typeof env.VITE_BRAND_SLUG === 'string' && env.VITE_BRAND_SLUG.trim()) || 'tbh';

const CENTRAL_PROD_BACKEND_URL = 'https://biryani-heritage-takeaway-website.onrender.com';
const configuredBackendUrl =
  typeof env.VITE_BACKEND_URL === 'string'
    ? env.VITE_BACKEND_URL.trim().replace(/\/+$/, '')
    : '';
const BACKEND_URL =
  configuredBackendUrl ||
  (env.PROD ? CENTRAL_PROD_BACKEND_URL : 'http://localhost:5001');

export interface TbhVariant {
  id: string;
  portion_key: 'half' | 'full' | 'single';
  label: string;
  price_paise: number;
  original_price_paise?: number | null;
  is_default?: boolean;
}

export interface TbhMenuProduct {
  id: string;
  backendProductId: string;
  sku: string;
  name: string;
  category: string;
  desc: string;
  image: string;
  fullPrice: number;
  halfPrice?: number;
  originalPrice?: number;
  isAvailable: boolean;
  manualStatus: string;
  isVeg: boolean;
  isBestseller: boolean;
}

export interface TbhApplicableOffer {
  id: string;
  internal_code: string;
  name: string;
  description: string;
  discount_kind: string;
  percentage_value?: number | null;
  flat_amount_paise?: number | null;
  min_order_paise: number;
  end_date: string;
}

export interface TbhCartQuote {
  brandSlug: string;
  outletId: string;
  subtotalPaise: number;
  taxPaise: number;
  deliveryChargePaise: number;
  discountPaise: number;
  totalPaise: number;
  appliedOffer?: {
    id: string;
    internalCode: string;
    name: string;
  } | null;
}

export class TbhApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BACKEND_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const payload = (await res.json().catch(() => null)) as {
    success?: boolean;
    data?: T;
    error?: { code?: string; message?: string } | string;
  } | null;

  if (!res.ok) {
    const errObj = payload?.error;
    const msg =
      typeof errObj === 'string'
        ? errObj
        : errObj?.message || `Request failed (${res.status})`;
    const code = typeof errObj === 'object' && errObj?.code ? errObj.code : `HTTP_${res.status}`;
    throw new TbhApiError(res.status, code, msg);
  }

  return (payload && 'data' in payload ? payload.data : payload) as T;
}

export const tbhApi = {
  getBaseUrl: () => BACKEND_URL,

  async fetchBrandConfig(): Promise<{
    brand: { id: string; slug: string; name: string };
    outlets: Array<{ id: string; code: string; name: string; address_line?: string }>;
    payment: { publicKeyId: string | null; codEnabled: boolean };
  }> {
    return requestJson(`/api/v1/brands/${TBH_BRAND_SLUG}/config`);
  },

  async fetchMenu(outletId?: string | null): Promise<{
    categories: string[];
    items: TbhMenuProduct[];
  }> {
    const qs = outletId ? `?outletId=${encodeURIComponent(outletId)}` : '';
    const raw = await requestJson<{
      categories: Array<{ id: string; name: string }>;
      products: Array<{
        id: string;
        category_id: string;
        sku: string;
        name: string;
        description: string;
        image_url: string | null;
        is_veg: boolean;
        is_bestseller: boolean;
        is_available: boolean;
        manual_status: string;
        variants: TbhVariant[];
      }>;
    }>(`/api/v1/brands/${TBH_BRAND_SLUG}/menu${qs}`);

    const catById = new Map(raw.categories.map((c) => [c.id, c.name]));
    const items: TbhMenuProduct[] = raw.products.map((p) => {
      const half = p.variants.find((v) => v.portion_key === 'half');
      const full = p.variants.find((v) => v.portion_key === 'full') || p.variants[0];
      const fullPrice = full ? Math.round(full.price_paise / 100) : 0;
      const origPrice = full?.original_price_paise
        ? Math.round(full.original_price_paise / 100)
        : undefined;

      return {
        id: p.id,
        backendProductId: p.id,
        sku: p.sku,
        name: p.name,
        category: catById.get(p.category_id) || 'Specials',
        desc: p.description || '',
        image: p.image_url || '/images/showcase/biryani.png',
        fullPrice,
        ...(half ? { halfPrice: Math.round(half.price_paise / 100) } : {}),
        ...(origPrice && origPrice > fullPrice ? { originalPrice: origPrice } : {}),
        isAvailable: p.is_available !== false && p.manual_status !== 'sold_out',
        manualStatus: p.manual_status || 'in_stock',
        isVeg: p.is_veg,
        isBestseller: p.is_bestseller,
      };
    });

    return {
      categories: raw.categories.map((c) => c.name),
      items,
    };
  },

  async fetchApplicableOffers(outletId?: string | null): Promise<TbhApplicableOffer[]> {
    const qs = new URLSearchParams({ brandSlug: TBH_BRAND_SLUG });
    if (outletId) qs.set('outletId', outletId);
    return requestJson(`/api/v1/offers/applicable?${qs.toString()}`);
  },

  async quoteCart(params: {
    outletId: string;
    items: Array<{
      productId?: string;
      itemName?: string;
      quantity: number;
      plateSize?: string;
    }>;
    couponCode?: string | null;
  }): Promise<TbhCartQuote> {
    return requestJson('/api/v1/cart/quote', {
      method: 'POST',
      body: JSON.stringify({
        brandSlug: TBH_BRAND_SLUG,
        outletId: params.outletId,
        fulfillmentType: 'takeaway',
        couponCode: params.couponCode || null,
        items: params.items.map((it) => ({
          ...(it.productId ? { productId: it.productId } : {}),
          ...(it.itemName ? { itemName: it.itemName } : {}),
          quantity: it.quantity,
          plateSize: it.plateSize || 'full',
        })),
      }),
    });
  },

  async createPickupRazorpayOrder(params: {
    items: Array<{
      productId?: string;
      itemName: string;
      quantity: number;
      plateSize?: string;
    }>;
    couponCode?: string | null;
    outletId?: string | null;
  }): Promise<{
    success: boolean;
    quote?: TbhCartQuote;
    order: { id: string; amount: number; currency: string };
  }> {
    const res = await fetch(`${BACKEND_URL}/api/orders/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new TbhApiError(
        res.status,
        data?.error?.code || 'CREATE_ORDER_FAILED',
        data?.error?.message || data?.error || 'Failed to create payment order.'
      );
    }
    return data;
  },

  async verifyPickupPayment(payload: Record<string, unknown>): Promise<{
    success: boolean;
    orderId: string;
    orderToken: string;
    message?: string;
  }> {
    const res = await fetch(`${BACKEND_URL}/api/orders/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new TbhApiError(
        res.status,
        data?.error?.code || 'VERIFY_FAILED',
        data?.error?.message || data?.error || 'Payment verification failed.'
      );
    }
    return data;
  },

  async fetchMyOrders(orderTokens: Array<{ id: string; token: string }>) {
    const res = await fetch(`${BACKEND_URL}/api/orders/my-orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderTokens }),
    });
    return res.json();
  },

  async registerWithEmail(payload: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
  }): Promise<{
    accessToken: string;
    expiresIn?: number;
    customer: { id: string; full_name: string; phone: string; email?: string | null };
    loyalty: { completedInCycle: number; isNinthOrderFree: boolean; totalPaidOrders?: number };
  }> {
    return requestJson('/api/v1/auth/customer/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async loginWithEmail(payload: { email: string; password: string }): Promise<{
    accessToken: string;
    expiresIn?: number;
    customer: { id: string; full_name: string; phone: string; email?: string | null };
    loyalty: { completedInCycle: number; isNinthOrderFree: boolean; totalPaidOrders?: number };
  }> {
    return requestJson('/api/v1/auth/customer/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async sendOtp(phone: string): Promise<{ sent: boolean; phone: string }> {
    return requestJson('/api/v1/auth/customer/otp', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
  },

  async verifyOtp(
    phone: string,
    token: string
  ): Promise<{
    accessToken: string;
    expiresIn?: number;
    customer: { id: string; full_name: string; phone: string; email?: string | null };
    loyalty: { completedInCycle: number; isNinthOrderFree: boolean; totalPaidOrders?: number };
  }> {
    return requestJson('/api/v1/auth/customer/verify', {
      method: 'POST',
      body: JSON.stringify({ phone, token }),
    });
  },

  async getCustomerProfile(token: string): Promise<{
    customer: { id: string; full_name: string; phone: string; email?: string | null };
    loyalty: { completedInCycle: number; isNinthOrderFree: boolean; totalPaidOrders?: number };
  }> {
    return requestJson('/api/v1/customers/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  async updateCustomerProfile(
    token: string,
    patch: { fullName?: string; email?: string }
  ): Promise<{ id: string; full_name: string; phone: string; email?: string | null }> {
    return requestJson('/api/v1/customers/me', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(patch),
    });
  },

  async fetchAuthenticatedOrders(token: string) {
    return requestJson<Array<Record<string, unknown>>>('/api/v1/orders', {
      headers: { Authorization: `Bearer ${token}` },
    });
  },
};
