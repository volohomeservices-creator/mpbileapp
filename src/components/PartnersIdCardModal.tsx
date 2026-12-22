import { getPublicMediaUrl } from '@/utils/media';
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  Platform,
  ToastAndroid,
  Alert,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';



interface PartnersIdCardModalProps {
  visible: boolean;
  onClose: () => void;
  Partners: {
    id: string;
    full_name?: string;
    phone?: string;
    worker_id_code?: string | null;
    service_categories?: string[];
    skills?: string[];
    rating?: number;
    photo_url?: string | null;
    selfie_url?: string | null;
    avatar_url?: string | null;
    kyc_status?: string;
  } | null;
}

export function PartnersIdCardModal({ visible, onClose, Partners }: PartnersIdCardModalProps) {
  const [activeSide, setActiveSide] = useState<'front' | 'back'>('front');
  const [copied, setCopied] = useState(false);

  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  useEffect(() => {
    if (!visible) {
      setActiveSide('front');
      setFailedPhoto(null);
    }
  }, [visible]);

  if (!visible || !Partners) return null;

  const PartnersCode = Partners.worker_id_code || `VT${Partners.id.slice(0, 6).toUpperCase()}`;
  const photoUri = getPublicMediaUrl(Partners.photo_url || Partners.avatar_url || null) || Partners.selfie_url;
  const fullName = Partners.full_name || 'Volo Partner';
  const phone = Partners.phone || '';

  const primaryProfession =
    Partners.service_categories && Partners.service_categories.length > 0
      ? Partners.service_categories[0]
      : Partners.skills && Partners.skills.length > 0
        ? Partners.skills[0]
        : 'Service Professional';

  const verificationUrl = `https://voloapp.in/verify/partners?id=${encodeURIComponent(Partners.worker_id_code || Partners.id)}`;
  const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(verificationUrl)}`;

  const handleCopyCode = async () => {
    try {
      await Clipboard.setStringAsync(PartnersCode);
      setCopied(true);
      if (Platform.OS === 'android') {
        ToastAndroid.show('Partner ID copied to clipboard', ToastAndroid.SHORT);
      } else {
        Alert.alert('Copied', 'Partner ID copied to clipboard.');
      }
      setTimeout(() => setCopied(false), 2500);
    } catch (_) { }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        style={{ backgroundColor: 'rgba(15, 10, 28, 0.92)' }}
        className="flex-1 justify-center items-center px-4 py-8"
      >
        {/* Top Header Actions */}
        <View className="w-full max-w-[340px] flex-row flex-wrap gap-y-2 justify-between items-center mb-3">
          {/* Side Toggle Tabs */}
          <View className="flex-row bg-[#1E1535] border border-purple-500/30 rounded-full p-1">
            <TouchableOpacity
              onPress={() => setActiveSide('front')}
              activeOpacity={0.8}
              className={`px-4 py-1.5 rounded-full ${activeSide === 'front' ? 'bg-[#3C01A7]' : 'bg-transparent'
                }`}
            >
              <Text
                className={`text-xs font-black uppercase tracking-wider ${activeSide === 'front' ? 'text-white' : 'text-slate-400'
                  }`}
              >
                Front Side
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setActiveSide('back')}
              activeOpacity={0.8}
              className={`px-4 py-1.5 rounded-full ${activeSide === 'back' ? 'bg-[#3C01A7]' : 'bg-transparent'
                }`}
            >
              <Text
                className={`text-xs font-black uppercase tracking-wider ${activeSide === 'back' ? 'text-white' : 'text-slate-400'
                  }`}
              >
                Back Side
              </Text>
            </TouchableOpacity>
          </View>

          {/* Close Button */}
          <TouchableOpacity
            onPress={onClose}
            activeOpacity={0.8}
            className="w-9 h-9 rounded-full bg-white/10 items-center justify-center border border-white/20 active:bg-white/20"
          >
            <Ionicons name="close" size={20} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        {/* Scrollable Container for small screens */}
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ alignItems: 'center', paddingBottom: 20 }}
          className="w-full"
        >
          {/* Badge Lanyard Clip Graphic */}
          <View className="items-center mb-[-16px] z-20">
            <LinearGradient
              colors={['#3C01A7', '#6739BB', '#2A1E5C']}
              style={{ width: 22, height: 40, borderTopLeftRadius: 6, borderTopRightRadius: 6 }}
            />
            <View className="w-7 h-7 rounded-full border-[3px] border-[#3C01A7] bg-[#1E1535] items-center justify-center -mt-1 shadow-md">
              <View className="w-2.5 h-4 rounded-full border-2 border-[#6739BB] -mt-1.5" />
            </View>
            <View className="w-2 h-4 bg-slate-300 shadow -mt-1 rounded-sm" />
          </View>

          {/* ============================================================= */}
          {/* FRONT SIDE */}
          {/* ============================================================= */}
          {activeSide === 'front' ? (
            <View
              className="w-full max-w-[340px] bg-[#1E1535] border border-purple-500/40 rounded-[28px] overflow-hidden p-4 z-10 shadow-2xl"
              style={{ minHeight: 480 }}
            >
              {/* Badge Slot Indicator */}
              <View className="w-12 h-2 bg-[#0F0A1C] rounded-full mx-auto -mt-2 mb-3 border border-white/10" />

              {/* Brand Header */}
              <View className="items-center select-none">
                <Image
                  source={require('../../assets/volo logo 1.png')}
                  style={{ width: 105, height: 32 }}
                  contentFit="contain"
                />
                <View className="mt-1 px-2.5 py-0.5 rounded-full bg-purple-900/50 border border-purple-500/30">
                  <Text className="text-[9px] font-black text-purple-300 tracking-widest uppercase">
                    OFFICIAL PARTNER BADGE
                  </Text>
                </View>
              </View>

              {/* Photo Avatar */}
              <View className="items-center mt-4">
                <View className="w-24 h-24 rounded-full border-[3px] border-[#6739BB] p-1 bg-[#0F0A1C] items-center justify-center shadow-xl">
                  {photoUri && failedPhoto !== photoUri ? (
                    <Image
                      key={`photo-${photoUri}`}
                      recyclingKey={photoUri}
                      source={{ uri: photoUri }}
                      onError={() => setFailedPhoto(photoUri)}
                      style={{ width: '100%', height: '100%', borderRadius: 999 }}
                      contentFit="cover"
                    />
                  ) : (
                    <View className="w-full h-full rounded-full bg-[#3C01A7]/30 items-center justify-center">
                      <Text className="text-3xl font-black text-white">
                        {fullName.charAt(0).toUpperCase()}
                      </Text>
                    </View>
                  )}
                </View>
              </View>

              {/* Partner Name & Trade Title */}
              <View className="items-center mt-3">
                <Text
                  className="text-lg font-black text-white uppercase tracking-tight text-center"
                >
                  Partner {fullName}
                </Text>
                <View className="mt-1.5 px-3 py-1 rounded-full bg-[#3C01A7]/40 border border-purple-400/40">
                  <Text className="text-[10px] font-black text-purple-200 uppercase tracking-widest">
                    {primaryProfession}
                  </Text>
                </View>
              </View>

              {/* Credentials Details Box */}
              <View className="bg-[#120B24]/90 border border-white/10 rounded-2xl p-4 mt-5 space-y-2.5">
                {/* Partner ID Row with Copy Button */}
                <View className="flex-row flex-wrap gap-y-2 justify-between items-center pb-2 border-b border-white/10">
                  <Text className="text-[10px] uppercase font-black text-slate-400 tracking-wider shrink">
                    Partner ID
                  </Text>
                  <TouchableOpacity
                    onPress={handleCopyCode}
                    activeOpacity={0.7}
                    className="flex-row items-center gap-1.5 bg-purple-950/70 border border-purple-500/40 px-2.5 py-1 rounded-lg"
                  >
                    <Text className="font-mono text-sm font-black text-white tracking-widest shrink">
                      {PartnersCode}
                    </Text>
                    <Ionicons
                      name={copied ? 'checkmark-circle' : 'copy-outline'}
                      size={13}
                      color={copied ? '#10B981' : '#C084FC'}
                    />
                  </TouchableOpacity>
                </View>

                {/* Contact Row */}
                <View className="flex-row flex-wrap gap-y-2 justify-between items-center pb-2 border-b border-white/10">
                  <Text className="text-[10px] uppercase font-black text-slate-400 tracking-wider shrink">
                    Contact
                  </Text>
                  <Text className="text-xs font-extrabold text-white shrink">
                    {phone || 'Registered Phone'}
                  </Text>
                </View>

                {/* Verification Status */}
                <View className="flex-row flex-wrap gap-y-2 justify-between items-center">
                  <Text className="text-[10px] uppercase font-black text-slate-400 tracking-wider shrink">
                    Status
                  </Text>
                  <View className="flex-row items-center gap-1.5">
                    <View className="w-2 h-2 rounded-full bg-emerald-400" />
                    <Text className="text-[10px] font-black text-emerald-400 uppercase tracking-wider shrink">
                      VERIFIED PARTNER
                    </Text>
                  </View>
                </View>
              </View>

              {/* Footer */}
              <View className="items-center mt-5 pt-3 border-t border-white/10">
                <Text className="text-[9px] font-bold text-slate-400 uppercase tracking-widest font-mono">
                  WWW.VOLOHOME.COM
                </Text>
              </View>
            </View>
          ) : (
            /* ============================================================= */
            /* BACK SIDE */
            /* ============================================================= */
            <View
              className="w-full max-w-[340px] bg-[#1E1535] border border-purple-500/40 rounded-[28px] overflow-hidden p-4 z-10 shadow-2xl"
              style={{ minHeight: 480 }}
            >
              {/* Badge Slot Indicator */}
              <View className="w-12 h-2 bg-[#0F0A1C] rounded-full mx-auto -mt-2 mb-3 border border-white/10" />

              {/* Back Header */}
              <View className="items-center">
                <Text className="text-xs font-black text-white uppercase tracking-widest">
                  IDENTITY VERIFICATION
                </Text>
                <Text className="text-[9px] text-slate-400 font-semibold mt-0.5">
                  Scan QR code with any camera to verify Partner
                </Text>
              </View>

              {/* QR Code Container */}
              <View className="items-center my-4">
                <View className="p-3 bg-white rounded-2xl border-2 border-purple-400/50 shadow-xl items-center justify-center">
                  <Image
                    key={`qr-${PartnersCode}`}
                    recyclingKey={qrCodeUrl}
                    source={{ uri: qrCodeUrl }}
                    style={{ width: 140, height: 140 }}
                    contentFit="contain"
                  />
                  <Text className="text-[9px] font-mono font-bold text-slate-900 mt-1">
                    {PartnersCode}
                  </Text>
                </View>
              </View>

              {/* Government ID & KYC Audit Badges */}
              <View className="space-y-1.5 bg-[#120B24]/90 border border-white/10 rounded-xl p-3">
                <View className="flex-row items-center gap-2">
                  <Ionicons name="checkmark-circle" size={14} color="#10B981" />
                  <Text className="text-xs font-bold text-slate-200 shrink">
                    Aadhaar Card Verified
                  </Text>
                </View>

                <View className="flex-row items-center gap-2">
                  <Ionicons name="checkmark-circle" size={14} color="#10B981" />
                  <Text className="text-xs font-bold text-slate-200 shrink">
                    PAN Verification Approved
                  </Text>
                </View>

                <View className="flex-row items-center gap-2">
                  <Ionicons name="checkmark-circle" size={14} color="#10B981" />
                  <Text className="text-xs font-bold text-slate-200 shrink">
                    Trade KYC & Background Audited
                  </Text>
                </View>
              </View>

              {/* Trade Skills */}
              {Partners.skills && Partners.skills.length > 0 && (
                <View className="mt-3">
                  <Text className="text-[9px] font-black text-slate-400 uppercase tracking-wider mb-1.5">
                    Verified Skills
                  </Text>
                  <View className="flex-row flex-wrap gap-1.5">
                    {Partners.skills.slice(0, 4).map((skill, idx) => (
                      <View
                        key={idx}
                        className="px-2 py-0.5 rounded-md bg-purple-900/40 border border-purple-500/30"
                      >
                        <Text className="text-[9px] font-bold text-purple-200">
                          {skill}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* Emergency Help Contact */}
              <View className="items-center mt-4 pt-3 border-t border-white/10">
                <Text className="text-[9px] font-black text-purple-300 tracking-wider uppercase">
                  PARTNER HELPLINE: 1800-VOLO-PARTNER
                </Text>
                <Text className="text-[8px] text-slate-400 font-medium mt-0.5">
                  Volo Home Services Authorized Professional
                </Text>
              </View>
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}
