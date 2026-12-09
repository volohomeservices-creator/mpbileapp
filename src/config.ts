import Constants from 'expo-constants';
import { Platform } from 'react-native';

const extra = Constants.expoConfig?.extra as Record<string, string> | undefined;

/**
 * The base URL for all API requests.
 * Set via API_BASE_URL in the appropriate .env.* file.
 * Never hardcode URLs — they change per environment.
 */
const envApiUrl = process.env.EXPO_PUBLIC_API_URL || extra?.API_BASE_URL;

const defaultApiUrl = Platform.OS === 'web'
  ? 'http://localhost:5001'
  : 'http://localhost:5001';

export const API_BASE_URL: string = envApiUrl || defaultApiUrl;

export const APP_VARIANT: string = extra?.APP_VARIANT ?? 'development';

/**
 * Polling interval for customer tracking (ms).
 * Mirrors the web app's polling behavior.
 */
export const TRACKING_POLL_INTERVAL_MS = 10_000; // 10 seconds

/**
 * How often the Partners sends location updates (ms).
 */
export const Partners_LOCATION_PUSH_INTERVAL_MS = 10_000; // 10 seconds
