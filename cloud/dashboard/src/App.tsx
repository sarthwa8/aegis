import React from "react";
import { HashRouter, Routes, Route, NavLink, Navigate, useNavigate } from "react-router-dom";
import { Login } from "./pages/Login.js";
import { Dashboard } from "./pages/Dashboard.js";
import { Policy } from "./pages/Policy.js";
import { currentIdentity, loadSession, logout } from "./lib/auth.js";
import { getConfig, isConfigured } from "./lib/config.js";

export function Shield({ size = 20 }: { size?: number }): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" fill="none" width={size} height={size} aria-hidden="true">
      <path d="M12 2 L20 5 V11 C20 16.2 16.6 20.3 12 22 C7.4 20.3 4 16.2 4 11 V5 Z" stroke="var(--brass)" strokeWidth="1.6" fill="var(--glow)" />
      <path d="M12 7 V14 M8.7 11.4 L12 14 L15.3 11.4" stroke="var(--brass)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Nav(): React.ReactElement {
  const nav = useNavigate();
  const id = currentIdentity();
  return (
    <nav className="nav wrap">
      <div className="brand">
        <Shield /> Aegis <span className="muted" style={{ fontWeight: 400, fontSize: 12 }}>· team spend</span>
      </div>
      <div className="nav-right">
        <NavLink to="/" end className={({ isActive }) => "tab" + (isActive ? " active" : "")}>Spend</NavLink>
        <NavLink to="/policy" className={({ isActive }) => "tab" + (isActive ? " active" : "")}>Policy</NavLink>
        {id && (
          <span className={"pill" + (id.role === "admin" || id.role === "owner" ? " admin" : "")}>{id.email}</span>
        )}
        <button className="btn-link" onClick={() => { logout(); nav("/login"); }}>Sign out</button>
      </div>
    </nav>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }): React.ReactElement {
  if (!loadSession()) return <Navigate to="/login" replace />;
  return (
    <>
      <Nav />
      <main className="wrap">{children}</main>
    </>
  );
}

export function App(): React.ReactElement {
  if (!isConfigured(getConfig())) {
    return (
      <div className="card">
        <h1>Not configured</h1>
        <p>
          This dashboard has no API endpoint set. In a deployment, Terraform writes{" "}
          <code>config.js</code> with the API URL, Cognito region, and client id. For local dev,
          set <code>VITE_AEGIS_API_URL</code>, <code>VITE_AEGIS_REGION</code>, and{" "}
          <code>VITE_AEGIS_CLIENT_ID</code>.
        </p>
      </div>
    );
  }
  return (
    <HashRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<RequireAuth><Dashboard /></RequireAuth>} />
        <Route path="/policy" element={<RequireAuth><Policy /></RequireAuth>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
