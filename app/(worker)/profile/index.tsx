import { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, ActivityIndicator, TextInput, Platform, Linking } from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getPartnersProfile, updatePartnersProfile, deactivatePartnersAccount } from '@/api/profile';
import { useAuth } from '@/hooks/useAuth';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
import { ProfileUpdateSchema } from '@volo/shared-types';
import { useLanguage } from '@/hooks/useLanguage';
import { Card } from '@/components/ui/Card';

import { Button } from '@/components/ui/Button';
import { PartnersIdCardModal } from '@/components/PartnersIdCardModal';

const LANGUAGES = [
  { code: 'en' as const, nativeLabel: 'English' },
  { code: 'te' as const, nativeLabel: 'తెలుగు' },
  { code: 'hi' as const, nativeLabel: 'हिंदी' },
];

export default function PartnersProfileScreen() {

  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, logout } = useAuth();

  // Platform-resilient showAlert helper
  const showAlert = (title: string, message: string) => {
    if (Platform.OS === 'web') {
      alert(`${title}\n\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const { t, language: currentLanguage, setLanguage } = useLanguage();
  const languages = LANGUAGES;

  // States
  const [isEditing, setIsEditing] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [idCardVisible, setIdCardVisible] = useState(false);

  // Fetch Profile Query
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['Partners-profile', user?.id],
    queryFn: getPartnersProfile,
    enabled: !!user?.id,
  });

  useRefreshOnFocus(refetch);

  const userProfile = data as any;
  const profileName = userProfile?.full_name || user?.full_name || 'Volo Partner';
  const PartnersInfo = data as any;

  const startEditing = () => {
    setFullName(userProfile?.full_name || user?.full_name || '');
    setEmail(userProfile?.email || (user as any)?.email || '');
    setIsEditing(true);
  };

  // Update Profile Mutation
  const updateMutation = useMutation({
    mutationFn: updatePartnersProfile,
    onSuccess: (res) => {
      if (res.success) {
        Alert.alert('Success', 'Profile updated successfully.');
        queryClient.invalidateQueries({ queryKey: ['Partners-profile', user?.id] });
        setIsEditing(false);
      }
    },
    onError: (err: any) => {
      Alert.alert('Update Failed', err?.response?.data?.error ?? 'Unable to update profile.');
    },
  });

  // Delete Account Mutation
  const deactivationMutation = useMutation({
    mutationFn: deactivatePartnersAccount,
    onSuccess: (data: any) => {
      showAlert('Request Submitted', data?.message || 'Your account deactivation request has been submitted to the admin team for review. Your account will remain active until approved.');
    },
    onError: (err: any) => {
      showAlert('Request Failed', err?.response?.data?.error ?? 'Unable to submit deactivation request. Contact support@voloapp.in.');
    },
  });

  const handleDeactivate = () => {
    Alert.alert(
      'Delete Partner Account',
      'Are you sure you want to delete your VOLO Partner account?\n\n• Your deletion request will be queued and personal data, KYC documents, and push tokens purged within 30 days (subject to statutory payout/tax retention).\n• You can also submit a request anytime at voloapp.in/account-deletion.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Open Web Portal',
          onPress: () => Linking.openURL('https://voloapp.in/account-deletion').catch(() => Alert.alert('Could not open portal', 'Visit https://voloapp.in/account-deletion in your browser.')),
        },
        { text: 'Delete Account', style: 'destructive', onPress: () => deactivationMutation.mutate() }
      ]
    );
  };

  const handleSave = () => {
    const payload = {
      full_name: fullName.trim(),
      email: email.trim() || undefined,
    };

    const validation = ProfileUpdateSchema.safeParse(payload);
    if (!validation.success) {
      const errorMsg = validation.error.issues[0]?.message || 'Validation error';
      Alert.alert('Validation Error', errorMsg);
      return;
    }

    updateMutation.mutate(validation.data);
  };

  const isProfileIncomplete = !userProfile?.email || !userProfile?.full_name;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} className="flex-1 bg-white">
      {isLoading ? (
        <View className="flex-1 justify-center items-center">
          <ActivityIndicator size="large" color="rgb(var(--brand-orange))" />
          <Text className="text-text-secondary text-xs mt-2 font-medium">{t('common.loading')}</Text>
        </View>
      ) : (
        <ScrollView className="flex-1 bg-[#F6F6F8]" keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, width: '100%', maxWidth: 620, alignSelf: 'center' }}>
          <View className="flex-row items-center justify-between mb-4 gap-3">
            <Text className="text-2xl font-bold text-slate-950 shrink">Profile</Text>
            <TouchableOpacity accessibilityRole="button"
              className="flex-row items-center gap-1.5 py-3 shrink"
              onPress={() => isEditing ? setIsEditing(false) : startEditing()}>
              <Ionicons name={isEditing ? 'close' : 'pencil'} size={16} color="#5416AF" />
              <Text className="text-sm font-semibold text-[#5416AF] shrink">
                {isEditing ? t('common.cancel') : (isProfileIncomplete ? t('profile.completeProfile') : t('profile.editProfile'))}
              </Text>
            </TouchableOpacity>
          </View>

          <View className="bg-white rounded-2xl border border-slate-200 overflow-hidden mb-4">
            <View className="p-4 flex-row items-center gap-3">
              <View className="w-14 h-14 rounded-full bg-[#F1EBFF] items-center justify-center">
                <Text className="text-xl text-[#5416AF] font-bold">{profileName.trim().charAt(0).toUpperCase()}</Text>
              </View>
              <View className="flex-1 gap-1">
                <Text className="text-lg font-bold text-slate-950">{profileName}</Text>
                <Text className="text-sm text-slate-600">{userProfile?.phone || user?.phone || ''}</Text>
                {!!(userProfile?.email || (user as any)?.email) && (
                  <Text className="text-xs text-slate-600" style={{ flexShrink: 1 }}>
                    {userProfile?.email || (user as any)?.email}
                  </Text>
                )}
                <Text className={PartnersInfo?.kyc_status === 'APPROVED' ? 'text-xs text-emerald-700 font-semibold' : 'text-xs text-amber-800 font-semibold'}>
                  {PartnersInfo?.kyc_status === 'APPROVED' ? t('profile.verifiedPartner') : t('profile.incompleteProfile')}
                </Text>
              </View>
            </View>
            <TouchableOpacity accessibilityRole="button" onPress={() => setIdCardVisible(true)}
              className="bg-[#F4F0FF] px-4 py-3 flex-row items-center gap-3">
              <Ionicons name="id-card-outline" size={23} color="#5416AF" />
              <View className="flex-1">
                <Text className="font-semibold text-sm text-[#381479]">Digital ID card</Text>
                {!!PartnersInfo?.worker_id_code && <Text className="text-xs text-[#644896] mt-0.5">{PartnersInfo.worker_id_code}</Text>}
              </View>
              <Ionicons name="qr-code-outline" size={19} color="#5416AF" />
              <Ionicons name="chevron-forward" size={16} color="#5416AF" />
            </TouchableOpacity>
          </View>

          {/* Details editing */}
          {isEditing && (
            <View className="mb-6">
              <Card variant="default" className="p-5">
                <Text className="text-text-primary text-xs font-black uppercase tracking-wider mb-4">{t('profile.editProfileInfo')}</Text>

                <View className="space-y-3 mb-4">
                  <View className="mb-3">
                    <Text className="text-[10px] font-bold text-text-secondary uppercase tracking-wide mb-1.5">{t('profile.fullName')}</Text>
                    <TextInput
                      value={fullName}
                      onChangeText={setFullName}
                      placeholder="Enter your name"
                      placeholderTextColor="rgb(var(--text-muted))"
                      className="w-full bg-background-secondary border border-border-secondary rounded-xl p-3 text-text-primary text-sm font-semibold focus:border-primary focus:bg-background-card"
                    />
                  </View>
                  <View className="mb-4">
                    <Text className="text-[10px] font-bold text-text-secondary uppercase tracking-wide mb-1.5">{t('profile.emailAddress')}</Text>
                    <TextInput
                      value={email}
                      onChangeText={setEmail}
                      placeholder="name@email.com"
                      placeholderTextColor="rgb(var(--text-muted))"
                      autoCapitalize="none"
                      keyboardType="email-address"
                      className="w-full bg-background-secondary border border-border-secondary rounded-xl p-3 text-text-primary text-sm font-semibold focus:border-primary focus:bg-background-card"
                    />
                  </View>
                </View>

                <View className="flex-row gap-3">
                  <Button
                    label={t('common.cancel')}
                    variant="outline"
                    size="sm"
                    onPress={() => setIsEditing(false)}
                    className="flex-1"
                  />
                  <Button
                    label={t('common.save')}
                    variant="brand"
                    size="sm"
                    disabled={updateMutation.isPending}
                    loading={updateMutation.isPending}
                    onPress={handleSave}
                    className="flex-1"
                  />
                </View>
              </Card>
            </View>
          )}

          <Text className="text-base font-bold text-slate-950 mt-1 mb-2">Work & earnings</Text>
          <View className="bg-white border border-slate-200 rounded-2xl px-4 mb-5">
            <TouchableOpacity onPress={() => router.push('/(worker)/profile/availability')}
              className="py-4 flex-row justify-between items-center border-b border-slate-100">
              <View className="flex-row items-center flex-1 pr-2">
                <Ionicons name="calendar-outline" size={20} color="#444B5B" className="mr-3" />
                <Text className="text-slate-900 text-sm font-medium shrink">{t('profile.myShifts')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#828897" />
            </TouchableOpacity>
            {/* Settlements & Payouts */}
            <TouchableOpacity
              onPress={() => router.push('/(worker)/settlements')}
              activeOpacity={0.8}
              className="py-4 flex-row justify-between items-center border-b border-slate-100"
            >
              <View className="flex-row items-center flex-1 pr-2">
                <Ionicons name="cash-outline" size={20} color="#444B5B" className="mr-3" />
                <Text className="text-slate-900 text-sm font-medium shrink">{t('profile.settlementsPayouts')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#828897" />
            </TouchableOpacity>

            {/* Wallet & Earnings */}
            <TouchableOpacity
              onPress={() => router.push('/(worker)/wallet')}
              activeOpacity={0.8}
              className="py-4 flex-row justify-between items-center border-b border-slate-100"
            >
              <View className="flex-row items-center flex-1 pr-2">
                <Ionicons name="wallet-outline" size={20} color="#444B5B" className="mr-3" />
                <Text className="text-slate-900 text-sm font-medium shrink">{t('profile.earningsWallet')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#828897" />
            </TouchableOpacity>

            {/* Refer a Partner */}
            <TouchableOpacity
              onPress={() => router.push('/(worker)/profile/referrals')}
              activeOpacity={0.8}
              className="py-4 flex-row justify-between items-center border-b border-slate-100"
            >
              <View className="flex-row items-center flex-1 pr-2">
                <Ionicons name="gift-outline" size={20} color="#444B5B" className="mr-3" />
                <Text className="text-slate-900 text-sm font-medium shrink">Refer a Partner (₹500)</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#828897" />
            </TouchableOpacity>

            {/* KYC status details */}
            <TouchableOpacity
              onPress={() => router.push('/(worker)/kyc' as any)}
              activeOpacity={0.8}
              className="py-4 flex-row justify-between items-center border-b border-slate-100"
            >
              <View className="flex-row items-center flex-1 pr-2">
                <Ionicons name="shield-checkmark-outline" size={20} color="#444B5B" className="mr-3" />
                <Text className="text-slate-900 text-sm font-medium shrink">{t('profile.kycVerificationStatus')}</Text>
              </View>
              <View className="flex-row items-center gap-1.5">
                <Text
                  className={`text-[11px] font-bold uppercase ${PartnersInfo?.kyc_status === 'APPROVED' ? 'text-emerald-600' : 'text-amber-600'
                    }`}
                >
                  {PartnersInfo?.kyc_status || 'PENDING'}
                </Text>
                <Ionicons name="chevron-forward" size={16} color="#828897" />
              </View>
            </TouchableOpacity>

          </View>
          <Text className="text-base font-bold text-slate-950 mb-2">Support & preferences</Text>
          <View className="bg-white border border-slate-200 rounded-2xl px-4 mb-5">
            <TouchableOpacity
              onPress={() => showAlert(t('profile.helpSupport'), 'Reach out to Volo partner helpdesk at partner@volo.app or call 1800-VOLO-PARTNER.')}
              className="py-4 flex-row justify-between items-center border-b border-slate-100">
              <View className="flex-row items-center flex-1 pr-2">
                <Ionicons name="headset-outline" size={20} color="#444B5B" className="mr-3" />
                <Text className="text-slate-900 text-sm font-medium shrink">{t('profile.helpSupport')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#828897" />
            </TouchableOpacity>
            {/* Help & Partner Guides */}
            <TouchableOpacity
              onPress={() => router.push('/(worker)/profile/help-guides' as any)}
              activeOpacity={0.8}
              className="py-4 flex-row justify-between items-center border-b border-slate-100"
            >
              <View className="flex-row items-center flex-1 pr-2">
                <Ionicons name="help-buoy-outline" size={20} color="#444B5B" className="mr-3" />
                <Text className="text-slate-900 text-sm font-medium shrink">Help & Partner Guides</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#828897" />
            </TouchableOpacity>

            {/* Privacy Policy */}
            <TouchableOpacity
              onPress={() =>
                Linking.openURL('https://voloapp.in/privacy').catch(() => {
                  showAlert(t('profile.privacyPolicy'), 'View our Privacy Policy at https://voloapp.in/privacy');
                })
              }
              activeOpacity={0.8}
              className="py-4 flex-row justify-between items-center border-b border-slate-100"
            >
              <View className="flex-row items-center flex-1 pr-2">
                <Ionicons name="document-lock-outline" size={20} color="#444B5B" className="mr-3" />
                <Text className="text-slate-900 text-sm font-medium shrink">{t('profile.privacyPolicy')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#828897" />
            </TouchableOpacity>

            {/* Language Picker */}
            <View className="py-4">
              <View className="flex-row items-center mb-3">
                <Ionicons name="language-outline" size={20} color="#444B5B" />
                <Text className="text-slate-900 text-sm font-medium ml-3 shrink">
                  {t('profile.language')}
                </Text>
              </View>
              <View className="flex-row gap-2">
                {languages.map((lang) => {
                  const isActive = currentLanguage === lang.code;
                  return (
                    <TouchableOpacity
                      key={lang.code}
                      onPress={() => setLanguage(lang.code as any)}
                      activeOpacity={0.9}
                      style={{
                        paddingHorizontal: 16,
                        paddingVertical: 8,
                        borderRadius: 20,
                        borderWidth: isActive ? 2 : 1,
                        borderColor: isActive ? 'rgb(var(--brand-orange))' : 'rgb(var(--border-secondary))',
                        backgroundColor: isActive ? 'rgba(var(--brand-orange) / 0.1)' : '#ffffff',
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: isActive ? '800' : '600',
                          color: isActive ? 'rgb(var(--brand-orange))' : 'rgb(var(--text-secondary))',
                        }}
                      >
                        {lang.nativeLabel}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>

          {/* Bottom Actions CTA */}
          <Button
            label={t('profile.logout')}
            variant="brand"
            size="lg"
            onPress={logout}
            className="w-full mb-3"
          />

          <TouchableOpacity
            onPress={handleDeactivate}
            disabled={deactivationMutation.isPending}
            activeOpacity={0.8}
            className="py-3 items-center justify-center active:opacity-60 mb-6"
          >
            <Text className="text-danger text-xs font-extrabold uppercase tracking-wider">
              {deactivationMutation.isPending ? 'Submitting Request...' : 'Delete Partner Account'}
            </Text>
          </TouchableOpacity>

        </ScrollView>
      )}

      {/* Partner Digital ID Card Modal */}
      <PartnersIdCardModal
        visible={idCardVisible}
        onClose={() => setIdCardVisible(false)}
        Partners={PartnersInfo ? { ...PartnersInfo, id: user?.id || '', avatar_url: PartnersInfo.avatar_url || (user as any)?.avatar_url } : null}
      />
    </SafeAreaView>
  );
}
