import { PermissionsAndroid, Platform } from 'react-native';
import {
  AuthorizationStatus,
  requestPermission,
  registerDeviceForRemoteMessages,
  getToken,
  onTokenRefresh,
} from '@react-native-firebase/messaging';
import { registerDeviceToken } from '@/api/deviceTokens';
import { ensureNativeFirebaseApp, getNativeMessaging } from '@/lib/firebase-native-auth';
import { monitor } from '@/lib/monitor';

/**
 * Request user permission for push notifications and register FCM token with the backend.
 */
export async function setupFcmNotifications(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    await ensureNativeFirebaseApp();
    const nativeMessaging = getNativeMessaging();
    if (!nativeMessaging) {
      monitor.warn('[FCM] Native messaging module unavailable.');
      return null;
    }

    // 1. Android 13+ (API 33+) requires explicit POST_NOTIFICATIONS runtime permission
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      try {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          monitor.info('[FCM] Android POST_NOTIFICATIONS permission denied.');
          return null;
        }
      } catch (permErr) {
        monitor.warn('[FCM] Android POST_NOTIFICATIONS request failed', permErr);
      }
    }

    // 2. Request Firebase Messaging Permission
    const authStatus = await requestPermission(nativeMessaging);
    const enabled =
      authStatus === AuthorizationStatus.AUTHORIZED ||
      authStatus === AuthorizationStatus.PROVISIONAL;

    if (!enabled) {
      monitor.info('[FCM] Push notifications permission denied.');
      return null;
    }

    // 3. Register with APNs for iOS if needed
    if (Platform.OS === 'ios') {
      await registerDeviceForRemoteMessages(nativeMessaging);
    }

    // 4. Get FCM Token
    const fcmToken = await getToken(nativeMessaging);
    if (fcmToken) {
      monitor.info('[FCM] Device token acquired.');
      await registerDeviceToken(fcmToken, Platform.OS === 'android' ? 'android' : 'ios');
      return fcmToken;
    }

    return null;
  } catch (error) {
    monitor.error('[FCM] Setup failed', error);
    return null;
  }
}

/**
 * Set up token refresh listener to update server when Firebase refreshes the token.
 */
export function listenForFcmTokenRefresh(): () => void {
  if (Platform.OS === 'web') return () => {};
  try {
    const nativeMessaging = getNativeMessaging();
    if (!nativeMessaging) return () => {};
    return onTokenRefresh(nativeMessaging, async (newToken: string) => {
      try {
        await registerDeviceToken(newToken, Platform.OS === 'android' ? 'android' : 'ios');
      } catch (err) {
        monitor.warn('[FCM] Failed to update refreshed token on server', err);
      }
    });
  } catch (err) {
    monitor.warn('[FCM] Failed to attach onTokenRefresh listener', err);
    return () => {};
  }
}
