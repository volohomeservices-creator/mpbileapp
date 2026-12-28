import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Modal, Platform, Text, TouchableOpacity, View } from 'react-native';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { apiGet } from '@/api/client';
import { storage } from '@/utils/storage';

const DISMISSED_VERSION_KEY = 'volo_dismissed_update_version_code_v1';
const CHECK_COOLDOWN_MS = 5 * 60 * 1000;
const PLAY_STORE_MARKET_URL = 'market://details?id=com.volohome.app';
const PLAY_STORE_WEB_URL = 'https://play.google.com/store/apps/details?id=com.volohome.app';

interface AppVersionResponse {
  platform: 'android' | 'ios';
  latestVersionCode: number;
  minVersionCode: number;
  title?: string;
  message?: string;
  storeUrl?: string;
}

function getInstalledVersionCode(): number {
  const fromExpoConfig =
    Platform.OS === 'android'
      ? Constants.expoConfig?.android?.versionCode
      : Number(Constants.expoConfig?.ios?.buildNumber);
  const fromManifest = (Constants as any)?.manifest2?.extra?.expoClient?.android?.versionCode;
  const candidate = Number(fromExpoConfig || fromManifest || 0);
  return Number.isFinite(candidate) && candidate > 0 ? Math.floor(candidate) : 0;
}

/**
 * Checks backend app-version config on launch & foreground resume for BOTH
 * Customer and Partner users. Silently no-ops if already updated or offline.
 */
export function AppUpdateModal() {
  const [visible, setVisible] = useState(false);
  const [isForceUpdate, setIsForceUpdate] = useState(false);
  const [info, setInfo] = useState<AppVersionResponse | null>(null);
  const lastCheckRef = useRef(0);
  const checkingRef = useRef(false);

  const checkForUpdate = useCallback(async (bypassCooldown = false) => {
    if (Platform.OS === 'web') return;
    if (checkingRef.current) return;

    const now = Date.now();
    if (!bypassCooldown && now - lastCheckRef.current < CHECK_COOLDOWN_MS) return;

    const installed = getInstalledVersionCode();
    if (installed <= 0) return;

    checkingRef.current = true;
    lastCheckRef.current = now;

    try {
      const platform = Platform.OS === 'ios' ? 'ios' : 'android';
      const data = await apiGet<AppVersionResponse>(`/api/public/app-version?platform=${platform}`);
      if (!data) return;

      const latest = Math.max(0, Number(data.latestVersionCode) || 0);
      const min = Math.max(0, Number(data.minVersionCode) || 0);

      if (min > 0 && installed < min) {
        setInfo(data);
        setIsForceUpdate(true);
        setVisible(true);
        return;
      }

      if (latest > 0 && installed < latest) {
        const dismissedRaw = await storage.getItem(DISMISSED_VERSION_KEY);
        const dismissedCode = Number(dismissedRaw || 0);
        if (dismissedCode >= latest) {
          setVisible(false);
          return;
        }
        setInfo(data);
        setIsForceUpdate(false);
        setVisible(true);
        return;
      }

      setVisible(false);
    } catch {
      // Never block or disturb users when offline or backend check fails.
    } finally {
      checkingRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    void checkForUpdate(true);

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void checkForUpdate(false);
      }
    });
    return () => sub.remove();
  }, [checkForUpdate]);

  const handleUpdateNow = async () => {
    const webUrl = info?.storeUrl || PLAY_STORE_WEB_URL;
    if (Platform.OS === 'android') {
      try {
        const canOpenMarket = await Linking.canOpenURL(PLAY_STORE_MARKET_URL);
        if (canOpenMarket) {
          await Linking.openURL(PLAY_STORE_MARKET_URL);
          return;
        }
      } catch {
        // Fallback to Play Store HTTPS link below.
      }
    }
    try {
      await Linking.openURL(webUrl);
    } catch {
      // Ignore if device has no handler for store URL.
    }
  };

  const handleDismiss = async () => {
    if (isForceUpdate) return;
    setVisible(false);
    if (info?.latestVersionCode) {
      try {
        await storage.setItem(DISMISSED_VERSION_KEY, String(info.latestVersionCode));
      } catch {
        // Ignore storage error.
      }
    }
  };

  if (!visible || !info) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!isForceUpdate) void handleDismiss();
      }}
    >
      <View className="flex-1 bg-black/65 justify-center items-center px-6">
        <View className="w-full max-w-sm bg-white rounded-3xl overflow-hidden border border-purple-100 shadow-2xl">
          <View className="px-6 pt-7 pb-4 items-center">
            <View
              className={`w-16 h-16 rounded-full items-center justify-center mb-3.5 border-2 ${
                isForceUpdate
                  ? 'bg-amber-50 border-amber-200'
                  : 'bg-[#F0EBFB] border-[#D8CEF6]'
              }`}
            >
              <Ionicons
                name={isForceUpdate ? 'warning-outline' : 'arrow-up-circle-outline'}
                size={34}
                color={isForceUpdate ? '#D97706' : '#3C01A7'}
              />
            </View>

            <Text className="text-[#1E1535] text-lg font-black text-center mb-1.5">
              {isForceUpdate ? 'Update Required' : info.title || 'Update Available'}
            </Text>

            <Text className="text-slate-600 text-[13px] leading-5 text-center">
              {info.message ||
                'A new version of VOLO is available with important fixes and improvements. Please update to continue.'}
            </Text>
          </View>

          <View className="px-6 pb-6 pt-2 gap-2.5">
            <TouchableOpacity
              onPress={() => void handleUpdateNow()}
              activeOpacity={0.88}
              className="w-full py-3.5 rounded-2xl bg-[#3C01A7] items-center justify-center"
            >
              <Text className="text-white text-sm font-extrabold">Update Now</Text>
            </TouchableOpacity>

            {!isForceUpdate ? (
              <TouchableOpacity
                onPress={() => void handleDismiss()}
                activeOpacity={0.8}
                className="w-full py-3 rounded-2xl bg-slate-100 items-center justify-center"
              >
                <Text className="text-slate-700 text-xs font-bold">Later</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}
