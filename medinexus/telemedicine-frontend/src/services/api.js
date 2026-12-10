import axios from "axios";

// Point this at your running backend (defaults to same-origin when served by Express)
const rawApiUrl = (import.meta.env.VITE_API_URL || "").trim();
export const API_BASE_URL = /^https?:\/\//i.test(rawApiUrl) ? rawApiUrl.replace(/\/+$/, "") : "";

const api = axios.create({
  baseURL: API_BASE_URL,
});

// Attach the JWT token (if we have one) to every request automatically
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("medinexus_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// If the backend says our token is invalid/expired, clear it and send the
// user back to login instead of leaving them stuck on a broken page.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      const reqUrl = error.config?.url || "";
      const sentAuth = error.config?.headers?.Authorization || "";
      const currentToken = localStorage.getItem("medinexus_token");
      const isAuthEndpoint = reqUrl.includes("/api/auth/login") || reqUrl.includes("/api/auth/register");
      const matchesCurrent = !currentToken || sentAuth === `Bearer ${currentToken}`;

      if (!isAuthEndpoint && matchesCurrent) {
        localStorage.removeItem("medinexus_token");
        localStorage.removeItem("medinexus_user");
        if (window.location.pathname !== "/") {
          window.location.href = "/";
        }
      }
    }
    return Promise.reject(error);
  }
);

export default api;
