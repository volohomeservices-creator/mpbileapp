import React from 'react';
import { Modal, View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export const BG_LOCATION_DISCLOSURE_KEY = 'volo_partner_bg_location_disclosure_accepted_v1';

interface LocationDisclosureModalProps {
  visible: boolean;
  onAccept: () => void;
  onDecline: () => void;
}

/**
 * Google Play–compliant Prominent Disclosure shown BEFORE requesting
 * foreground/background location permissions from Partners.
 */
export function LocationDisclosureModal({
  visible,
  onAccept,
  onDecline,
}: LocationDisclosureModalProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onDecline}
    >
      <View className="flex-1 bg-black/65 justify-center items-center px-5">
        <View className="w-full max-w-sm bg-white rounded-3xl overflow-hidden shadow-2xl border border-purple-100">
          {/* Header */}
          <View className="px-6 pt-6 pb-3 items-center">
            <View className="w-16 h-16 rounded-full bg-[#F0EBFB] border-2 border-[#D8CEF6] items-center justify-center mb-3">
              <Ionicons name="location" size={32} color="#3C01A7" />
            </View>
            <Text className="text-[#1E1535] text-lg font-black text-center">
              Background Location Disclosure
            </Text>
          </View>

          <ScrollView className="max-h-72 px-6" showsVerticalScrollIndicator={false}>
            <Text className="text-slate-700 text-[13px] leading-5 font-medium text-center mb-3">
              <Text className="font-extrabold text-[#1E1535]">VOLO Home Services</Text> collects{' '}
              <Text className="font-extrabold text-[#1E1535]">location data</Text> to enable{' '}
              <Text className="font-extrabold text-[#1E1535]">
                nearby instant job dispatch, live customer arrival tracking, and accurate navigation
              </Text>{' '}
              while you are in Online duty mode,{' '}
              <Text className="font-extrabold text-[#3C01A7]">
                even when the app is closed or not in use
              </Text>
              .
            </Text>

            <View className="bg-[#F8F7FC] border border-[#E6E0F5] rounded-2xl p-3.5 gap-2 mb-3">
              <View className="flex-row items-start gap-2">
                <Ionicons name="notifications-outline" size={15} color="#3C01A7" style={{ marginTop: 2 }} />
                <Text className="flex-1 text-slate-600 text-[11px] leading-4">
                  A persistent <Text className="font-bold text-[#1E1535]">“VOLO Duty Mode Active”</Text>{' '}
                  notification stays visible while background tracking is running.
                </Text>
              </View>
              <View className="flex-row items-start gap-2">
                <Ionicons name="power-outline" size={15} color="#059669" style={{ marginTop: 2 }} />
                <Text className="flex-1 text-slate-600 text-[11px] leading-4">
                  Background tracking stops immediately whenever you switch to{' '}
                  <Text className="font-bold text-[#1E1535]">Offline</Text>.
                </Text>
              </View>
              <View className="flex-row items-start gap-2">
                <Ionicons name="shield-checkmark-outline" size={15} color="#3C01A7" style={{ marginTop: 2 }} />
                <Text className="flex-1 text-slate-600 text-[11px] leading-4">
                  Your location data is never sold or used for advertising.
                </Text>
              </View>
            </View>

            <Text className="text-slate-500 text-[11px] text-center leading-4 mb-2">
              On the next screen, please select{' '}
              <Text className="font-bold text-slate-700">“While using the app”</Text> and then{' '}
              <Text className="font-bold text-slate-700">“Allow all the time”</Text> to receive
              nearby jobs when minimized.
            </Text>
          </ScrollView>

          {/* Actions */}
          <View className="px-6 pt-3 pb-6 gap-2.5">
            <TouchableOpacity
              onPress={onAccept}
              activeOpacity={0.88}
              className="w-full py-3.5 rounded-2xl bg-[#3C01A7] items-center justify-center"
            >
              <Text className="text-white text-sm font-extrabold">Agree &amp; Continue</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={onDecline}
              activeOpacity={0.8}
              className="w-full py-3 rounded-2xl bg-slate-100 items-center justify-center"
            >
              <Text className="text-slate-700 text-xs font-bold">Not Now</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}
