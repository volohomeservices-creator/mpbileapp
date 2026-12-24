import { PopupFrame } from '@/components/ui/PopupFrame';
import { stopJobAlarm } from './jobAlarm';
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  Vibration,
  Animated,
  Platform,
  NativeModules,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { getJobAlert, subscribeJobAlert, showJobAlert, type PartnerJobAlertPayload } from './jobAlertStore';
export type { PartnerJobAlertPayload } from './jobAlertStore';

export function displayPartnerJobAlert(payload: PartnerJobAlertPayload, channelPlaying = false) {
  showJobAlert(payload, end => {
    if (Platform.OS === 'web') return;
    const alarm = NativeModules.VoloAlarm;
    if (alarm?.startJobBell) {
      alarm.startJobBell(end, channelPlaying);
    } else {
      Vibration.vibrate(Platform.OS === 'ios' ? [0, 150, 150, 400] : [0, 180, 85, 180, 85, 180, 250], true);
      alarm?.startAlarm?.();
    }
  }, () => {
    try { Vibration.cancel(); } catch {}
    try { NativeModules.VoloAlarm?.stopAlarm?.(); } catch {}
  });
}

export function dismissPartnerJobAlert() {
  stopJobAlarm();
}

export function PartnerJobAlertModal() {
  const alertData = useSyncExternalStore(subscribeJobAlert, getJobAlert, () => null);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!alertData) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.12, duration: 240, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 240, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [alertData, pulseAnim]);

  if (!alertData) return null;

  const handleDismiss = () => {
    stopJobAlarm();
  };

  const handleViewJob = () => {
    const cb = alertData.onAcceptOrView;
    stopJobAlarm();
    cb?.();
  };

  return (
    <Modal visible={true} transparent animationType="fade" onRequestClose={handleDismiss}>
      <PopupFrame>
        <View className="w-full bg-amber-50 rounded-3xl p-6 items-center shadow-2xl border-4 border-amber-400">
          <Animated.View
            style={{ transform: [{ scale: pulseAnim }] }}
            className="w-20 h-20 rounded-full bg-amber-400 border-4 border-amber-200 items-center justify-center mb-4"
          >
            <Ionicons name="notifications" size={44} color="#422006" />
          </Animated.View>

          <View className="px-3 py-1 rounded-full bg-amber-300 border border-amber-400 mb-3">
            <Text className="text-[11px] font-black uppercase tracking-widest text-amber-800">
              Incoming Job Request
            </Text>
          </View>

          <Text className="text-xl font-extrabold text-slate-900 text-center mb-2">
            {alertData.title}
          </Text>
          <Text className="text-sm text-slate-600 text-center leading-relaxed mb-6">
            {alertData.body}
          </Text>

          <View className="w-full gap-3">
            <TouchableOpacity
              onPress={handleViewJob}
              activeOpacity={0.85}
              className="w-full py-3.5 rounded-2xl bg-emerald-600 items-center justify-center shadow-md"
            >
              <Text className="text-white font-extrabold text-sm uppercase tracking-wider">
                View &amp; Accept Job
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleDismiss}
              activeOpacity={0.8}
              className="w-full py-3 rounded-2xl bg-slate-100 items-center justify-center"
            >
              <Text className="text-slate-700 font-bold text-xs uppercase tracking-wider">
                Dismiss Ring
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </PopupFrame>
    </Modal>
  );
}
