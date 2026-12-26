"use client";

import { useCallback, useEffect, useState } from "react";

import type { AuthUser } from "@/types";

type SessionState =
  | "loading"
  | "authenticated"
  | "unauthenticated"
  | "error";

export function useAuth() {
  const [state, setState] = useState<SessionState>("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [error, setError] = useState("");

  const restoreSession = useCallback(async () => {
    setState("loading");
    setError("");

    try {
      const response = await fetch("/api/auth/session", { cache: "no-store" });
      const data = await response.json();

      if (response.ok && data.authenticated === true) {
        setUser(data.user ?? null);
        setState("authenticated");
        return;
      }

      if (response.status >= 500) {
        setState("error");
        setError(data.message ?? "Unable to validate your session.");
        return;
      }

      setUser(null);
      setState("unauthenticated");
    } catch {
      setState("error");
      setError("Unable to reach the session service.");
    }
  }, []);

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  const logout = useCallback(async () => {
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      const data = await response.json();
      if (!response.ok) {
        return { ok: false, error: data.message ?? data.error ?? "Unable to log out." };
      }
      setUser(null);
      setState("unauthenticated");
      setError("");
      return { ok: true, error: "" };
    } catch {
      return { ok: false, error: "Unable to reach the logout service." };
    }
  }, []);

  return { state, user, error, restoreSession, logout };
}
