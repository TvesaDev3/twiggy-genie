"use client";

import { LoaderCircle } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { AuthScreen } from "@/components/auth/AuthScreen";
import { useAuth } from "@/hooks/useAuth";

export default function Home() {
  const auth = useAuth();

  if (auth.state === "loading") {
    return (
      <main className="session-state">
        <LoaderCircle className="spin" />
        <p>Restoring your session…</p>
      </main>
    );
  }

  if (auth.state === "error") {
    return (
      <main className="session-state">
        <h1>Session unavailable</h1>
        <p>{auth.error}</p>
        <button className="primary-button" type="button" onClick={() => void auth.restoreSession()}>Try again</button>
      </main>
    );
  }

  if (auth.state !== "authenticated") {
    return <AuthScreen onAuthenticated={() => void auth.restoreSession()} />;
  }

  return <AppShell user={auth.user} onLogout={auth.logout} />;
}
