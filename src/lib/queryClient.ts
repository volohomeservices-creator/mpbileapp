import { QueryClient } from '@tanstack/react-query';
import { MOBILE_CONFIG } from './mobile-config';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error: any) => {
        const status = error?.response?.status ?? error?.status;
        // Do not retry 4xx client errors (401/403/404/400) so UI fails fast
        if (typeof status === 'number' && status >= 400 && status < 500) {
          return false;
        }
        return failureCount < 2;
      },
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 4000),
      staleTime: 15_000,
      gcTime: MOBILE_CONFIG.QUERY_GC_TIME_MS,
      refetchOnWindowFocus: true,
      refetchOnMount: true,
      refetchOnReconnect: true,
    },
  },
});

export function clearAppQueryCache() {
  try {
    queryClient.clear();
  } catch (e) {
    console.warn('[QueryClient] Failed to clear query cache:', e);
  }
}
