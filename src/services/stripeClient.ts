export type StripeThemeMode = 'amoled' | 'dim-slate' | 'frosted' | 'light';

export interface StripePlan {
  id: string;
  name: string;
  tagline: string;
  priceLabel: string;
  interval: string;
  priceId: string | null;
  configured: boolean;
  isFree?: boolean;
  popular?: boolean;
  features: string[];
}

export interface StripeConfigResponse {
  configured: boolean;
  secretKeyConfigured: boolean;
  webhookSecretConfigured: boolean;
  publishableKey: string;
  stripeVersion: string;
  integrationIdentifier: string;
  defaultPriceId: string;
  plans: StripePlan[];
}

export interface StripeSubscriptionRecord {
  userId: string | null;
  email: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  stripeSessionId: string | null;
  priceId: string | null;
  planName: string;
  status: string;
  currentPeriodEnd: number | null;
  cancelAtPeriodEnd: boolean;
  updatedAt: string;
}

export interface CheckoutSessionResult {
  ok: boolean;
  sessionId: string;
  clientSecret: string;
  url?: string;
  status?: string;
  paymentStatus?: string;
  priceId: string;
  planId: string;
  planName: string;
  stripeVersion: string;
  integrationIdentifier: string;
}

export interface StripeAppearance {
  theme: 'stripe' | 'night';
  inputs: 'spaced';
  labels: 'auto';
  variables: {
    borderRadius: string;
    colorBackground: string;
    colorDanger: string;
    colorPrimary: string;
    colorSuccess: string;
    colorText: string;
    fontFamily: string;
    fontSizeBase: string;
    spacingUnit: string;
  };
}

export interface StripeDahliaFormInstance {
  mount: (selector: string | HTMLElement) => void;
  unmount?: () => void;
  destroy?: () => void;
  on: (event: string, handler: (event: unknown) => void) => void;
}

export interface StripeCheckoutLoadActionsResult {
  type: 'success' | 'error';
  actions?: {
    confirm: (opts: { formConfirmEvent: unknown }) => Promise<{ type?: string; error?: { message?: string } } | void>;
    getSession?: () => Promise<unknown>;
  };
  error?: { message?: string };
}

export interface StripeCheckoutSdkInstance {
  createForm: (opts: { layout: 'expanded' | 'compact' }) => StripeDahliaFormInstance;
  loadActions: () => Promise<StripeCheckoutLoadActionsResult>;
}

export interface StripeDahliaClient {
  initCheckoutFormSdk: (opts: {
    clientSecret: string;
    appearance: StripeAppearance;
  }) => StripeCheckoutSdkInstance;
}

export type StripeConstructor = (publishableKey: string) => StripeDahliaClient;

declare global {
  interface Window {
    Stripe?: StripeConstructor;
  }
}

export const STRIPE_DAHLIA_SCRIPT_URL = 'https://js.stripe.com/dahlia/stripe.js';

const ACCENT_HEX: Record<string, string> = {
  mint: '#10b981',
  ocean: '#22d3ee',
  violet: '#a78bfa',
  amber: '#e08b4f',
  rose: '#f43f5e',
};

export function buildStripeAppearance(
  themeMode: StripeThemeMode = 'amoled',
  accentColor = 'ocean',
): StripeAppearance {
  const isLight = themeMode === 'light';
  const primary = ACCENT_HEX[accentColor] || (isLight ? '#0570de' : '#22d3ee');
  return {
    theme: isLight ? 'stripe' : 'night',
    inputs: 'spaced',
    labels: 'auto',
    variables: {
      borderRadius: '8px',
      colorBackground: isLight ? '#ffffff' : (themeMode === 'amoled' ? '#070b11' : '#0f172a'),
      colorDanger: '#ef4444',
      colorPrimary: primary,
      colorSuccess: '#10b981',
      colorText: isLight ? '#18181b' : '#f1f5f9',
      fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      fontSizeBase: '15px',
      spacingUnit: '4px',
    },
  };
}

let stripeScriptPromise: Promise<StripeConstructor> | null = null;

export function loadStripeDahliaJs(): Promise<StripeConstructor> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Stripe Dahlia SDK requires a browser environment.'));
  }
  if (typeof window.Stripe === 'function') {
    return Promise.resolve(window.Stripe);
  }
  if (stripeScriptPromise) {
    return stripeScriptPromise;
  }

  stripeScriptPromise = new Promise<StripeConstructor>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${STRIPE_DAHLIA_SCRIPT_URL}"]`,
    );
    const onLoad = () => {
      if (typeof window.Stripe === 'function') {
        resolve(window.Stripe);
      } else {
        stripeScriptPromise = null;
        reject(new Error('Stripe.js loaded cleanly but window.Stripe is unavailable.'));
      }
    };
    const onError = () => {
      stripeScriptPromise = null;
      reject(new Error('Failed to load https://js.stripe.com/dahlia/stripe.js. Check Content-Security-Policy or network access.'));
    };

    if (existing) {
      existing.addEventListener('load', onLoad, { once: true });
      existing.addEventListener('error', onError, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = STRIPE_DAHLIA_SCRIPT_URL;
    script.async = true;
    script.addEventListener('load', onLoad, { once: true });
    script.addEventListener('error', onError, { once: true });
    document.head.appendChild(script);
  });

  return stripeScriptPromise;
}

export async function fetchStripeConfig(): Promise<StripeConfigResponse> {
  const res = await fetch('/api/stripe/config', { credentials: 'include' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load Stripe billing configuration');
  }
  return data as StripeConfigResponse;
}

export async function fetchSubscriptionStatus(sessionId?: string): Promise<StripeSubscriptionRecord | null> {
  const qs = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : '';
  const res = await fetch(`/api/stripe/subscription${qs}`, { credentials: 'include' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load subscription status');
  }
  return (data.subscription as StripeSubscriptionRecord | null) ?? null;
}

export async function createCheckoutSession(payload: {
  planId: string;
  priceId?: string | null;
  idempotencyKey?: string;
  returnUrl?: string;
}): Promise<CheckoutSessionResult> {
  const res = await fetch('/api/stripe/create-checkout-session', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to create Stripe Checkout session');
  }
  return data as CheckoutSessionResult;
}

export async function mountEmbeddedCheckoutForm(options: {
  stripeFactory: StripeConstructor;
  publishableKey: string;
  clientSecret: string;
  mountTarget: string | HTMLElement;
  appearance: StripeAppearance;
  onConfirmStarted?: () => void;
  onConfirmResult?: (result: { ok: boolean; error?: string }) => void;
  onError?: (message: string) => void;
}): Promise<{ unmount: () => void }> {
  const stripe = options.stripeFactory(options.publishableKey);
  const checkout = stripe.initCheckoutFormSdk({
    clientSecret: options.clientSecret,
    appearance: options.appearance,
  });

  const checkoutForm = checkout.createForm({ layout: 'expanded' });
  checkoutForm.mount(options.mountTarget);

  const loadActionsResult = await checkout.loadActions();
  if (loadActionsResult.type !== 'success' || !loadActionsResult.actions) {
    const msg = loadActionsResult.error?.message || 'Unable to initialize Stripe Checkout confirm actions.';
    options.onError?.(msg);
  } else {
    const actions = loadActionsResult.actions;
    checkoutForm.on('confirm', async (event) => {
      options.onConfirmStarted?.();
      try {
        const res = await actions.confirm({ formConfirmEvent: event });
        if (res && res.type === 'error') {
          const msg = res.error?.message || 'Payment confirmation did not complete.';
          options.onConfirmResult?.({ ok: false, error: msg });
        } else {
          options.onConfirmResult?.({ ok: true });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unexpected Stripe confirmation error';
        options.onConfirmResult?.({ ok: false, error: msg });
      }
    });
  }

  return {
    unmount: () => {
      try {
        checkoutForm.destroy?.();
      } catch {
        // Ignore cleanup errors when node already unmounted
      }
      try {
        checkoutForm.unmount?.();
      } catch {
        // Ignore unmount errors
      }
    },
  };
}
