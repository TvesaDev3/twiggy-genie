
"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { ChatMessage, ChatResponse, PendingOrder } from "@/types";

export function useChat(onCartChanged?: () => void) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pendingOrder, setPendingOrder] = useState<PendingOrder | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const endRef = useRef<HTMLDivElement>(null);
  const loadingRef = useRef(false);

  useEffect(() => {
    const container = endRef.current?.parentElement;
    if (container) {
      container.scrollTo({
        top: container.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [messages, loading]);

  const send = useCallback(
    async (text: string) => {
      const cleanText = text.trim();

      if (!cleanText || loadingRef.current) return;

      loadingRef.current = true;
      setError("");
      setLoading(true);

      const history = messages.slice(-20).map(({ role, text }) => ({
        role,
        text,
      }));

      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "user",
          text: cleanText,
        },
      ]);

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: cleanText,
            history: [...history, { role: "user", text: cleanText }],
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.message ?? data.error ?? "Unable to send message.",
          );
        }

        const chat = data as ChatResponse;

        setMessages((current) => [
          ...current,
          {
            id: crypto.randomUUID(),
            role: "model",
            text: chat.message,
            toolEvents: chat.toolEvents,
          },
        ]);

        setPendingOrder(chat.pendingOrder ?? null);

        // Only add_to_cart is an MCP tool that mutates the cart.
        // Remove and clear operations use the Commerce REST API.
        const cartWasChanged =
          Array.isArray(chat.toolEvents) &&
          chat.toolEvents.some(
            (event) =>
              event.status === "success" &&
              event.name === "add_to_cart",
          );

        if (cartWasChanged) {
          onCartChanged?.();
        }
      } catch (caught) {
        setError(
          caught instanceof Error
            ? caught.message
            : "Unable to send message.",
        );
      } finally {
        loadingRef.current = false;
        setLoading(false);
      }
    },
    [messages, onCartChanged],
  );

  const clear = useCallback(() => {
    setMessages([]);
    setPendingOrder(null);
    setError("");
  }, []);

  const clearPendingOrder = useCallback(() => {
    setPendingOrder(null);
  }, []);

  return {
    messages,
    pendingOrder,
    loading,
    error,
    send,
    clear,
    clearPendingOrder,
    endRef,
  };
}
