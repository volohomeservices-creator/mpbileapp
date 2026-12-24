import { alarmExpiry, stopJobAlarm } from './jobAlarm';
import { Platform } from 'react-native';
import { getJobAlert } from './jobAlertStore';
import {
  onMessage,
  onNotificationOpenedApp,
  getInitialNotification,
  setBackgroundMessageHandler,
  type RemoteMessage,
} from '@react-native-firebase/messaging';
import { router } from 'expo-router';
import { queryClient } from '@/lib/queryClient';
import { displayInAppNotification } from './InAppNotificationBanner';
import {
  displayPartnerJobAlert,
  dismissPartnerJobAlert,
} from './PartnerJobAlertModal';
import { useAuthStore } from '@/features/auth/authStore';
import { getNativeMessaging } from '@/lib/firebase-native-auth';
import { monitor } from '@/lib/monitor';

const URGENT_JOB_TYPE_KEYWORDS = [
  'BOOKING_REQUEST',
  'JOB_OFFER',
  'MANUAL_ASSIGNMENT_CREATED',
  'URGENT_JOB',
];

let backgroundHandlerRegistered = false;


function parseNotificationData(raw?: Record<string, any>): Record<string, any> {
  let parsed: Record<string, any> = { ...(raw || {}) };
  if (typeof parsed.payload === 'string') {
    try {
      const inner = JSON.parse(parsed.payload);
      parsed = { ...parsed, ...inner };
    } catch { }
  }
  return parsed;
}

function isUrgentJobType(notifType: string): boolean {
  const upper = notifType.toUpperCase();
  return URGENT_JOB_TYPE_KEYWORDS.some((k) => upper.includes(k));
}

/**
 * Registers the FCM background/quit-state handler at module top-level.
 * Starts the repeating device alarm + vibration for urgent Partner job alerts
 * even when the app is minimized or killed.
 */
export function registerBackgroundNotificationHandler(): void {
  if (Platform.OS === 'web' || backgroundHandlerRegistered) return;

  const nativeMessaging = getNativeMessaging();
  if (!nativeMessaging) return;

  try {
    setBackgroundMessageHandler(nativeMessaging, async (remoteMessage: RemoteMessage) => {
      try {
        const parsedData = parseNotificationData(remoteMessage?.data);
        const rawType = parsedData.type || parsedData.notification_type || '';
        const notifType = typeof rawType === 'string' ? rawType : String(rawType || '');
        const targetRole = parsedData.role;

        // Only ring for Partner job requests
        if (targetRole && targetRole !== 'worker') return;
        const id = parsedData.bookingId || parsedData.booking_id;
        if (notifType === 'MANUAL_ASSIGNMENT_REASSIGNED' && id) stopJobAlarm(id);
        if (!isUrgentJobType(notifType)) return;

        // If auth store happens to be hydrated in background, avoid ringing for wrong user/role
        const currentUser = useAuthStore.getState().user;
        if (currentUser) {
          const targetUserId = parsedData.userId || parsedData.user_id;
          if (targetUserId && targetUserId !== currentUser.id) return;
          if (currentUser.role !== 'worker') return;
        }

        const expiry = alarmExpiry(parsedData.expires_at, remoteMessage.sentTime || Date.now());
        displayPartnerJobAlert({
          bookingId: id,
          expiresAt: expiry,
          title: String(remoteMessage.notification?.title || parsedData.title || 'New Job Request!'),
          body: String(remoteMessage.notification?.body || parsedData.body || 'A nearby job is available.'),
          onAcceptOrView: () => handleNotificationAction(parsedData),
        }, !!remoteMessage.notification);
      } catch (err) {
        monitor.warn('[FCM] Background alarm handler failed safely', err);
      }
    });
    backgroundHandlerRegistered = true;
  } catch (err) {
    monitor.warn('[FCM] Failed to register background message handler', err);
  }
}

/**
 * Handles incoming push notifications for foreground, background, and quit states.
 */
export function registerNotificationHandlers(): () => void {
  if (Platform.OS === 'web') return () => { };

  const nativeMessaging = getNativeMessaging();
  if (!nativeMessaging) {
    monitor.warn('[FCM] Native messaging unavailable; skipping notification handlers.');
    return () => { };
  }

  let unsubscribeForeground: (() => void) | undefined;
  let unsubscribeBackgroundClick: (() => void) | undefined;

  try {
    // 1. Foreground listener
    unsubscribeForeground = onMessage(nativeMessaging, async (remoteMessage: RemoteMessage) => {
      if (__DEV__) console.log('[FCM] Foreground notification received:', remoteMessage);

      let parsedData: Record<string, any> = { ...(remoteMessage.data || {}) };
      if (typeof parsedData.payload === 'string') {
        try {
          const inner = JSON.parse(parsedData.payload);
          parsedData = { ...parsedData, ...inner };
        } catch { }
      }

      // Safety: Verify that notification matches current logged-in user and role
      const currentUser = useAuthStore.getState().user;
      if (currentUser) {
        const targetUserId = parsedData.userId || parsedData.user_id;
        if (targetUserId && targetUserId !== currentUser.id) {
          if (__DEV__) console.log('[FCM] Ignoring notification for different user:', targetUserId, 'vs current:', currentUser.id);
          return;
        }
        const targetRole = parsedData.role;
        if (targetRole && targetRole !== currentUser.role) {
          if (__DEV__) console.log('[FCM] Ignoring notification for different role:', targetRole, 'vs current:', currentUser.role);
          return;
        }
      }

      const rawTitle = remoteMessage.notification?.title || parsedData.title || 'Notification';
      const rawBody = remoteMessage.notification?.body || parsedData.body || '';
      const rawType = parsedData.type || parsedData.notification_type || '';

      const title = typeof rawTitle === 'string' ? rawTitle : String(rawTitle || 'Notification');
      const body = typeof rawBody === 'string' ? rawBody : String(rawBody || '');
      const notifType = typeof rawType === 'string' ? rawType : String(rawType || '');

      // Immediately invalidate queries so UI state stays 100% in sync
      try {
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
        if (notifType.includes('KYC') || title.toLowerCase().includes('kyc') || body.toLowerCase().includes('kyc')) {
          queryClient.invalidateQueries({ queryKey: ['Partners-dashboard'] });
          queryClient.invalidateQueries({ queryKey: ['Partners-kyc'] });
        }
        if (currentUser?.role === 'worker') {
          if (notifType.includes('KYC')) queryClient.invalidateQueries({ queryKey: ['Partners-profile'] });
          if (/PAYOUT|WALLET|SETTLEMENT|JOB_COMPLETED/.test(notifType)) {
            queryClient.invalidateQueries({ queryKey: ['Partners-earnings'] });
            queryClient.invalidateQueries({ queryKey: ['Partners-settlements'] });
          }
          if (notifType.includes('MANUAL_ASSIGNMENT')) {
            queryClient.invalidateQueries({ queryKey: ['Partners-manual-offers'] });
          }
        }
        const bookingId = parsedData.bookingId || parsedData.booking_id;
        if (bookingId) {
          if (currentUser?.role === 'worker') {
            queryClient.invalidateQueries({ queryKey: ['Partners-active-job'] });
            queryClient.invalidateQueries({ queryKey: ['Partners-available-jobs'] });
          } else {
            queryClient.invalidateQueries({ queryKey: ['customer-bookings'] });
            queryClient.invalidateQueries({ queryKey: ['customer-active-bookings'] });
            queryClient.invalidateQueries({ queryKey: ['active-bookings'] });
          }
        }
      } catch (e) {
        // Invalidation safe catch
      }

      if (notifType === 'MANUAL_ASSIGNMENT_REASSIGNED' && parsedData.booking_id) {
        stopJobAlarm(parsedData.booking_id);
      }
      const isUrgentPartnerJob =
        currentUser?.role === 'worker' && isUrgentJobType(notifType);

      if (isUrgentPartnerJob) {
        displayPartnerJobAlert({
          title,
          body,
          bookingId: parsedData.bookingId || parsedData.booking_id,
          expiresAt: alarmExpiry(parsedData.expires_at, remoteMessage.sentTime || Date.now()),
          onAcceptOrView: () => handleNotificationAction(parsedData),
        });
      } else {
        // Display standard floating mobile notification banner
        displayInAppNotification({
          title,
          body,
          type: notifType,
          data: parsedData,
          onPress: () => handleNotificationAction(parsedData),
        });
      }
    });

    // Opening an urgent notification should reveal the yellow alert, even
    // when the background handler already started its sound before mount.
    const openNotification = (message: RemoteMessage) => {
      const data = parseNotificationData(message.data);
      const id = data.bookingId || data.booking_id;
      const user = useAuthStore.getState().user;
      const target = data.userId || data.user_id;
      if (id && isUrgentJobType(String(data.type || data.notification_type || '')) &&
          (!data.role || data.role === 'worker') &&
          (!user || (user.role === 'worker' && (!target || target === user.id)))) {
        const expiresAt = alarmExpiry(data.expires_at, message.sentTime || Date.now());
        if (expiresAt > Date.now()) {
          displayPartnerJobAlert({
            bookingId: id,
            expiresAt,
            title: String(message.notification?.title || data.title || 'New Job Request!'),
            body: String(message.notification?.body || data.body || 'A nearby job is available.'),
            onAcceptOrView: () => handleNotificationAction(data),
          });
          if (getJobAlert()?.bookingId === id) return;
        }
      }
      dismissPartnerJobAlert();
      handleNotificationAction(data);
    };

    // 2. Background click listener
    unsubscribeBackgroundClick = onNotificationOpenedApp(nativeMessaging, (remoteMessage: RemoteMessage) => {
      if (__DEV__) console.log('[FCM] App opened from background state:', remoteMessage);
      openNotification(remoteMessage);
    });

    // 3. Quit state click listener
    getInitialNotification(nativeMessaging)
      .then((remoteMessage: RemoteMessage | null) => {
        if (remoteMessage) {
          if (__DEV__) console.log('[FCM] App opened from quit state:', remoteMessage);
          openNotification(remoteMessage);
        }
      })
      .catch((err: unknown) => {
        monitor.warn('[FCM] getInitialNotification failed safely', err);
      });
  } catch (err) {
    monitor.error('[FCM] Failed to register notification handlers', err);
  }

  return () => {
    try {
      unsubscribeForeground?.();
      unsubscribeBackgroundClick?.();
    } catch { }
  };
}

/**
 * Parses notification data payload and routes the user to the correct screen.
 */
function handleNotificationAction(data: any) {
  if (!data) return;

  let parsed: Record<string, any> = { ...data };
  if (typeof parsed.payload === 'string') {
    try {
      const inner = JSON.parse(parsed.payload);
      parsed = { ...parsed, ...inner };
    } catch { }
  }

  const currentUser = useAuthStore.getState().user;
  if (currentUser) {
    const targetUserId = parsed.userId || parsed.user_id;
    if (targetUserId && targetUserId !== currentUser.id) return;
    const targetRole = parsed.role;
    if (targetRole && targetRole !== currentUser.role) return;
  }

  const bookingId = parsed.bookingId || parsed.booking_id;
  const role = parsed.role || currentUser?.role;
  const notifType = (parsed.type || parsed.notification_type || '').toUpperCase();

  if (notifType.includes('KYC')) {
    router.push('/(worker)/kyc');
    return;
  }

  if (bookingId) {
    if (role === 'worker') {
      router.push(`/(worker)/jobs/${bookingId}`);
    } else {
      router.push(`/(customer)/bookings/${bookingId}`);
    }
  } else {
    // Fallback to inboxes
    if (role === 'worker') {
      router.push('/(worker)/notifications');
    } else {
      router.push('/(customer)/notifications');
    }
  }
}
