import { useResponsiveLayout } from '@/components/ui/responsive';
import { PopupFrame } from '@/components/ui/PopupFrame';
import React, { useState, useEffect } from 'react';
import { View, Text, FlatList, TouchableOpacity, Alert, Platform, Modal, TextInput, ActivityIndicator, BackHandler } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useAuth } from '@/hooks/useAuth';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { getPartnersEarnings, createWalletTopUpOrder, verifyWalletTopUp } from '@/api/wallet';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PartnersWalletSkeleton } from '@/components/ui/Skeleton';
import { formatCurrency } from '@/utils/formatCurrency';
import { formatDateTime } from '@/utils/formatDate';
import { useLanguage } from '@/hooks/useLanguage';
import { API_BASE_URL } from '@/config';
import { RazorpayModal, RazorpayPaymentData, RazorpaySuccessResponse } from '@/components/RazorpayModal';

function loadRazorpayScript(): Promise<void> {
  if (Platform.OS !== 'web') {
    return Promise.resolve();
  }
  if (typeof window !== 'undefined' && (window as any).Razorpay) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      resolve();
      return;
    }
    const existing = document.getElementById('razorpay-checkout-js') as HTMLScriptElement | null;
    if (existing) {
      if ((window as any).Razorpay) return resolve();
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Could not load Razorpay script.')));
      setTimeout(() => resolve(), 600);
      return;
    }
    const script = document.createElement('script');
    script.id = 'razorpay-checkout-js';
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not load Razorpay script.'));
    document.body.appendChild(script);
  });
}

export default function PartnersWalletScreen() {
  const { user } = useAuth();
  const layout = useResponsiveLayout();
  const router = useRouter();
  const { t } = useLanguage();
  const { data, isLoading, isFetching, refetch, isError } = useQuery({
    queryKey: ['Partners-earnings', user?.id],
    enabled: !!user?.id,
    staleTime: 5000,
    queryFn: getPartnersEarnings,
  });

  useRefreshOnFocus(refetch, 5000);

  const earnings = data?.earnings ?? { balance: 0, minimum_balance: 500 };
  const transactions = data?.transactions ?? [];

  // Top Up Modal State
  const [isTopUpVisible, setIsTopUpVisible] = useState(false);
  const [selectedAmount, setSelectedAmount] = useState<number>(500);
  const [customAmount, setCustomAmount] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [razorpayModalVisible, setRazorpayModalVisible] = useState(false);
  const [activeRazorpayData, setActiveRazorpayData] = useState<RazorpayPaymentData | null>(null);
  const [pendingTopupAmount, setPendingTopupAmount] = useState<string>('');

  const handleBack = () => {
    if (razorpayModalVisible) {
      setRazorpayModalVisible(false);
      return;
    }
    if (isTopUpVisible) {
      setIsTopUpVisible(false);
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(worker)/home');
    }
  };

  useEffect(() => {
    const onBackPress = () => {
      handleBack();
      return true;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => sub.remove();
  }, [razorpayModalVisible, isTopUpVisible]);

  const handleWalletSuccess = async (paymentResponse: RazorpaySuccessResponse) => {
    setRazorpayModalVisible(false);
    setIsProcessing(true);
    try {
      const verifyRes = await verifyWalletTopUp(paymentResponse);
      if (verifyRes.success) {
        await refetch();
        Alert.alert(
          'Top-up Successful',
          `₹${pendingTopupAmount || ''} added to your commission wallet successfully!`
        );
      } else {
        throw new Error(verifyRes.error || 'Payment verification failed.');
      }
    } catch (vErr: any) {
      Alert.alert('Verification Failed', vErr.message || 'Payment verification failed. Please contact support.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleWalletDismiss = () => {
    setRazorpayModalVisible(false);
    setIsProcessing(false);
  };

  const handleWalletError = (errMsg: string) => {
    setRazorpayModalVisible(false);
    setIsProcessing(false);
    Alert.alert('Payment Failed', errMsg || 'Payment was unsuccessful.');
  };

  const handleOpenTopUp = () => {
    setSelectedAmount(500);
    setCustomAmount('');
    setIsTopUpVisible(true);
  };

  const handleSelectPreset = (amt: number) => {
    setSelectedAmount(amt);
    setCustomAmount('');
  };

  const handleCustomAmountChange = (text: string) => {
    const cleaned = text.replace(/[^0-9]/g, '');
    setCustomAmount(cleaned);
    if (cleaned) {
      setSelectedAmount(parseInt(cleaned, 10));
    }
  };

  const handleProceedPayment = async () => {
    const finalAmount = customAmount ? parseInt(customAmount, 10) : selectedAmount;
    if (!finalAmount || isNaN(finalAmount) || finalAmount < 100) {
      if (Platform.OS === 'web') {
        alert('Minimum top-up amount is ₹100.');
      } else {
        Alert.alert('Invalid Amount', 'Minimum top-up amount is ₹100.');
      }
      return;
    }

    try {
      setIsProcessing(true);

      // 1. Create top-up order on backend
      const res = await createWalletTopUpOrder(finalAmount);
      if (!res.success || !res.checkout) {
        throw new Error(res.error || 'Failed to create payment order.');
      }

      const { checkout } = res;

      // 2. Web Razorpay Checkout modal
      if (Platform.OS === 'web') {
        await loadRazorpayScript();
        const RazorpayCheckout = (window as any).Razorpay;
        if (!RazorpayCheckout) {
          throw new Error('Razorpay SDK could not be loaded.');
        }

        const rzp = new RazorpayCheckout({
          key: checkout.keyId,
          amount: checkout.amount,
          currency: checkout.currency || 'INR',
          name: 'VOLO Partner Commission Wallet',
          description: `Add ₹${checkout.displayAmount} to Commission Wallet`,
          order_id: checkout.orderId,
          theme: {
            color: '#3C01A7',
          },
          handler: async (paymentResponse: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            try {
              // Verify payment on backend
              const verifyRes = await verifyWalletTopUp(paymentResponse);
              if (verifyRes.success) {
                setIsTopUpVisible(false);
                setIsProcessing(false);
                await refetch();
                alert(`₹${checkout.displayAmount} added to your commission wallet successfully!`);
              } else {
                throw new Error(verifyRes.error || 'Payment verification failed.');
              }
            } catch (vErr: any) {
              alert(vErr.message || 'Verification failed. Please contact support.');
              setIsProcessing(false);
            }
          },
          modal: {
            ondismiss: () => {
              setIsProcessing(false);
            },
          },
        });

        rzp.on('payment.failed', (failRes: any) => {
          setIsProcessing(false);
          alert(failRes?.error?.description || 'Payment was unsuccessful.');
        });

        rzp.open();
      } else {
        // Native (Android / iOS): Open In-App Razorpay Modal (stays inside app)
        setIsTopUpVisible(false);
        setIsProcessing(false);
        setPendingTopupAmount(String(checkout.displayAmount));
        setActiveRazorpayData({
          keyId: checkout.keyId,
          orderId: checkout.orderId,
          amount: checkout.amount,
          currency: checkout.currency || 'INR',
          name: 'VOLO Partner Commission Wallet',
          description: `Add ₹${checkout.displayAmount} to Commission Wallet`,
        });
        setRazorpayModalVisible(true);
      }
    } catch (err: any) {
      setIsProcessing(false);
      const msg = err.message || 'Payment initiation failed.';
      if (Platform.OS === 'web') {
        alert(msg);
      } else {
        Alert.alert('Payment Error', msg);
      }
    }
  };

  return (
    <SafeAreaView edges={['top','left','right']} className="flex-1 bg-background-secondary">
      {/* Header */}
      <View className="px-6 py-4 flex-row items-center border-b border-border-primary bg-white shadow-sm">
        <TouchableOpacity
          onPress={handleBack}
          activeOpacity={0.8}
          className="w-9 h-9 rounded-xl bg-background-secondary border border-border-primary justify-center items-center mr-3 active:bg-slate-100"
        >
          <Ionicons name="arrow-back" size={18} color="rgb(var(--text-secondary))" />
        </TouchableOpacity>
        <Text className="text-text-primary text-lg font-extrabold shrink">{t('wallet.PartnersWallet')}</Text>
      </View>

      {isLoading ? (
        <PartnersWalletSkeleton />
      ) : isError ? (
        <View className="flex-1 justify-center items-center px-6">
          <Ionicons name="alert-circle-outline" size={48} color="rgb(var(--danger))" />
          <Text className="text-text-primary font-bold mt-4">{t('wallet.failedLoadEarnings')}</Text>
          <Text className="text-text-secondary text-xs text-center mt-2 mb-6">
            {t('wallet.failedLoadEarningsMsg')}
          </Text>
          <TouchableOpacity
            onPress={() => refetch()}
            activeOpacity={0.85}
            className="px-6 py-3 rounded-xl bg-brand-orange active:opacity-80"
          >
            <Text className="text-white font-bold text-sm">Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View className="flex-1">
          {/* Wallet Balance Card */}
          <View className="px-6 pt-6 pb-4">
            <View className="rounded-[28px] overflow-hidden shadow-2xl relative border border-purple-800/40">
              <LinearGradient
                colors={['#18073E', '#2D0C7B', '#4C1D95']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{ padding: 22 }}
              >
                {/* Decorative Glow Rings */}
                <View
                  style={{
                    position: 'absolute',
                    right: -24,
                    top: -24,
                    width: 140,
                    height: 140,
                    borderRadius: 70,
                    backgroundColor: 'rgba(255, 255, 255, 0.08)',
                  }}
                />

                {/* Top Badge: Commission Wallet */}
                <View className="flex-row items-center justify-between mb-3">
                  <View className="flex-row items-center gap-1.5 bg-white/10 border border-white/15 px-3 py-1 rounded-full">
                    <Ionicons name="wallet-outline" size={13} color="#C4B5FD" />
                    <Text className="text-purple-200 text-[10px] font-black uppercase tracking-wider shrink">
                      {t('wallet.commissionBalance') || 'Commission Balance'}
                    </Text>
                  </View>
                  <View className="bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-0.5 rounded-full">
                    <Text className="text-emerald-300 text-[10px] font-black">Active</Text>
                  </View>
                </View>

                {/* Big Bold Balance Display */}
                <Text className="text-white text-4xl font-black mb-1 tracking-tight">
                  {formatCurrency(earnings.balance)}
                </Text>

                {/* Minimum Balance Pill */}
                <View className="flex-row items-center mb-5 bg-white/10 px-3 py-1.5 rounded-xl self-start border border-white/10">
                  <Ionicons name="shield-checkmark-outline" size={12} color="rgba(255,255,255,0.8)" style={{ marginRight: 5 }} />
                  <Text className="text-white/80 text-[11px] font-semibold shrink">
                    {t('wallet.minimumBalance')}:{' '}
                    <Text className="text-white font-black">{formatCurrency(earnings.minimum_balance)}</Text>
                  </Text>
                </View>

                {/* Action Buttons Row */}
                <View className="flex-row flex-wrap items-center gap-2.5">
                  <TouchableOpacity
                    onPress={handleOpenTopUp}
                    activeOpacity={0.88}
                    className="bg-[#FF6B00] min-h-[44px] py-2 px-5 rounded-xl flex-row items-center justify-center gap-2 shadow-lg active:bg-[#EA580C]"
                  >
                    <Ionicons name="add-circle" size={17} color="#FFFFFF" />
                    <Text className="text-white font-black text-xs shrink text-center">{t('wallet.addFunds')}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => router.push('/(worker)/settlements' as any)}
                    activeOpacity={0.88}
                    className="bg-white/15 border border-white/25 min-h-[44px] py-2 px-4 rounded-xl flex-row items-center justify-center gap-1.5 active:bg-white/20"
                  >
                    <Ionicons name="receipt-outline" size={15} color="#FFFFFF" />
                    <Text className="text-white font-bold text-xs shrink text-center">Settlements</Text>
                  </TouchableOpacity>
                </View>
              </LinearGradient>
            </View>

            {/* Quick Summary Metrics Bar (Total Earned / Jobs Completed) */}
            {data?.summary && (
              <View className={layout.compact ? 'gap-2 mt-3' : 'flex-row gap-2 mt-3'}>
                <View style={{ flex: layout.compact ? undefined : 1 }} className="bg-white p-3 rounded-2xl border border-border-primary shadow-xs" >
                  <Text className="text-text-muted text-[10px] font-bold uppercase">Total Net</Text>
                  <Text className="text-text-primary text-sm font-black mt-0.5">
                    {formatCurrency(data.summary.total)}
                  </Text>
                </View>
                <View style={{ flex: layout.compact ? undefined : 1 }} className="bg-white p-3 rounded-2xl border border-border-primary shadow-xs" >
                  <Text className="text-text-muted text-[10px] font-bold uppercase">Jobs Done</Text>
                  <Text className="text-text-primary text-sm font-black mt-0.5">
                    {data.summary.jobsCount ?? 0}
                  </Text>
                </View>
                <View style={{ flex: layout.compact ? undefined : 1 }} className="bg-white p-3 rounded-2xl border border-border-primary shadow-xs" >
                  <Text className="text-text-muted text-[10px] font-bold uppercase">Avg / Job</Text>
                  <Text className="text-text-primary text-sm font-black mt-0.5">
                    {formatCurrency(data.summary.average)}
                  </Text>
                </View>
              </View>
            )}
          </View>

          {/* Transactions list header */}
          <Text className="text-text-secondary text-[10px] font-bold uppercase tracking-wider px-6 py-3">{t('wallet.earningsHistory')}</Text>

          <FlatList
            data={transactions}
            keyExtractor={(item) => item.id}
            initialNumToRender={5}
            maxToRenderPerBatch={10}
            contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 28 }}
            showsVerticalScrollIndicator={false}
            onRefresh={refetch}
            refreshing={isFetching && !isLoading}
            renderItem={({ item }) => {
              const rawAmt = Number(item.amount || 0);
              const txnType = String(item.type || '').toUpperCase();
              const isDebit =
                rawAmt < 0 ||
                txnType.includes('DEDUCTION') ||
                txnType.includes('DEBIT') ||
                txnType.includes('WITHDRAWAL') ||
                txnType.includes('PENALTY');
              const absAmt = Math.abs(rawAmt);
              const hasBalances = item.balance_before != null && item.balance_after != null;

              return (
                <Card variant="default" className="p-4 mb-3 border-border-primary">
                  <View className="flex-row justify-between items-center">
                    <View className="flex-1 mr-4">
                      <Text className="text-text-primary text-sm font-extrabold">
                        {item.description || item.title || t('wallet.jobSettlement')}
                      </Text>
                      <Text className="text-text-muted text-[10px] mt-1 font-semibold">
                        {formatDateTime(item.created_at)}
                        {hasBalances
                          ? ` • ${formatCurrency(Number(item.balance_before))} → ${formatCurrency(Number(item.balance_after))}`
                          : ''}
                      </Text>
                    </View>
                    <Text
                      className={`text-sm font-extrabold ${isDebit ? 'text-danger' : 'text-success'}`}
                    >
                      {isDebit ? '-' : '+'}
                      {formatCurrency(absAmt)}
                    </Text>
                  </View>
                </Card>
              );
            }}
            ListEmptyComponent={
              <EmptyState
                icon="receipt-outline"
                title={t('wallet.noTransactions')}
                message={t('wallet.noTransactionsMsgPartners')}
              />
            }
          />
        </View>
      )}

      {/* Top Up Modal */}
      <Modal
        visible={isTopUpVisible}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!isProcessing) setIsTopUpVisible(false);
        }}
      >
        <PopupFrame sheet>
          <View className="bg-white rounded-t-[32px] p-6 shadow-2xl">
            {/* Header */}
            <View className="flex-row justify-between items-center mb-5 pb-4 border-b border-border-primary">
              <View className="flex-1 pr-2">
                <Text className="text-text-primary text-lg font-black tracking-tight">Top Up Commission Wallet</Text>
                <Text className="text-text-secondary text-xs mt-0.5">Maintain active status to receive customer bookings</Text>
              </View>
              <TouchableOpacity
                onPress={() => !isProcessing && setIsTopUpVisible(false)}
                className="w-8 h-8 rounded-full bg-slate-100 justify-center items-center"
              >
                <Ionicons name="close" size={18} color="#64748B" />
              </TouchableOpacity>
            </View>

            {/* Quick Presets */}
            <Text className="text-text-secondary text-xs font-bold uppercase tracking-wider mb-2.5">
              Select Amount
            </Text>
            <View className="flex-row flex-wrap justify-between gap-y-2 mb-4">
              {[500, 1000, 2000, 5000].map((amt) => {
                const isSelected = !customAmount && selectedAmount === amt;
                return (
                  <TouchableOpacity
                    key={amt}
                    onPress={() => handleSelectPreset(amt)}
                    activeOpacity={0.8}
                    style={{ width: layout.compact ? '48%' : '24%' }} className={`py-3 rounded-2xl items-center border transition-all ${isSelected
                        ? 'bg-[#3C01A7] border-[#3C01A7]'
                        : 'bg-background-secondary border-border-primary'
                      }`}
                  >
                    <Text
                      className={`font-black text-sm ${isSelected ? 'text-white' : 'text-text-primary'
                        }`}
                    >
                      ₹{amt}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Custom Amount Input */}
            <Text className="text-text-secondary text-xs font-bold uppercase tracking-wider mb-2">
              Or Enter Custom Amount
            </Text>
            <View className="flex-row items-center bg-background-secondary border border-border-primary rounded-2xl px-4 py-3 mb-5 focus:border-[#3C01A7]">
              <Text className="text-text-primary font-black text-lg mr-2 shrink">₹</Text>
              <TextInput
                keyboardType="numeric"
                value={customAmount}
                onChangeText={handleCustomAmountChange}
                placeholder="e.g. 1500 (Min ₹100)"
                placeholderTextColor="#94A3B8"
                className="flex-1 text-text-primary font-extrabold text-base p-0"
              />
            </View>

            {/* Payment Methods Info Box */}
            <View className="bg-emerald-500/10 border border-emerald-500/20 rounded-2xl p-3.5 mb-6 flex-row items-center gap-3">
              <View className="w-9 h-9 rounded-xl bg-emerald-500/20 justify-center items-center">
                <Ionicons name="shield-checkmark" size={18} color="#059669" />
              </View>
              <View className="flex-1">
                <Text className="text-emerald-900 font-extrabold text-xs">Secured by Razorpay</Text>
                <Text className="text-emerald-700 text-[11px] font-medium mt-0.5">
                  UPI (GPay, PhonePe, Paytm, BHIM) • NetBanking • Cards
                </Text>
              </View>
            </View>

            {/* Proceed Pay Button */}
            <TouchableOpacity
              onPress={handleProceedPayment}
              disabled={isProcessing}
              activeOpacity={0.88}
              className={`py-4 rounded-2xl items-center justify-center flex-row gap-2 shadow-lg mb-2 ${isProcessing ? 'bg-slate-400' : 'bg-[#3C01A7] active:bg-[#2A0074]'
                }`}
            >
              {isProcessing ? (
                <>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text className="text-white font-black text-sm">Processing Payment...</Text>
                </>
              ) : (
                <>
                  <Ionicons name="flash" size={16} color="#FFFFFF" />
                  <Text className="text-white font-black text-sm">
                    Proceed to Pay ₹{customAmount ? customAmount : selectedAmount}
                  </Text>
                </>
              )}
            </TouchableOpacity>

            <Text className="text-center text-text-muted text-[11px] font-medium mt-1 mb-2">
              Funds are credited directly to your commission wallet upon successful payment.
            </Text>
          </View>
        </PopupFrame>
      </Modal>

      {/* In-App Razorpay Checkout Modal (Pure In-App Experience) */}
      <RazorpayModal
        visible={razorpayModalVisible}
        checkout={activeRazorpayData}
        onSuccess={handleWalletSuccess}
        onDismiss={handleWalletDismiss}
        onError={handleWalletError}
      />
    </SafeAreaView>
  );
}
