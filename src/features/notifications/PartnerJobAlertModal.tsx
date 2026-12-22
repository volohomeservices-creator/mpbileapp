import { PopupFrame } from '@/components/ui/PopupFrame';
import { alarmExpiry, startJobAlarm, stopJobAlarm } from './jobAlarm';
import React, { useEffect, useRef, useState } from 'react';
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

export interface PartnerJobAlertPayload {
  title: string;
  body: string;
  bookingId?: string;
  expiresAt?: number;
  onAcceptOrView?: () => void;
}

type JobAlertListener = (payload: PartnerJobAlertPayload | null) => void;
const listeners = new Set<JobAlertListener>();

/** Trigger an incoming ringing job alert modal for Partners. */
export function displayPartnerJobAlert(payload: PartnerJobAlertPayload) {
  listeners.forEach((listener) => listener(payload));
}

/** Dismiss the active incoming job alert and stop ringing/vibration. */
export function dismissPartnerJobAlert() {
  listeners.forEach((listener) => listener(null));
}

export function PartnerJobAlertModal() {
  const [alertData, setAlertData] = useState<PartnerJobAlertPayload | null>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const handler: JobAlertListener = (payload) => {
      if (!payload) {
        stopJobAlarm();
        setAlertData(null);
        return;
      }
      if (!startJobAlarm(payload.bookingId, payload.expiresAt ?? alarmExpiry(), () => {
        try { Vibration.cancel(); } catch {}
        try { NativeModules.VoloAlarm?.stopAlarm?.(); } catch {}
        setAlertData(null);
      })) return;
      setAlertData(payload);
      if (Platform.OS !== 'web') {
        try { Vibration.vibrate([0, 800, 400], true); } catch {}
        try { NativeModules.VoloAlarm?.startAlarm?.(); } catch {}
      }
    };

    listeners.add(handler);
    return () => {
      listeners.delete(handler);
      stopJobAlarm();
    };
  }, []);

  useEffect(() => {
    if (!alertData) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.12, duration: 500, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 500, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [alertData, pulseAnim]);

  if (!alertData) return null;

  const handleDismiss = () => {
    stopJobAlarm();
    setAlertData(null);
  };

  const handleViewJob = () => {
    const cb = alertData.onAcceptOrView;
    stopJobAlarm();
    setAlertData(null);
    cb?.();
  };

  return (
    <Modal visible={true} transparent animationType="fade" onRequestClose={handleDismiss}>
      <PopupFrame>
        <View className="w-full bg-white rounded-3xl p-6 items-center shadow-2xl border-2 border-amber-400">
          <Animated.View
            style={{ transform: [{ scale: pulseAnim }] }}
            className="w-20 h-20 rounded-full bg-amber-100 border-4 border-amber-300 items-center justify-center mb-4"
          >
            <Ionicons name="notifications" size={38} color="#D97706" />
          </Animated.View>

          <View className="px-3 py-1 rounded-full bg-amber-50 border border-amber-200 mb-3">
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
