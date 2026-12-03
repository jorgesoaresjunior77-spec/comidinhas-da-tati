import { createContext, useContext, useEffect, useMemo, useReducer, type ReactNode } from 'react';
import { cartItemCount, cartReducer, cartTotal, type CartAction, type CartLine } from './cartLogic';

const STORAGE_KEY = 'cdt.cart.v1';

function load(): CartLine[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as CartLine[]) : [];
  } catch {
    return [];
  }
}

interface CartValue {
  lines: CartLine[];
  totalCents: number;
  itemCount: number;
  dispatch: (a: CartAction) => void;
}

const CartCtx = createContext<CartValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, dispatch] = useReducer(cartReducer, undefined, load);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
    } catch {
      /* armazenamento indisponível: o carrinho segue só em memória */
    }
  }, [lines]);

  const value = useMemo(
    () => ({ lines, dispatch, totalCents: cartTotal(lines), itemCount: cartItemCount(lines) }),
    [lines],
  );
  return <CartCtx.Provider value={value}>{children}</CartCtx.Provider>;
}

export function useCart(): CartValue {
  const ctx = useContext(CartCtx);
  if (!ctx) throw new Error('useCart precisa estar dentro de <CartProvider>');
  return ctx;
}
