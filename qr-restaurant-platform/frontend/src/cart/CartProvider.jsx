import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';

export const MAX_QUANTITY = 20;
const STORAGE_KEY = 'ndop_cart_v1';

const CartContext = createContext(null);

const EMPTY = {
  tableToken: null,
  restaurantName: '',
  tableNumber: null,
  currency: 'XOF',
  settings: {},
  items: [],
};

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) return EMPTY;
    return { ...EMPTY, ...parsed };
  } catch {
    return EMPTY;
  }
}

function itemKey(productId, options, notes = '', variantId = '') {
  const optionIds = (options || []).map((option) => option.id).sort().join(',');
  return `${productId}|${variantId || ''}|${optionIds}|${notes || ''}`;
}

export function CartProvider({ children }) {
  const [state, setState] = useState(loadState);
  const { user } = useAuth();

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* stockage indisponible */
    }
  }, [state]);

  // Un compte client ou changé de contexte ne doit pas hériter d'un panier inattendu.
  useEffect(() => {
    if (user && user.role !== 'client') {
      setState((prev) => (prev.items.length ? { ...prev, items: [] } : prev));
    }
  }, [user]);

  const setTableContext = useCallback(
    ({ tableToken, restaurantName, tableNumber, currency, settings }) => {
      setState((prev) => {
        const sameTable = prev.tableToken === tableToken;
        return {
          ...prev,
          tableToken,
          restaurantName,
          tableNumber,
          currency: currency || prev.currency,
          settings: settings || {},
          items: sameTable ? prev.items : [],
        };
      });
    },
    []
  );

  const addItem = useCallback((product, quantity = 1, options = [], notes = '', variant = null) => {
    setState((prev) => {
      const basePrice = variant ? Number(variant.price) : Number(product.price);
      const price =
        basePrice + (options || []).reduce((sum, option) => sum + Number(option.price), 0);
      const key = itemKey(product.id, options, notes, variant?.id);
      const existing = prev.items.find((item) => item.key === key);
      if (existing) {
        return {
          ...prev,
          items: prev.items.map((item) =>
            item.key === key
              ? { ...item, quantity: Math.min(MAX_QUANTITY, item.quantity + quantity) }
              : item
          ),
        };
      }
      return {
        ...prev,
        items: [
          ...prev.items,
          {
            key,
            productId: product.id,
            name: product.name,
            basePrice,
            price,
            image: product.photoUrl || null,
            quantity: Math.min(MAX_QUANTITY, quantity),
            options: options || [],
            variantId: variant?.id || null,
            variantName: variant?.name || null,
            notes: notes || '',
          },
        ],
      };
    });
  }, []);

  const incQty = useCallback((key) => {
    setState((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.key === key
          ? { ...item, quantity: Math.min(MAX_QUANTITY, item.quantity + 1) }
          : item
      ),
    }));
  }, []);

  const decQty = useCallback((key) => {
    setState((prev) => ({
      ...prev,
      items: prev.items
        .map((item) => (item.key === key ? { ...item, quantity: item.quantity - 1 } : item))
        .filter((item) => item.quantity > 0),
    }));
  }, []);

  const removeItem = useCallback((key) => {
    setState((prev) => ({ ...prev, items: prev.items.filter((item) => item.key !== key) }));
  }, []);

  const clearCart = useCallback(() => {
    setState((prev) => ({ ...prev, items: [] }));
  }, []);

  const { count, subtotal, quantityForProduct } = useMemo(() => {
    const result = state.items.reduce(
      (acc, item) => ({
        count: acc.count + item.quantity,
        subtotal: acc.subtotal + item.price * item.quantity,
      }),
      { count: 0, subtotal: 0 }
    );
    const byProduct = {};
    for (const item of state.items) {
      byProduct[item.productId] = (byProduct[item.productId] || 0) + item.quantity;
    }
    return {
      count: result.count,
      subtotal: result.subtotal,
      quantityForProduct: (productId) => byProduct[productId] || 0,
    };
  }, [state.items]);

  const value = useMemo(
    () => ({
      ...state,
      count,
      subtotal,
      quantityForProduct,
      setTableContext,
      addItem,
      incQty,
      decQty,
      removeItem,
      clearCart,
      itemKey,
    }),
    [state, count, subtotal, quantityForProduct, setTableContext, addItem, incQty, decQty, removeItem, clearCart]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart doit être utilisé dans un CartProvider');
  return ctx;
}
