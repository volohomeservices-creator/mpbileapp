import axios, { AxiosError, AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios';
import { storage } from '@/utils/storage';
import { API_BASE_URL } from '@/config';

export const SECURE_KEYS = {
  TOKEN: 'volo_token',
  REFRESH_TOKEN: 'volo_refresh_token',
  USER: 'volo_user',
} as const;

// ─── Axios Instance ──────────────────────────────────────────

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15_000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

// ─── Request Interceptor: Attach Bearer Token ────────────────

apiClient.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    const token = await storage.getItem(SECURE_KEYS.TOKEN);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ─── Response Interceptor: 401 → Refresh → Retry ────────────

let refreshInFlight: Promise<string> | undefined;

async function refreshSession(): Promise<string> {
  try {
    const refreshToken = await storage.getItem(SECURE_KEYS.REFRESH_TOKEN);
    if (!refreshToken) throw new Error('No refresh token');

    const res = await axios.post(`${API_BASE_URL}/api/auth/mobile-refresh`, { refreshToken }, { timeout: 6000 });
    const { token, refreshToken: nextRefreshToken } = res.data;
    if (!token || !nextRefreshToken) throw new Error('Invalid refresh response');
    await storage.setItem(SECURE_KEYS.TOKEN, token);
    await storage.setItem(SECURE_KEYS.REFRESH_TOKEN, nextRefreshToken);
    return token;
  } catch (error) {
    // Keep stored credentials on temporary network or server failures.
    if (axios.isAxiosError(error) && ![400, 401, 403].includes(error.response?.status ?? 0)) {
      throw error;
    }
    await storage.deleteItem(SECURE_KEYS.TOKEN);
    await storage.deleteItem(SECURE_KEYS.REFRESH_TOKEN);
    await storage.deleteItem(SECURE_KEYS.USER);
    authEventEmitter.emit('logout');
    throw error;
  }
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;

    const isAuthEndpoint = originalRequest?.url && (
      originalRequest.url.includes('/api/auth/pin-login') ||
      originalRequest.url.includes('/api/auth/verify-firebase-token') ||
      originalRequest.url.includes('/api/auth/pre-check') ||
      originalRequest.url.includes('/api/auth/mobile-refresh')
    );

    if (error.response?.status === 401 && originalRequest && !originalRequest._retry && !isAuthEndpoint) {
      originalRequest._retry = true;
      refreshInFlight ??= refreshSession().finally(() => {
        refreshInFlight = undefined;
      });
      const token = await refreshInFlight;
      originalRequest.headers.Authorization = `Bearer ${token}`;
      return apiClient(originalRequest);
    }

    return Promise.reject(error);
  }
);

// ─── Simple event emitter for auth events ───────────────────

type AuthEvent = 'logout';

class AuthEventEmitter {
  private listeners: Record<string, Array<() => void>> = {};

  on(event: AuthEvent, listener: () => void) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(listener);
    return () => this.off(event, listener);
  }

  off(event: AuthEvent, listener: () => void) {
    this.listeners[event] = (this.listeners[event] || []).filter((l) => l !== listener);
  }

  emit(event: AuthEvent) {
    (this.listeners[event] || []).forEach((l) => l());
  }
}

export const authEventEmitter = new AuthEventEmitter();

// ─── Typed API helper ────────────────────────────────────────

export async function apiGet<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  const res = await apiClient.get<T>(url, config);
  return res.data;
}

export async function apiPost<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
  const res = await apiClient.post<T>(url, data, config);
  return res.data;
}

export async function apiPut<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
  const res = await apiClient.put<T>(url, data, config);
  return res.data;
}

export async function apiPatch<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
  const res = await apiClient.patch<T>(url, data, config);
  return res.data;
}

export async function apiDelete<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  const res = await apiClient.delete<T>(url, config);
  return res.data;
}

export function getApiError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    return error.response?.data?.error ?? error.message ?? 'Network error';
  }
  if (error instanceof Error) return error.message;
  return 'An unexpected error occurred';
}
