"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { usePathname } from "next/navigation";
import type { Product } from "@/types";
import { resolveUnitPrice } from "@/lib/pricing";
import type { StoreSettings } from "@/lib/data/store-settings";
import { EMPTY_CART, type CartView, type CartViewItem } from "@/lib/cart/types";
import {
  addToCartAction,
  clearCartAction,
  getCartAction,
  importLegacyCartAction,
  removeCartItemAction,
  updateCartQuantityAction,
  type CartActionResult,
} from "@/lib/actions/cart";
import { trackAddToCart } from "@/lib/analytics/ga4";

/**
 * Client view over the server-owned cart.
 *
 * The cart itself lives in Postgres (see lib/cart/service.ts); this provider
 * only mirrors it, so there is no localStorage divergence between tabs.
 *
 * The cart is loaded after hydration (getCartAction) rather than read by the
 * root layout. A per-visitor read in the root layout made every page on the
 * site request-time rendered -- including the SEO landing pages bots crawl --
 * so nothing could be served from the CDN cache. The load only runs when this
 * browser can actually own a cart (see mayHaveCart), or on the cart and
 * checkout pages, so first-time visitors and crawlers trigger no request.
 * `ready` is false until the cart is known; surfaces that would otherwise
 * claim "your cart is empty" wait on it.
 *
 * Every mutation applies an optimistic patch for responsiveness, then replaces
 * state wholesale with the authoritative cart the action returns. That replace
 * is also the rollback: a rejected add simply resolves to the unchanged cart.
 */

export type CartItem = CartViewItem;

/** Repriced client-side so an optimistic quantity change re-tiers instantly. */
export function cartItemUnitPrice(item: CartItem): number {
  return resolveUnitPrice(item.price, item.priceTiers, item.quantity);
}

export interface AddCartItemOptions {
  quantity?: number;
  personalizationText?: string;
  logoUrl?: string;
  logoFileName?: string;
  giftWrap?: boolean;
  /** Paid logo branding on a campaign kit (ignored for other products). */
  logoBranding?: boolean;
  /** Set the product's cart quantity to exactly `quantity` (Buy Now) rather than adding to it. */
  replace?: boolean;
}

interface CartContextValue extends StoreSettings {
  items: CartItem[];
  count: number;
  merchandiseSubtotal: number;
  giftWrapTotal: number;
  subtotal: number;
  /** True while any mutation is in flight -- drives disabled/busy affordances. */
  pending: boolean;
  /** False until this visitor's cart has been read from the server. */
  ready: boolean;
  /** Customer-facing message from the last rejected mutation, if any. */
  error: string | null;
  clearError: () => void;
  addItem: (product: Product, options?: number | AddCartItemOptions) => Promise<CartActionResult>;
  /** Addressed by cart-line id, NOT product id: the same product can occupy
   *  several lines with different personalization. */
  updateQuantity: (lineId: string, quantity: number) => void;
  removeItem: (lineId: string) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

type OptimisticPatch =
  | { type: "replace"; cart: CartView }
  | { type: "quantity"; lineId: string; quantity: number }
  | { type: "remove"; lineId: string }
  | { type: "clear" };

export function CartProvider({
  children,
  settings,
  initialCart,
}: {
  children: React.ReactNode;
  /** Fetched server-side (app/layout.tsx) from the same source the Razorpay
   * order route uses, so what the customer sees here always matches what
   * they're actually charged. */
  settings: StoreSettings;
  /** Optional server-read cart. When omitted the cart is loaded after hydration. */
  initialCart?: CartView;
}) {
  const { giftWrapPrice, minOrderQuantity } = settings;
  const [cart, setCart] = useState<CartView>(initialCart ?? EMPTY_CART);
  const [loaded, setLoaded] = useState(initialCart !== undefined);
  const loadStarted = useRef(initialCart !== undefined);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [optimisticCart, applyPatch] = useOptimistic(cart, reduceOptimistic);
  const pathname = usePathname();

  // Guards against a stale response from a slow earlier request overwriting a
  // newer one -- the classic double-click race, now resolved by sequence
  // number rather than by hoping the network cooperates. The initial load
  // takes a ticket too, so it can never overwrite a mutation's result.
  const sequence = useRef(0);

  // Re-checked on navigation: a visitor without a cart hint who signs in, or
  // who opens /cart, triggers the read at that point.
  useEffect(() => {
    if (loadStarted.current) return;
    if (!mayHaveCart() && !isCartPath(pathname)) return;
    loadStarted.current = true;
    const ticket = sequence.current;
    getCartAction()
      .then((cartView) => {
        if (ticket === sequence.current) setCart(cartView);
        if (cartView.items.length > 0) rememberCart();
      })
      .catch(() => {
        // Leave the (empty) cart in place; the next mutation returns the truth.
      })
      .finally(() => setLoaded(true));
  }, [pathname]);

  // Only the cart and checkout pages wait. Elsewhere the header badge simply
  // appears once the read returns.
  const ready = loaded || !isCartPath(pathname);

  useImportLegacyCart(setCart);

  const dispatch = useCallback(
    (patch: OptimisticPatch, action: () => Promise<CartActionResult>) => {
      const ticket = ++sequence.current;
      setError(null);
      return new Promise<CartActionResult>((resolve) => {
        startTransition(async () => {
          applyPatch(patch);
          const result = await action();
          if (ticket === sequence.current) {
            // Replacing with the server's cart is simultaneously the commit and
            // the rollback; on failure it is simply the pre-mutation state.
            setCart(result.cart);
            setLoaded(true);
            loadStarted.current = true;
            if (result.error) setError(result.error);
          }
          if (result.cart.items.length > 0) rememberCart();
          resolve(result);
        });
      });
    },
    [applyPatch],
  );

  const value = useMemo<CartContextValue>(() => {
    const items = optimisticCart.items;
    const merchandiseSubtotal = items.reduce((sum, item) => sum + cartItemUnitPrice(item) * item.quantity, 0);
    const giftWrapTotal = items.reduce((sum, item) => sum + (item.giftWrap ? giftWrapPrice : 0), 0);

    return {
      ...settings,
      items,
      count: items.reduce((sum, item) => sum + item.quantity, 0),
      merchandiseSubtotal,
      giftWrapTotal,
      subtotal: merchandiseSubtotal + giftWrapTotal,
      pending,
      ready,
      error,
      clearError: () => setError(null),

      async addItem(product, options) {
        const normalized = typeof options === "number" ? { quantity: options } : options ?? {};
        const minimum = product.category === "new-year-gifting-kits" ? product.minQuantity : Math.max(product.minQuantity, minOrderQuantity);
        const quantity = Math.max(normalized.quantity ?? minimum, minimum);

        // No optimistic patch for adds: the line id is minted by the database,
        // and inventory may reject the add outright. The transition's `pending`
        // flag carries the feedback instead of a fabricated row.
        const result = await dispatch({ type: "replace", cart: optimisticCart }, () =>
          addToCartAction({
            productRef: product.id,
            quantity,
            customization: {
              personalizationText: normalized.personalizationText,
              logoUrl: normalized.logoUrl,
              logoFileName: normalized.logoFileName,
              giftWrap: Boolean(normalized.giftWrap),
              logoBranding: Boolean(normalized.logoBranding),
            },
            replace: Boolean(normalized.replace),
          }),
        );
        if (!result.error) {
          // The server may clamp a requested quantity to current stock. Report
          // the committed delta, never the button's requested quantity.
          const previousQuantity = optimisticCart.items
            .filter((item) => item.productId === product.id)
            .reduce((sum, item) => sum + item.quantity, 0);
          const actualLine = result.cart.items.find((item) => item.productId === product.id);
          const actualQuantity = result.cart.items
            .filter((item) => item.productId === product.id)
            .reduce((sum, item) => sum + item.quantity, 0) - previousQuantity;
          if (actualQuantity > 0) {
          trackAddToCart({
            item_id: actualLine?.productCode ?? product.productCode ?? product.id,
            item_name: product.name,
            ...(actualLine?.category ?? product.category ? { item_category: actualLine?.category ?? product.category } : {}),
            ...(actualLine?.variantName ? { item_variant: actualLine.variantName } : {}),
            price: actualLine?.unitPrice ?? resolveUnitPrice(product.price ?? 0, product.priceTiers, quantity),
            quantity: actualQuantity,
          });
          }
        }
        return result;
      },

      updateQuantity(lineId, quantity) {
        dispatch({ type: "quantity", lineId, quantity }, () => updateCartQuantityAction({ lineId, quantity }));
      },

      removeItem(lineId) {
        dispatch({ type: "remove", lineId }, () => removeCartItemAction({ lineId }));
      },

      clearCart() {
        dispatch({ type: "clear" }, () => clearCartAction());
      },
    };
  }, [optimisticCart, settings, giftWrapPrice, minOrderQuantity, pending, ready, error, dispatch]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

/**
 * A readable marker that this browser has put something in a cart. The cart
 * cookie itself (gg_cart) is httpOnly and stays that way; this only says "a
 * cart may exist, ask the server", and carries no identifier. Written here,
 * client-side, because a cookie set by a Server Action re-renders the page.
 */
const CART_HINT_COOKIE = "gg_cart_hint";
const CART_HINT_MAX_AGE = 60 * 60 * 24 * 30; // matches gg_cart

function rememberCart() {
  if (document.cookie.includes(`${CART_HINT_COOKIE}=`)) return;
  document.cookie = `${CART_HINT_COOKIE}=1; path=/; max-age=${CART_HINT_MAX_AGE}; samesite=lax`;
}

/** A guest with a cart hint, or a signed-in customer (Supabase's session
 * cookies are readable by design), may own a server cart. */
function mayHaveCart() {
  return /(?:^|;\s*)(?:gg_cart_hint=|sb-[^=;]+-auth-token)/.test(document.cookie);
}

/** Pages whose whole content is the cart; they always ask the server, which
 * also covers guests whose cart predates the hint cookie. */
function isCartPath(pathname: string | null) {
  return pathname === "/cart" || pathname?.startsWith("/checkout") === true;
}

const LEGACY_CART_KEY = "giftaguru-cart";

/**
 * Migrates a cart left behind by the previous localStorage implementation.
 *
 * Runs once per browser: the key is removed before the request is awaited, so
 * a re-render or a failed import can't replay it. The server treats the
 * payload as an untrusted add request, so nothing here is load-bearing for
 * correctness -- it only spares in-flight shoppers from losing their basket
 * the moment this deploys.
 */
function useImportLegacyCart(setCart: (cart: CartView) => void) {
  const done = useRef(false);

  useEffect(() => {
    if (done.current) return;
    done.current = true;

    let legacy: unknown;
    try {
      const raw = window.localStorage.getItem(LEGACY_CART_KEY);
      if (!raw) return;
      window.localStorage.removeItem(LEGACY_CART_KEY);
      legacy = JSON.parse(raw);
    } catch {
      // Unreadable or unparseable storage: nothing to migrate.
      return;
    }

    if (!Array.isArray(legacy) || legacy.length === 0) return;

    const items = legacy
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
      .map((item) => ({
        id: String(item.id ?? ""),
        quantity: Number(item.quantity ?? 0),
        personalizationText: typeof item.personalizationText === "string" ? item.personalizationText : undefined,
        logoUrl: typeof item.logoUrl === "string" ? item.logoUrl : undefined,
        logoFileName: typeof item.logoFileName === "string" ? item.logoFileName : undefined,
        giftWrap: Boolean(item.giftWrap),
      }))
      .filter((item) => item.id && Number.isFinite(item.quantity) && item.quantity > 0)
      .slice(0, 50);

    if (items.length === 0) return;

    void importLegacyCartAction({ items }).then((result) => setCart(result.cart));
  }, [setCart]);
}

function reduceOptimistic(state: CartView, patch: OptimisticPatch): CartView {
  switch (patch.type) {
    case "replace":
      return patch.cart;
    case "clear":
      return { items: [], count: 0, merchandiseSubtotal: 0, giftWrapTotal: 0, subtotal: 0 };
    case "remove":
      return withItems(state, state.items.filter((item) => item.lineId !== patch.lineId));
    case "quantity":
      return withItems(
        state,
        patch.quantity <= 0
          ? state.items.filter((item) => item.lineId !== patch.lineId)
          : state.items.map((item) =>
              item.lineId === patch.lineId ? { ...item, quantity: patch.quantity } : item,
            ),
      );
  }
}

/** Totals are recomputed from lines so an optimistic view stays self-consistent. */
function withItems(state: CartView, items: CartViewItem[]): CartView {
  const merchandiseSubtotal = items.reduce((sum, item) => sum + cartItemUnitPrice(item) * item.quantity, 0);
  const giftWrapTotal = state.giftWrapTotal;
  return {
    items,
    count: items.reduce((sum, item) => sum + item.quantity, 0),
    merchandiseSubtotal,
    giftWrapTotal,
    subtotal: merchandiseSubtotal + giftWrapTotal,
  };
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used within CartProvider");
  return context;
}
