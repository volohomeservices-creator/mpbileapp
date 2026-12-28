// @ts-ignore
import '../global.css';
import { webAlert } from '@/utils/webAlert';
import React, { Component, useEffect, useState } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack, useRouter, useSegments } from 'expo-router';
import { focusManager } from '@tanstack/react-query';
import { AppState, View, Text, TouchableOpacity, Alert, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';

import { useAuthStore } from '@/features/auth/authStore';
import { authEventEmitter } from '@/api/client';
import { LanguageProvider } from '@/i18n/LanguageContext';
import { BrandIntroScreen } from '@/components/BrandIntroScreen';
import { storage } from '@/utils/storage';
import { queryClient } from '@/lib/queryClient';
import { monitor } from '@/lib/monitor';
import { InAppNotificationBanner } from '@/features/notifications/InAppNotificationBanner';
import { PartnerJobAlertModal } from '@/features/notifications/PartnerJobAlertModal';
import { AppUpdateModal } from '@/components/AppUpdateModal';
import { registerBackgroundNotificationHandler } from '@/features/notifications/notificationHandler';
// Ensure background location task is registered at module top-level for headless Android wakes
import '@/features/tracking/useWorkerTracking';

// Register FCM background/quit-state alarm handler at module top-level (required by RNFirebase)
registerBackgroundNotificationHandler();

// Prevent the native splash screen from hiding automatically
SplashScreen.preventAutoHideAsync().catch(() => {
  // Ignore error if already hidden
});

// Global Alert.alert polyfill/patch for React Native Web compatibility
if (Platform.OS === 'web') {
  Alert.alert = webAlert;

  if (typeof window !== 'undefined' && typeof Node !== 'undefined') {
    const originalRemoveChild = Node.prototype.removeChild;
    Node.prototype.removeChild = function <T extends Node>(child: T): T {
      if (child.parentNode !== this) {
        if (child.parentNode) {
          return child.parentNode.removeChild(child);
        }
        return child;
      }
      return originalRemoveChild.call(this, child) as T;
    };

    const originalInsertBefore = Node.prototype.insertBefore;
    Node.prototype.insertBefore = function <T extends Node>(node: T, child: Node | null): T {
      if (child && child.parentNode !== this) {
        return this.appendChild(node);
      }
      return originalInsertBefore.call(this, node, child) as T;
    };
  }
}

// Suppress verbose debug logs in production while preserving structured warn/error diagnostics
if (!__DEV__) {
  console.log = () => { };
  console.info = () => { };
}

const HAS_SEEN_LAUNCH_KEY = 'volo_has_seen_brand_launch';

interface RootErrorBoundaryState {
  hasError: boolean;
}

class RootErrorBoundary extends Component<
  { children: React.ReactNode },
  RootErrorBoundaryState
> {
  state: RootErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): RootErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    SplashScreen.hideAsync().catch(() => { });
    monitor.fatal('[RootErrorBoundary] Uncaught render exception', error, {
      componentStack: info?.componentStack?.slice(0, 500),
    });
  }

  handleRetry = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <View
          style={{
            flex: 1,
            backgroundColor: '#FAF8FF',
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 28,
          }}
        >
          <Text
            style={{
              fontSize: 20,
              fontWeight: '800',
              color: '#1E1535',
              marginBottom: 8,
              textAlign: 'center',
            }}
          >
            Something went wrong
          </Text>
          <Text
            style={{
              fontSize: 14,
              color: '#584F75',
              textAlign: 'center',
              marginBottom: 24,
              lineHeight: 20,
            }}
          >
            VOLO encountered an unexpected issue. Tap below to reload the screen.
          </Text>
          <TouchableOpacity
            onPress={this.handleRetry}
            activeOpacity={0.85}
            style={{
              backgroundColor: '#45016e',
              paddingHorizontal: 28,
              paddingVertical: 14,
              borderRadius: 14,
            }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 15 }}>
              Try Again
            </Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

export function ErrorBoundary({ error, retry }: { error: Error; retry: () => void }) {
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => { });
    monitor.fatal('[ExpoRouter ErrorBoundary] Route error caught', error);
  }, [error]);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: '#FAF8FF',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 28,
      }}
    >
      <Text style={{ fontSize: 20, fontWeight: '800', color: '#1E1535', marginBottom: 8 }}>
        Unable to load screen
      </Text>
      <Text
        style={{
          fontSize: 14,
          color: '#584F75',
          textAlign: 'center',
          marginBottom: 24,
          lineHeight: 20,
        }}
      >
        Please check your connection and try again.
      </Text>
      <TouchableOpacity
        onPress={retry}
        activeOpacity={0.85}
        style={{
          backgroundColor: '#45016e',
          paddingHorizontal: 28,
          paddingVertical: 14,
          borderRadius: 14,
        }}
      >
        <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 15 }}>Reload</Text>
      </TouchableOpacity>
    </View>
  );
}

function AppShell() {
  const router = useRouter();
  const segments = useSegments();
  const { isAuthenticated, isLoading, user, loadFromStorage, clearAuth } = useAuthStore();

  // Web already uses visibilitychange. Native apps need an explicit focus signal.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = AppState.addEventListener('change', state => {
      focusManager.setFocused(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  // Allow initialization and dashboard requests to run behind the intro.
  const [isIntroComplete, setIsIntroComplete] = useState(false);

  // Clean up legacy persistent skip flag if present
  useEffect(() => {
    storage.deleteItem(HAS_SEEN_LAUNCH_KEY).catch(() => { });
  }, []);

  // Hydrate auth from SecureStore/localStorage on first mount
  useEffect(() => {
    loadFromStorage().catch((err) => {
      monitor.error('[Startup] loadFromStorage failed', err);
    });
  }, []);

  // Listen for logout events from 401 interceptor
  useEffect(() => {
    const unsub = authEventEmitter.on('logout', async () => {
      await clearAuth();
      queryClient.clear();
    });
    return unsub;
  }, []);

  // Lazy-register push notifications only after auth hydration succeeds
  useEffect(() => {
    if (!isAuthenticated || isLoading || Platform.OS === 'web') return;

    let isMounted = true;
    let unsubRefresh: (() => void) | undefined;
    let unsubHandlers: (() => void) | undefined;

    (async () => {
      try {
        const [{ setupFcmNotifications, listenForFcmTokenRefresh }, { registerNotificationHandlers }] =
          await Promise.all([
            import('@/features/notifications/fcmSetup'),
            import('@/features/notifications/notificationHandler'),
          ]);

        if (!isMounted) return;

        setupFcmNotifications().catch((err) => {
          monitor.warn('[FCM] Setup error', err);
        });
        unsubRefresh = listenForFcmTokenRefresh();
        unsubHandlers = registerNotificationHandlers();
      } catch (err) {
        monitor.warn('[FCM] Deferred notification initialization failed', err);
      }
    })();

    return () => {
      isMounted = false;
      try {
        unsubRefresh?.();
        unsubHandlers?.();
      } catch { }
    };
  }, [isAuthenticated, isLoading]);

  // Route guard — hydrates immediately once auth state is checked.
  const segmentsJoined = segments.join('/');
  useEffect(() => {
    if (isLoading) return;

    const rootSegment = segments[0];
    const inAuth = rootSegment === '(auth)';
    const inCustomer = rootSegment === '(customer)';
    const inWorker = rootSegment === '(worker)';
    const isAtRoot = !rootSegment || (rootSegment as string) === 'index';

    try {
      if (!isAuthenticated) {
        if (!inAuth) {
          router.replace('/(auth)/login');
        }
      } else {
        if (inAuth || isAtRoot) {
          if (inAuth && segments[1] === 'otp-verify') {
            return;
          }
          if (user?.role === 'worker') {
            router.replace('/(worker)/home');
          } else {
            router.replace('/(customer)/home');
          }
        } else if (inCustomer && user?.role && user.role !== 'customer') {
          router.replace('/(worker)/home');
        } else if (inWorker && user?.role && user.role !== 'worker') {
          router.replace('/(customer)/home');
        }
      }
    } catch (navErr) {
      monitor.error('[Navigation] Route guard redirect failed', navErr);
    }
  }, [isAuthenticated, isLoading, segmentsJoined, user?.role]);

  return (
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#ffffff' } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(customer)" />
        <Stack.Screen name="(worker)" />
        <Stack.Screen name="+not-found" />
      </Stack>

      {!isIntroComplete && (
        <BrandIntroScreen
          isInitializing={isLoading}
          onExitComplete={() => {
            setIsIntroComplete(true);
            SplashScreen.hideAsync().catch(() => { });
          }}
        />
      )}
    </View>
  );
}

export default function RootLayout() {
  return (
    <RootErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <LanguageProvider>
            <QueryClientProvider client={queryClient}>
              <StatusBar style="dark" />
              <AppShell />
              <InAppNotificationBanner />
              <PartnerJobAlertModal />
              <AppUpdateModal />
            </QueryClientProvider>
          </LanguageProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </RootErrorBoundary>
  );
}
