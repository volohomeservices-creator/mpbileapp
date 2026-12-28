import { useCallback, useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';

const CHECK_COOLDOWN_MS = 30 * 60 * 1000;

/**
 * Google Play Native In-App Updates (Android, zero SQL & zero backend needed).
 * Automatically detects new releases live on Google Play for BOTH Customer
 * and Partner users and shows the official Play Store update overlay.
 *
 * - Resumes interrupted immediate updates or installs downloaded flexible ones.
 * - Uses Flexible (soft) update by default, or Immediate when Play priority >= 4.
 * - Silently no-ops on web, iOS, __DEV__, Expo Go, offline, or side-loaded APKs.
 */
export function AppUpdateModal() {
  const lastCheckRef = useRef(0);
  const checkingRef = useRef(false);

  const checkPlayUpdate = useCallback(async (bypassCooldown = false) => {
    if (Platform.OS !== 'android' || __DEV__) return;
    if (checkingRef.current) return;

    const now = Date.now();
    if (!bypassCooldown && now - lastCheckRef.current < CHECK_COOLDOWN_MS) return;

    checkingRef.current = true;
    lastCheckRef.current = now;

    try {
      const InAppUpdates = await import('expo-in-app-updates');
      const result = await InAppUpdates.checkForUpdate();

      if (!result?.updateAvailable && !result?.updateInProgress) {
        return;
      }

      const wantsImmediate =
        result.serverUpdateType === 'IMMEDIATE' ||
        (typeof result.serverPriority === 'number' && result.serverPriority >= 4) ||
        Boolean(result.updateInProgress);

      const useImmediate = wantsImmediate && result.immediateAllowed !== false;
      const canFlexible = result.flexibleAllowed !== false;

      if (useImmediate) {
        await InAppUpdates.startUpdate(true);
      } else if (canFlexible) {
        await InAppUpdates.startUpdate(false);
      }
    } catch {
      // Silently ignore on side-loaded APKs, offline devices, or unsupported environments.
    } finally {
      checkingRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android' || __DEV__) return;

    void checkPlayUpdate(true);

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void checkPlayUpdate(false);
      }
    });

    return () => sub.remove();
  }, [checkPlayUpdate]);

  return null;
}
