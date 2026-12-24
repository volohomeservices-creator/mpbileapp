import { useEffect, useState, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { pushPartnersLocation } from '@/api/tracking';
import { MOBILE_CONFIG } from '@/lib/mobile-config';
import { monitor } from '@/lib/monitor';
import { offlineSyncManager, QueuePriority } from '@/lib/offline-sync';

const BACKGROUND_TASK_NAME = 'VOLO_BACKGROUND_LOCATION_TASK';

/**
 * Starts the Android foreground-service background location task so GPS keeps updating
 * even when the Partner minimizes the app or turns the screen off.
 */
export async function startBackgroundLocationTracking(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const fgPerm = await Location.getForegroundPermissionsAsync();
    if (fgPerm.status !== 'granted') return false;

    let bgPerm = await Location.getBackgroundPermissionsAsync();
    if (bgPerm.status !== 'granted') {
      bgPerm = await Location.requestBackgroundPermissionsAsync();
    }
    if (bgPerm.status !== 'granted') return false;

    const hasTask = await TaskManager.isTaskRegisteredAsync(BACKGROUND_TASK_NAME);
    if (!hasTask) {
      await Location.startLocationUpdatesAsync(BACKGROUND_TASK_NAME, {
        accuracy: Location.Accuracy.Balanced,
        timeInterval: MOBILE_CONFIG.GPS_IDLE_INTERVAL_MS,
        distanceInterval: 0,
        pausesUpdatesAutomatically: false,
        foregroundService: {
          notificationTitle: 'VOLO Duty Mode Active',
          notificationBody: 'Sharing live location so nearby jobs reach you immediately.',
          notificationColor: '#3C01A7',
        },
      });
      monitor.info('[Tracking] Started background location tracking task.');
    }
    return true;
  } catch (bgErr) {
    monitor.logGpsFailure('Background/foreground location service registration skipped', bgErr);
    return false;
  }
}

/**
 * Stops the background location task when the Partner goes Offline.
 */
export async function stopBackgroundLocationTracking(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const hasTask = await TaskManager.isTaskRegisteredAsync(BACKGROUND_TASK_NAME);
    if (hasTask) {
      await Location.stopLocationUpdatesAsync(BACKGROUND_TASK_NAME);
      monitor.info('[Tracking] Stopped background location tracking task.');
    }
  } catch (e) {
    monitor.logGpsFailure('Error stopping background updates', e);
  }
}

// Define Background task globally (outside the hook)
if (Platform.OS !== 'web') {
  try {
    if (!TaskManager.isTaskDefined(BACKGROUND_TASK_NAME)) {
      TaskManager.defineTask(BACKGROUND_TASK_NAME, async ({ data, error }: { data: any; error: any }) => {
        if (error) {
          monitor.logGpsFailure('Background task execution error', error);
          return;
        }
        if (data) {
          const { locations } = data as any;
          if (locations && locations.length > 0) {
            const loc = locations[locations.length - 1];

            try {
              await pushPartnersLocation({
                latitude: loc.coords.latitude,
                longitude: loc.coords.longitude,
                accuracy: loc.coords.accuracy ?? undefined,
                speed: loc.coords.speed ?? undefined,
                heading: (loc.coords.heading ?? -1) < 0 ? undefined : loc.coords.heading!,
                capturedAt: loc.timestamp,
                deviceType: Platform.OS === 'ios' ? 'IOS' : 'ANDROID',
              });
            } catch (err) {
              // Sync telemetry offline if network fails in background
              await offlineSyncManager.enqueue('/api/worker/location', 'POST', {
                latitude: loc.coords.latitude,
                longitude: loc.coords.longitude,
                accuracy: loc.coords.accuracy ?? undefined,
                speed: loc.coords.speed ?? undefined,
                heading: (loc.coords.heading ?? -1) < 0 ? undefined : loc.coords.heading!,
                capturedAt: loc.timestamp,
                deviceType: Platform.OS === 'ios' ? 'IOS' : 'ANDROID',
              }, QueuePriority.LOWEST);
            }
          }
        }
      });
    }
  } catch (err) {
    monitor.logGpsFailure('Failed to define background location task', err);
  }
}

function getHaversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371e3; // Earth radius in meters
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLon / 2) *
    Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Custom hook to track Partners location, manage background task registration,
 * and throttle updates dynamically to conserve battery.
 */
export function usePartnersTracking(
  active: boolean,
  destinationCoords?: { lat: number; lng: number } | null
) {
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Use mutable refs to prevent watchId/timer leaks
  const watchSubscriptionRef = useRef<Location.LocationSubscription | null>(null);
  const timerRef = useRef<any>(null);
  const lastUploadedCoords = useRef<{ lat: number; lng: number } | null>(null);
  const lastSent = useRef(0);
  const activeRef = useRef(active);

  // Sync ref to prevent stale values inside event loops
  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    const startTracking = async () => {
      try {
        // Request both foreground and background location permissions
        const foreground = await Location.requestForegroundPermissionsAsync();
        if (foreground.status !== 'granted') {
          setErrorMsg('Foreground location permission denied.');
          return;
        }

        // Foreground-only tracking unless background location is explicitly enabled in manifest.
        // Calling requestBackgroundPermissionsAsync without ACCESS_BACKGROUND_LOCATION in AndroidManifest.xml
        // is a no-op and can trigger Play Console static-analysis warnings.

        // Get initial coordinates
        const initLoc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });

        const currentCoords = { lat: initLoc.coords.latitude, lng: initLoc.coords.longitude };
        setCoords(currentCoords);

        // Immediately upload initial fix so Partner is instantly eligible for dispatch
        lastUploadedCoords.current = currentCoords;
        lastSent.current = Date.now();
        pushPartnersLocation({
          latitude: initLoc.coords.latitude,
          longitude: initLoc.coords.longitude,
          accuracy: initLoc.coords.accuracy ?? undefined,
          speed: initLoc.coords.speed ?? undefined,
          heading: (initLoc.coords.heading ?? -1) < 0 ? undefined : initLoc.coords.heading!,
          capturedAt: initLoc.timestamp,
          deviceType: Platform.OS === 'ios' ? 'IOS' : 'ANDROID',
        }).catch((err) => {
          monitor.logGpsFailure('Initial immediate GPS upload failed', err);
        });

        // Clear any stale watchers first
        if (watchSubscriptionRef.current) {
          watchSubscriptionRef.current.remove();
          watchSubscriptionRef.current = null;
        }

        // 1. Start continuous foreground watch for visual map updating
        watchSubscriptionRef.current = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.High,
            distanceInterval: 0,
          },
          (newLoc) => {
            setCoords({
              lat: newLoc.coords.latitude,
              lng: newLoc.coords.longitude,
            });
          }
        );

        // 2. Start background/foreground-service updates if native and permitted
        if (Platform.OS !== 'web') {
          try {
            let bgPerm = await Location.getBackgroundPermissionsAsync();
            if (bgPerm.status !== 'granted') {
              bgPerm = await Location.requestBackgroundPermissionsAsync();
            }
            const hasBackgroundPermissions = bgPerm.status === 'granted';
            if (hasBackgroundPermissions) {
              const hasTask = await TaskManager.isTaskRegisteredAsync(BACKGROUND_TASK_NAME);
              if (!hasTask) {
                await Location.startLocationUpdatesAsync(BACKGROUND_TASK_NAME, {
                  accuracy: Location.Accuracy.Balanced,
                  timeInterval: MOBILE_CONFIG.GPS_IDLE_INTERVAL_MS,
                  distanceInterval: 0,
                  pausesUpdatesAutomatically: false,
                  foregroundService: {
                    notificationTitle: 'VOLO Duty Mode Active',
                    notificationBody: 'Sharing live location so nearby jobs reach you immediately.',
                    notificationColor: '#3C01A7',
                  },
                });
                monitor.info('[Tracking] Registered background location tracking task.');
              }
            }
          } catch (bgErr) {
            // Non-fatal: foreground watchPositionAsync & adaptive uploadTick still operate
            monitor.logGpsFailure('Background/foreground location service registration skipped', bgErr);
          }
        }

        // 3. Start adaptive uploading loop
        let currentInterval = MOBILE_CONFIG.GPS_MOVING_INTERVAL_MS;

        const uploadTick = async () => {
          if (!activeRef.current) return;

          try {
            const loc = await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced,
            });

            const lat = loc.coords.latitude;
            const lng = loc.coords.longitude;
            const speed = loc.coords.speed || 0; // meters per second

            // Adaptive Interval Calculation
            let nextInterval = MOBILE_CONFIG.GPS_MOVING_INTERVAL_MS;

            if (destinationCoords) {
              const distanceToDest = getHaversineDistance(lat, lng, destinationCoords.lat, destinationCoords.lng);

              if (distanceToDest < MOBILE_CONFIG.GPS_NEAR_CUSTOMER_THRESHOLD_M) {
                // High frequency updates when approaching customer destination
                nextInterval = MOBILE_CONFIG.GPS_NEAR_CUSTOMER_INTERVAL_MS;
              } else if (speed < 0.5) {
                // Throttle updates when Partners is stationary
                nextInterval = MOBILE_CONFIG.GPS_IDLE_INTERVAL_MS;
              }
            } else if (speed < 0.5) {
              nextInterval = MOBILE_CONFIG.GPS_IDLE_INTERVAL_MS;
            }

            // Only upload if coordinate displaced or speed suggests movement
            const lastCoords = lastUploadedCoords.current;
            const displacement = lastCoords ? getHaversineDistance(lat, lng, lastCoords.lat, lastCoords.lng) : 999;

            if (Date.now() - lastSent.current >= MOBILE_CONFIG.GPS_IDLE_INTERVAL_MS || displacement > MOBILE_CONFIG.GPS_DISTANCE_MIN_THRESHOLD_M || speed > 0.5) {
              lastUploadedCoords.current = { lat, lng };
              lastSent.current = Date.now();

              await pushPartnersLocation({
                latitude: lat,
                longitude: lng,
                accuracy: loc.coords.accuracy ?? undefined,
                speed: loc.coords.speed ?? undefined,
                heading: (loc.coords.heading ?? -1) < 0 ? undefined : loc.coords.heading!,
                capturedAt: loc.timestamp,
                deviceType: Platform.OS === 'ios' ? 'IOS' : 'ANDROID',
              });
            }

            // Stagger next interval check dynamically
            if (nextInterval !== currentInterval) {
              currentInterval = nextInterval;
              clearInterval(timerRef.current);
              timerRef.current = setInterval(uploadTick, currentInterval);
            }

          } catch (err) {
            monitor.logGpsFailure('Adaptive location upload tick exception', err);
          }
        };

        // Initialize adaptive uploading timer
        if (timerRef.current) {
          clearInterval(timerRef.current);
        }
        timerRef.current = setInterval(uploadTick, currentInterval);

      } catch (err: any) {
        monitor.logGpsFailure('Failed to start tracking loop', err);
        setErrorMsg(err.message || 'Failed to initialize tracking.');
      }
    };

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && activeRef.current) {
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
          .then((loc) => {
            lastUploadedCoords.current = { lat: loc.coords.latitude, lng: loc.coords.longitude };
            lastSent.current = Date.now();
            setCoords({ lat: loc.coords.latitude, lng: loc.coords.longitude });
            return pushPartnersLocation({
              latitude: loc.coords.latitude,
              longitude: loc.coords.longitude,
              accuracy: loc.coords.accuracy ?? undefined,
              speed: loc.coords.speed ?? undefined,
              heading: (loc.coords.heading ?? -1) < 0 ? undefined : loc.coords.heading!,
              capturedAt: loc.timestamp,
              deviceType: Platform.OS === 'ios' ? 'IOS' : 'ANDROID',
            });
          })
          .catch((err) => {
            monitor.logGpsFailure('App foreground GPS refresh failed', err);
          });
      }
    });

    if (active) {
      startTracking();
    }

    // Comprehensive cleanup function
    return () => {
      appStateSub.remove();
      if (watchSubscriptionRef.current) {
        watchSubscriptionRef.current.remove();
        watchSubscriptionRef.current = null;
      }
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }

      // De-register background tasks when shifts terminate
      const stopBackground = async () => {
        if (Platform.OS !== 'web') {
          try {
            const hasTask = await TaskManager.isTaskRegisteredAsync(BACKGROUND_TASK_NAME);
            if (hasTask) {
              await Location.stopLocationUpdatesAsync(BACKGROUND_TASK_NAME);
              monitor.info('[Tracking] Unregistered background location task.');
            }
          } catch (e) {
            monitor.logGpsFailure('Error stopping background updates', e);
          }
        }
      };
      stopBackground();
    };
  }, [active, destinationCoords?.lat, destinationCoords?.lng]);

  return { coords, errorMsg };
}
