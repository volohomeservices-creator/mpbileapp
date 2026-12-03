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
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopRinging = () => {
    try {
      Vibration.cancel();
    } catch {}
    try {
      NativeModules.VoloAlarm?.stopAlarm?.();
    } catch {}
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  };

  useEffect(() => {
    const handler: JobAlertListener = (payload) => {
      stopRinging();
      setAlertData(payload);

      if (payload && Platform.OS !== 'web') {
        try {
          // Continuous ringing vibration + looping device alarm sound until dismissed/accepted
          Vibration.vibrate([0, 800, 400], true);
          NativeModules.VoloAlarm?.startAlarm?.();
        } catch {}

        // Safety auto-stop after 30 seconds so alarm/vibration never gets stuck
        timeoutRef.current = setTimeout(() => {
          stopRinging();
        }, 30000);
      }
    };

    listeners.add(handler);
    return () => {
      listeners.delete(handler);
      stopRinging();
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
    stopRinging();
    setAlertData(null);
  };

  const handleViewJob = () => {
    const cb = alertData.onAcceptOrView;
    stopRinging();
    setAlertData(null);
    cb?.();
  };

  return (
    <Modal visible={true} transparent animationType="fade" onRequestClose={handleDismiss}>
      <View className="flex-1 bg-black/75 justify-center items-center px-6">
        <View className="w-full max-w-sm bg-white rounded-3xl p-6 items-center shadow-2xl border-2 border-amber-400">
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
      </View>
    </Modal>
  );
}
