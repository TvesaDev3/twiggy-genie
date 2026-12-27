"use client";

import { useState } from "react";
import { LoaderCircle, Sparkles } from "lucide-react";

const allergens = ["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"];

type Props = {
  onAuthenticated: () => void;
};

export function AuthScreen({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [diet, setDiet] = useState("veg");
  const [city, setCity] = useState("");
  const [budget, setBudget] = useState("");
  const [selectedAllergens, setSelectedAllergens] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");

    const body = mode === "login"
      ? { email, password }
      : {
          email,
          password,
          displayName,
          diet,
          allergens: selectedAllergens,
          city,
          budget: budget ? Number(budget) : undefined,
        };

    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? data.error ?? "Authentication failed.");
      onAuthenticated();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-brand">
        <div className="brand-mark"><Sparkles size={22} /></div>
        <div>
          <div className="brand-name">Twiggy Genie</div>
          <p>Your craving, one conversation away.</p>
          <img
            src="/food-illustration.png"
            alt="A bowl of food with fresh herbs"
            className="auth-illustration"
          />
        </div>
      </section>
      <section className="auth-card">
        <div className="auth-tabs" role="tablist">
          <button type="button" className={mode === "login" ? "active" : ""} onClick={() => setMode("login")}>Log in</button>
          <button type="button" className={mode === "signup" ? "active" : ""} onClick={() => setMode("signup")}>Create account</button>
        </div>
        <h1>{mode === "login" ? "Welcome back" : "Create your Genie profile"}</h1>
        <p className="auth-subtitle">{mode === "login" ? "Continue your next delicious decision." : "We’ll use this to personalize safe recommendations."}</p>
        <form onSubmit={submit} className="auth-form">
          {mode === "signup" && (
            <label>Display name<input required maxLength={100} value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label>
          )}
          <label>Email<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label>Password<input required type="password" minLength={mode === "signup" ? 12 : 1} autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          {mode === "signup" && (
            <>
              <div className="auth-grid">
                <label>City<input required value={city} onChange={(event) => setCity(event.target.value)} /></label>
                <label>Diet
                  <select value={diet} onChange={(event) => setDiet(event.target.value)}>
                    <option value="veg">Vegetarian</option>
                    <option value="jain">Jain</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-vegetarian</option>
                  </select>
                </label>
              </div>
              <label>Budget preference (optional, ₹)<input type="number" min="1" value={budget} onChange={(event) => setBudget(event.target.value)} /></label>
              <fieldset className="allergen-picker">
                <legend>Allergens</legend>
                {allergens.map((allergen) => (
                  <label key={allergen}>
                    <input type="checkbox" checked={selectedAllergens.includes(allergen)} onChange={(event) => setSelectedAllergens((current) => event.target.checked ? [...current, allergen] : current.filter((item) => item !== allergen))} />
                    {allergen.replace("_", " ")}
                  </label>
                ))}
              </fieldset>
            </>
          )}
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="primary-button" type="submit" disabled={loading}>
            {loading ? <><LoaderCircle className="spin" size={18} /> Please wait</> : mode === "login" ? "Log in" : "Create account"}
          </button>
        </form>
      </section>
    </main>
  );
}
