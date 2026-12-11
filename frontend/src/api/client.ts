import axios, { type AxiosError, type InternalAxiosRequestConfig } from "axios";

function normalizeApiBaseUrl(raw?: string): string {
  const value = (raw || "").trim().replace(/\/+$/, "");
  if (!value) return "/api/v1";
  if (value.startsWith("http") && !value.endsWith("/api/v1")) {
    return `${value}/api/v1`;
  }
  return value;
}

const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

export const TOKEN_STORAGE_KEY = "civicfix_tokens";

export interface StoredTokens {
  access_token: string;
  refresh_token: string;
}

export function getStoredTokens(): StoredTokens | null {
  const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredTokens;
  } catch {
    return null;
  }
}

export function setStoredTokens(tokens: StoredTokens | null): void {
  if (!tokens) {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    return;
  }
  localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(tokens));
}

export function resolveMediaUrl(filePath: string): string {
  const clean = filePath.replace(/^\/+/, "");
  if (API_BASE_URL.startsWith("http")) {
    const origin = new URL(API_BASE_URL).origin;
    return `${origin}/uploads/${clean}`;
  }
  return `/uploads/${clean}`;
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
});

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const tokens = getStoredTokens();
  if (tokens?.access_token) {
    config.headers.Authorization = `Bearer ${tokens.access_token}`;
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    if (error.response?.status === 401 && original && !original._retry) {
      const tokens = getStoredTokens();
      if (!tokens?.refresh_token || original.url?.includes("/auth/")) {
        return Promise.reject(error);
      }

      original._retry = true;
      if (!refreshPromise) {
        refreshPromise = axios
          .post<{ access_token: string; refresh_token: string }>(`${API_BASE_URL}/auth/refresh`, {
            refresh_token: tokens.refresh_token,
          })
          .then((res) => {
            setStoredTokens({
              access_token: res.data.access_token,
              refresh_token: res.data.refresh_token,
            });
            return res.data.access_token;
          })
          .catch(() => {
            setStoredTokens(null);
            return null;
          })
          .finally(() => {
            refreshPromise = null;
          });
      }

      const newAccess = await refreshPromise;
      if (newAccess) {
        original.headers.Authorization = `Bearer ${newAccess}`;
        return apiClient(original);
      }
    }
    return Promise.reject(error);
  }
);

export function extractErrorMessage(err: unknown, fallback = "Request failed"): string {
  if (axios.isAxiosError(err)) {
    const detail = (err.response?.data as { detail?: unknown } | undefined)?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: string };
      if (first?.msg) return first.msg;
    }
    return err.message || fallback;
  }
  if (err instanceof Error) return err.message;
  return fallback;
}

