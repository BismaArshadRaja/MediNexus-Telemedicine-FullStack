import api from "./api";

const TOKEN_KEY = "medinexus_token";
const USER_KEY = "medinexus_user";

export async function register({
  fullName,
  email,
  password,
  role = "patient",
  specialty,
  consentTelemedicine = true,
  consentAI = true,
}) {
  const { data } = await api.post("/api/auth/register", {
    full_name: fullName,
    email,
    password,
    role,
    specialty,
    consent_telemedicine: consentTelemedicine,
    consent_ai: consentAI,
  });
  persistSession(data);
  return data.user;
}

// Returns either a user (logged in) or { mfa_required: true, mfa_token, dev_code?, delivery }
export async function login({ email, password }) {
  const { data } = await api.post("/api/auth/login", { email, password });
  if (data.mfa_required) return data;
  persistSession(data);
  return data.user;
}

export async function verifyMfa({ mfaToken, code }) {
  const { data } = await api.post("/api/auth/mfa/verify", { mfa_token: mfaToken, code });
  persistSession(data);
  return data.user;
}

export function logout() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export async function fetchCurrentUser() {
  const { data } = await api.get("/api/auth/me");
  return data;
}

export function getStoredUser() {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    localStorage.removeItem(USER_KEY);
    return null;
  }
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function updateStoredUser(user) {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

function persistSession(data) {
  localStorage.setItem(TOKEN_KEY, data.access_token);
  localStorage.setItem(USER_KEY, JSON.stringify(data.user));
}

// Where each role should land after logging in - used by Login.jsx
export function dashboardPathForRole(role) {
  if (role === "doctor") return "/doctor-dashboard";
  if (role === "admin") return "/admin-dashboard";
  return "/dashboard";
}
