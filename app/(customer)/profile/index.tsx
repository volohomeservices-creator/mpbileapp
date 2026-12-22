import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, ActivityIndicator, TextInput, Linking } from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getProfile, updateCustomerProfile, deactivateAccount } from '@/api/profile';
import { useAuth } from '@/hooks/useAuth';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
import { ProfileUpdateSchema } from '@volo/shared-types';
import { useLanguage } from '@/hooks/useLanguage';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

const LANGUAGES = [
  { code: 'en' as const, nativeLabel: 'English' },
  { code: 'te' as const, nativeLabel: 'తెలుగు' },
  { code: 'hi' as const, nativeLabel: 'हिंदी' },
];

export default function CustomerProfileScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, logout } = useAuth();
  
  const { t, language: currentLanguage, setLanguage } = useLanguage();
  const languages = LANGUAGES;

  // States
  const [isEditing, setIsEditing] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');

  // Fetch Profile Query
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['profile', user?.id],
    queryFn: getProfile,
    enabled: !!user?.id,
  });

  useRefreshOnFocus(refetch);

  const userProfile = data as any;

  // Initialize fields when editing starts
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const startEditing = useCallback(() => {
    setFullName(userProfile?.full_name || user?.full_name || '');
    setEmail(userProfile?.email || (user as any)?.email || '');
    setIsEditing(true);
  }, [userProfile, user]);

  useEffect(() => {
    if (edit !== '1' || isLoading) return;
    if (!isEditing) startEditing();
    router.setParams({ edit: '' });
  }, [edit, isLoading, isEditing, startEditing, router]);

  // Update Profile Mutation
  const updateMutation = useMutation({
    mutationFn: updateCustomerProfile,
    onSuccess: (res) => {
      if (res.success) {
        Alert.alert('Success', 'Profile updated successfully.');
        queryClient.invalidateQueries({ queryKey: ['profile', user?.id] });
        setIsEditing(false);
      }
    },
    onError: (err: any) => {
      Alert.alert('Update Failed', err?.response?.data?.error ?? 'Unable to update profile.');
    },
  });

  // Delete Account Mutation
  const deactivationMutation = useMutation({
    mutationFn: deactivateAccount,
    onSuccess: (data: any) => {
      Alert.alert(
        'Request Submitted',
        data?.message || 'Your account deactivation request has been submitted to the admin team for review. Your account remains active until approved.'
      );
    },
    onError: (err: any) => {
      Alert.alert('Request Failed', err?.response?.data?.error ?? 'Unable to submit deactivation request. Contact support@voloapp.in.');
    },
  });

  const handleDeactivate = () => {
    Alert.alert(
      'Delete Account',
      'Are you sure you want to delete your VOLO account?\n\n• Your deletion request will be queued and personal identifiers, addresses, and push tokens purged within 30 days.\n• You can also manage or submit a deletion request anytime at voloapp.in/account-deletion.',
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
          <ActivityIndicator size="large" color="rgb(var(--primary))" />
          <Text className="text-text-secondary text-xs mt-2 font-medium">{t('common.loading')}</Text>
        </View>
      ) : (
        <ScrollView className="flex-1 bg-[#F6F6F8]" keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, width: '100%', maxWidth: 620, alignSelf: 'center' }}>
          <View className="flex-row items-center justify-between mb-4 gap-3">
            <Text className="text-2xl font-bold text-slate-950 shrink">Profile</Text>
            <TouchableOpacity accessibilityRole="button" onPress={() => isEditing ? setIsEditing(false) : startEditing()}
              className="flex-row items-center gap-1.5 py-3 shrink">
              <Ionicons name={isEditing ? 'close' : 'pencil'} size={16} color="#5416AF" />
              <Text className="text-sm font-semibold text-[#5416AF] shrink">
                {isEditing ? t('common.cancel') : (isProfileIncomplete ? t('profile.completeProfile') : t('profile.editProfile'))}
              </Text>
            </TouchableOpacity>
          </View>
          <View className="bg-white border border-slate-200 rounded-2xl p-4 mb-5 gap-1">
            <Badge label={isProfileIncomplete ? t('profile.incompleteProfile') : t('profile.verifiedCustomer')}
              variant={isProfileIncomplete ? 'error' : 'success'} />
            <Text className="text-lg font-bold text-slate-950 mt-1">
              {userProfile?.full_name || user?.full_name || 'Volo Customer'}
            </Text>
            <Text className="text-sm text-slate-600">{userProfile?.phone || user?.phone || ''}</Text>
            {!!(userProfile?.email || (user as any)?.email) && (
              <Text className="text-sm text-slate-600">{userProfile?.email || (user as any)?.email}</Text>
            )}
          </View>

          {/* Details form when editing */}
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
                    variant="primary"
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

          <Text className="text-base font-bold text-slate-950 mb-2">Bookings & support</Text>
          <View className="bg-white rounded-2xl border border-slate-200 px-4 mb-5">
            {([
              [t('profile.myBookings'), 'receipt-outline', '/(customer)/bookings'],
              [t('profile.myInvoices'), 'document-text-outline', '/(customer)/profile/invoices'],
              ['Help & Guides', 'help-buoy-outline', '/(customer)/profile/help-guides'],
            ] as const).map(([label, icon, href], index) => (
              <TouchableOpacity key={href} accessibilityRole="button" onPress={() => router.push(href)}
                className="flex-row items-center gap-3 py-4"
                style={{ borderTopWidth: index ? 1 : 0, borderTopColor: '#F1F5F9' }}>
                <Ionicons name={icon} size={20} color="#5416AF" />
                <Text className="flex-1 text-slate-900 text-sm font-medium">{label}</Text>
                <Ionicons name="chevron-forward" size={16} color="#828897" />
              </TouchableOpacity>
            ))}
          </View>
          <Text className="text-base font-bold text-slate-950 mb-2">Account & preferences</Text>
          <View className="bg-white border border-slate-200 rounded-2xl px-4 mb-5">
            {/* Wallet */}
            <TouchableOpacity
              onPress={() => router.push('/(customer)/wallet')}
              activeOpacity={0.8}
              className="py-4 flex-row justify-between items-center border-b border-slate-100"
            >
              <View className="flex-row items-center flex-1 pr-2">
                <Ionicons name="wallet-outline" size={20} color="#444B5B" className="mr-3" />
                <Text className="text-text-primary text-sm font-semibold shrink">{t('profile.voloWallet')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#828897" />
            </TouchableOpacity>

            {/* Addresses */}
            <TouchableOpacity
              onPress={() => router.push('/(customer)/profile/addresses')}
              activeOpacity={0.8}
              className="py-4 flex-row justify-between items-center border-b border-slate-100"
            >
              <View className="flex-row items-center flex-1 pr-2">
                <Ionicons name="map-outline" size={20} color="#444B5B" className="mr-3" />
                <Text className="text-text-primary text-sm font-semibold shrink">{t('profile.manageAddresses')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#828897" />
            </TouchableOpacity>

            {/* Refer & Earn */}
            <TouchableOpacity
              onPress={() => router.push('/(customer)/profile/referrals')}
              activeOpacity={0.8}
              className="py-4 flex-row justify-between items-center border-b border-slate-100"
            >
              <View className="flex-row items-center flex-1 pr-2">
                <Ionicons name="gift-outline" size={20} color="#444B5B" className="mr-3" />
                <Text className="text-text-primary text-sm font-semibold shrink">Refer & Earn (₹500)</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#828897" />
            </TouchableOpacity>

            {/* Rewards & Volo Coins */}
            <TouchableOpacity
              onPress={() => router.push('/(customer)/profile/rewards')}
              activeOpacity={0.8}
              className="py-4 flex-row justify-between items-center border-b border-slate-100"
            >
              <View className="flex-row items-center flex-1 pr-2">
                <Ionicons name="gift-outline" size={20} color="#444B5B" className="mr-3" />
                <Text className="text-text-primary text-sm font-semibold shrink">Rewards & Volo Coins</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#828897" />
            </TouchableOpacity>

            {/* My Reviews */}
            <TouchableOpacity
              onPress={() => router.push('/(customer)/profile/reviews')}
              activeOpacity={0.8}
              className="py-4 flex-row justify-between items-center border-b border-slate-100"
            >
              <View className="flex-row items-center flex-1 pr-2">
                <Ionicons name="star-outline" size={20} color="#444B5B" className="mr-3" />
                <Text className="text-text-primary text-sm font-semibold shrink">My Reviews & Ratings</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#828897" />
            </TouchableOpacity>

            {/* Security PIN */}
            <TouchableOpacity
              onPress={() => router.push('/(customer)/profile/security-pin')}
              activeOpacity={0.8}
              className="py-4 flex-row justify-between items-center border-b border-slate-100"
            >
              <View className="flex-row items-center flex-1 pr-2">
                <Ionicons name="lock-closed-outline" size={20} color="#444B5B" className="mr-3" />
                <Text className="text-text-primary text-sm font-semibold shrink">Security PIN Settings</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#828897" />
            </TouchableOpacity>

            {/* Privacy Policy */}
            <TouchableOpacity
              onPress={() =>
                Linking.openURL('https://voloapp.in/privacy').catch(() => {
                  Alert.alert(t('profile.privacyPolicy'), 'View our Privacy Policy at https://voloapp.in/privacy');
                })
              }
              activeOpacity={0.8}
              className="py-4 flex-row justify-between items-center border-b border-slate-100"
            >
              <View className="flex-row items-center flex-1 pr-2">
                <Ionicons name="shield-checkmark-outline" size={20} color="#444B5B" className="mr-3" />
                <Text className="text-text-primary text-sm font-semibold shrink">{t('profile.privacyPolicy')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#828897" />
            </TouchableOpacity>

            {/* Language Picker */}
            <View className="py-4">
              <View className="flex-row items-center mb-3">
                <Ionicons name="language-outline" size={20} color="#444B5B" />
                <Text className="text-text-primary text-sm font-semibold ml-3 shrink">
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
                        borderColor: isActive ? 'rgb(var(--primary))' : 'rgb(var(--border-secondary))',
                        backgroundColor: isActive ? 'rgba(var(--primary) / 0.1)' : '#ffffff',
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: isActive ? '800' : '600',
                          color: isActive ? 'rgb(var(--primary))' : 'rgb(var(--text-secondary))',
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
            variant="primary"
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
              {deactivationMutation.isPending ? 'Submitting Request...' : 'Delete Account'}
            </Text>
          </TouchableOpacity>

          {/* Refer & earn banner */}
          <TouchableOpacity
            onPress={() => router.push('/(customer)/profile/referrals')}
            activeOpacity={0.9}
            className="mb-4"
          >
            <Card variant="brand" className="p-5 flex-row justify-between items-center relative overflow-hidden bg-primary/5">
              <View className="flex-1 pr-6">
                <Text className="text-text-primary text-sm font-extrabold">{t('profile.referEarnTitle')}</Text>
                <Text className="text-text-secondary text-[10px] font-bold mt-1 leading-snug">
                  {t('profile.referEarnSubtitle')}
                </Text>
              </View>
              <View className="w-10 h-10 bg-primary/10 rounded-xl items-center justify-center">
                <Ionicons name="gift-outline" size={20} color="rgb(var(--primary))" />
              </View>
            </Card>
          </TouchableOpacity>

        </ScrollView>
      )}
    </SafeAreaView>
  );
}
