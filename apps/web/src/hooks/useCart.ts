"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { Cart } from "@/types";

export function useCart(enabled: boolean) {
  const [cart, setCart] = useState<Cart>({
    id: null,
    restaurant: null,
    items: [],
    subtotal: 0,
    itemCount: 0,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const refreshPromiseRef = useRef<Promise<void> | null>(null);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    if (refreshPromiseRef.current) return refreshPromiseRef.current;

    const request = (async () => {
    setLoading(true);
    setError("");

      try {
        const response = await fetch("/api/cart", { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? data.message ?? "Unable to load your cart.");
        setCart(data);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Unable to load your cart.");
      } finally {
        setLoading(false);
      }
    })();

    refreshPromiseRef.current = request;
    await request;
    refreshPromiseRef.current = null;
  }, [enabled]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const mutate = useCallback(async (input: RequestInfo | URL, init?: RequestInit) => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(input, init);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? data.message ?? "Cart update failed.");
      await refresh();
      return data;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Cart update failed.");
      return null;
    } finally {
      setLoading(false);
    }
  }, [refresh]);

  const setQuantity = useCallback((itemId: string, quantity: number) =>
    mutate(`/api/cart/items/${encodeURIComponent(itemId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quantity }),
    }), [mutate]);

  const remove = useCallback((itemId: string) =>
    mutate(`/api/cart/items/${encodeURIComponent(itemId)}`, { method: "DELETE" }), [mutate]);

  const clear = useCallback(() =>
    mutate("/api/cart", { method: "DELETE" }), [mutate]);

  return { cart, loading, error, refresh, setQuantity, remove, clear };
}
