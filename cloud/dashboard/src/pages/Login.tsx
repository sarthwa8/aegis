import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { login } from "../lib/auth.js";
import { Shield } from "../App.js";

export function Login(): React.ReactElement {
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(email.trim(), password);
      nav("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <div className="center" style={{ marginBottom: 14 }}><Shield size={30} /></div>
      <h1 className="center">Aegis — team spend</h1>
      <p className="center">Sign in to your organization's spend dashboard.</p>
      <label htmlFor="email">Email</label>
      <input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <label htmlFor="pw">Password</label>
      <input id="pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      <button className="btn" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      {error && <div className="error center">{error}</div>}
    </form>
  );
}
