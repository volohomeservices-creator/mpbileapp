import { orderStatus } from '@/utils/schedule';
import { useResponsiveLayout } from '@/components/ui/responsive';
import { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, ActivityIndicator, Linking, Platform, BackHandler } from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getBookingById, cancelBooking } from '@/api/bookings';
import { MapPlaceholder } from '@/components/MapPlaceholder';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { usePolling } from '@/hooks/usePolling';
import { BookingStatus } from '@volo/shared-types';
import { useLanguage } from '@/hooks/useLanguage';

// Platform-resilient showAlert helper
const showAlert = (title: string, message: string, callback?: () => void) => {
  if (Platform.OS === 'web') {
    alert(`${title}\n\n${message}`);
    if (callback) callback();
  } else {
    if (callback) {
      Alert.alert(title, message, [{ text: 'OK', onPress: callback }]);
    } else {
      Alert.alert(title, message);
    }
  }
};

export default function BookingDetailScreen() {
  const layout = useResponsiveLayout();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLanguage();
  const [copiedOtp, setCopiedOtp] = useState(false);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(customer)/home');
    }
  };

  useEffect(() => {
    const onBackPress = () => {
      handleBack();
      return true;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => sub.remove();
  }, []);

  // Booking Query
  const { data, isLoading, refetch, isError } = useQuery({
    queryKey: ['booking-detail', id],
    queryFn: () => getBookingById(id),
  });

  const booking = data?.booking;
  const paymentBlocked = booking?.status?.startsWith('PAYMENT_');

  // 2-Minute cancellation countdown timer for customer
  const [secondsRemaining, setSecondsRemaining] = useState<number | null>(null);

  useEffect(() => {
    if (!booking || booking.scheduled_at || booking.status !== BookingStatus.PENDING_ASSIGNMENT || booking.worker_id) {
      setSecondsRemaining(null);
      return;
    }

    const calculateRemaining = () => {
      const createdTime = new Date(booking.created_at).getTime();
      const elapsed = Date.now() - createdTime;
      const totalBuffer = 2 * 60 * 1000; // 2 minutes (120 seconds)
      const remainingMs = totalBuffer - elapsed;
      return Math.max(0, Math.floor(remainingMs / 1000));
    };

    setSecondsRemaining(calculateRemaining());

    const timer = setInterval(() => {
      const rem = calculateRemaining();
      setSecondsRemaining(rem);
      if (rem <= 0) {
        clearInterval(timer);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [booking?.scheduled_at, booking?.created_at, booking?.status, booking?.worker_id]);

  const formatCountdown = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // Poll booking status and Partners location dynamically
  const getPollingInterval = () => {
    if (!booking) return null;
    if (String(booking.status) === 'PAYMENT_PENDING') return 12000;
    switch (booking.status) {
      case BookingStatus.ON_THE_WAY:
        return 8000; // Poll every 8s when Partners is en route
      case BookingStatus.PENDING_ASSIGNMENT:
      case BookingStatus.Partners_ASSIGNED:
      case BookingStatus.Partners_ACCEPTED:
      case BookingStatus.ARRIVED:
      case BookingStatus.IN_PROGRESS:
        return 12000; // Poll every 12s for active tracking
      default:
        return null;  // Completed or cancelled
    }
  };

  const pollInterval = getPollingInterval();
  const isPolled = pollInterval !== null;

  usePolling(
    async () => {
      await refetch();
    },
    pollInterval,
    isPolled
  );

  // Cancel Mutation
  const cancelMutation = useMutation({
    mutationFn: () => cancelBooking(id),
    onSuccess: (res) => {
      if (res.success) {
        showAlert(t('bookings.cancelled') || 'Cancelled', t('bookings.bookingCancelledMsg') || 'Booking cancelled successfully.');
        queryClient.invalidateQueries({ queryKey: ['booking-detail', id] });
        queryClient.invalidateQueries({ queryKey: ['active-bookings'] });
      }
    },
    onError: (err: any) => {
      showAlert(t('bookings.reviewError') || 'Error', err?.response?.data?.error ?? t('bookings.submitReviewFailed'));
    },
  });

  const handleCancel = () => {
    if (Platform.OS === 'web') {
      const confirm = window.confirm(`${t('bookings.cancelRequest') || 'Cancel Booking'}\n\nAre you sure you want to cancel this booking?`);
      if (confirm) {
        cancelMutation.mutate();
      }
    } else {
      Alert.alert(
        t('bookings.cancelRequest') || 'Cancel Booking',
        'Are you sure you want to cancel this booking?',
        [
          { text: t('common.no') || 'No', style: 'cancel' },
          { text: t('common.yes') || 'Yes, Cancel', style: 'destructive', onPress: () => cancelMutation.mutate() },
        ]
      );
    }
  };

  const handleCallPartners = (phone: string) => {
    Linking.openURL(`tel:${phone}`).catch(() => {
      showAlert('Call Failed', 'Unable to initiate call on this device.');
    });
  };

  const handleCopyOtp = (code?: string | null) => {
    if (!code) return;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(code);
      setCopiedOtp(true);
      setTimeout(() => setCopiedOtp(false), 2000);
    } else {
      setCopiedOtp(true);
      setTimeout(() => setCopiedOtp(false), 2000);
    }
  };

  const getStatusVariant = (status: BookingStatus) => {
    switch (status) {
      case BookingStatus.COMPLETED:
        return 'success';
      case BookingStatus.CANCELLED:
        return 'error';
      case BookingStatus.PENDING_ASSIGNMENT:
      case BookingStatus.MANUAL_ASSIGNMENT_REQUIRED:
        return 'warning';
      case BookingStatus.ARRIVED:
        return 'brand-orange';
      default:
        return 'brand';
    }
  };

  const getStatusLabel = (status: BookingStatus) => {
    switch (status) {
      case BookingStatus.PENDING_ASSIGNMENT:
        return t('bookings.pending_assignment') || 'Matching Expert';
      case BookingStatus.MANUAL_ASSIGNMENT_REQUIRED:
        return t('bookings.manual_assignment_required') || 'Manual Allocation';
      case BookingStatus.Partners_ASSIGNED:
        return t('bookings.Partners_assigned') || 'Expert Assigned';
      case BookingStatus.Partners_ACCEPTED:
        return t('bookings.Partners_accepted') || 'Booking Confirmed';
      case BookingStatus.ON_THE_WAY:
        return t('bookings.on_the_way') || 'partner En Route';
      case BookingStatus.ARRIVED:
        return t('bookings.arrived') || 'partner Arrived';
      case BookingStatus.IN_PROGRESS:
        return t('bookings.in_progress') || 'Service In Progress';
      case BookingStatus.COMPLETED:
        return t('bookings.completed') || 'Completed';
      case BookingStatus.CANCELLED:
        return t('bookings.cancelled') || 'Cancelled';
      default:
        return status.replace(/^WORKER_/, 'PARTNER_').replace(/_/g, ' ').toLowerCase();
    }
  };

  // Helper for Stepper stages
  const getStepIndex = (status: BookingStatus) => {
    switch (status) {
      case BookingStatus.PENDING_ASSIGNMENT:
      case BookingStatus.MANUAL_ASSIGNMENT_REQUIRED:
        return 0;
      case BookingStatus.Partners_ASSIGNED:
      case BookingStatus.Partners_ACCEPTED:
        return 1;
      case BookingStatus.ON_THE_WAY:
        return 2;
      case BookingStatus.ARRIVED:
        return 3;
      case BookingStatus.IN_PROGRESS:
        return 4;
      case BookingStatus.COMPLETED:
        return 5;
      default:
        return 0;
    }
  };

  if (isLoading) {
    return (
      <View className="flex-1 justify-center items-center bg-slate-50">
        <ActivityIndicator size="large" color="#3C01A7" />
        <Text className="text-slate-500 text-xs mt-3 font-semibold">{t('common.loading')}</Text>
      </View>
    );
  }

  if (isError || !booking) {
    return (
      <View className="flex-1 justify-center items-center bg-slate-50 px-6">
        <Ionicons name="alert-circle-outline" size={54} color="#EF4444" />
        <Text className="text-slate-900 text-lg font-bold mt-4">{t('bookings.bookingNotFound')}</Text>
        <Text className="text-slate-500 text-xs text-center mt-2 mb-6">
          {t('bookings.bookingNotFoundMsg')}
        </Text>
        <Button label={t('bookings.backToBookings') || 'Go Back'} onPress={handleBack} />
      </View>
    );
  }

  // Check if cancellation is allowed (active until partner approves / accepts)
  const isPartnersApproved = [
    BookingStatus.Partners_ACCEPTED,
    BookingStatus.ON_THE_WAY,
    BookingStatus.ARRIVED,
    BookingStatus.IN_PROGRESS,
    BookingStatus.COMPLETED,
    BookingStatus.CANCELLED
  ].includes(booking.status as any);
  const canCancel = !isPartnersApproved && String(booking.status) !== 'PAYMENT_REVIEW';

  // Extract Partners details
  const PartnersFullName = booking.workers?.users?.full_name;
  const PartnersPhone = booking.workers?.users?.phone;
  const PartnersLat = (booking as any).workers?.current_lat ?? null;
  const PartnersLng = (booking as any).workers?.current_lng ?? null;
  const currentStep = getStepIndex(booking.status);

  return (
    <SafeAreaView className="flex-1 bg-slate-50">
      {/* Top Header */}
      <View className="bg-white border-b border-slate-200/80 px-4 py-3.5 shadow-sm">
        <View className="max-w-md w-full mx-auto flex-row items-center justify-between">
          <View className="flex-row items-center flex-1">
            <TouchableOpacity
              onPress={handleBack}
              activeOpacity={0.7}
              className="w-10 h-10 rounded-full bg-slate-100 justify-center items-center mr-3 active:bg-slate-200"
            >
              <Ionicons name="arrow-back" size={20} color="#1E293B" />
            </TouchableOpacity>
            <View>
              <Text className="text-slate-900 text-base font-extrabold">
                {t('jobs.bookingDetails') || 'Booking Tracking'}
              </Text>
              <Text className="text-slate-400 text-[10px] font-mono">
                #{id.slice(0, 8).toUpperCase()}
              </Text>
            </View>
          </View>
          <Badge
            label={getStatusLabel(booking.status)}
            variant={getStatusVariant(booking.status)}
            size="md"
          />
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="max-w-md w-full mx-auto">
          {/* Visual Step Progress Tracker */}
          <View className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-premium mb-4">
            <View className="flex-row justify-between items-center mb-2">
              <Text className="text-slate-400 text-[10px] font-extrabold uppercase tracking-wider shrink">
                Live Status Tracker
              </Text>
              <Text className="text-purple-700 text-[11px] font-bold shrink">
                Step {Math.min(currentStep, 4) + 1} of 5
              </Text>
            </View>
            <View className={layout.compact ? 'gap-2' : 'flex-row items-start justify-between'}>
              {[
                { title: 'Placed', icon: 'cart-outline' },
                { title: 'Assigned', icon: 'person-outline' },
                { title: 'En Route', icon: 'car-outline' },
                { title: 'Arrived', icon: 'location-outline' },
                { title: 'Working', icon: 'hammer-outline' },
              ].map((step, idx) => {
                const isPassed = currentStep > idx;
                const isCurrent = currentStep === idx;
                return (
                  <View key={idx} className={layout.compact ? 'flex-row gap-3 items-center' : 'items-center flex-1'}>
                    <View
                      className={`w-8 h-8 rounded-full items-center justify-center border-2 ${isCurrent
                        ? 'bg-[#3C01A7] border-[#3C01A7] shadow-sm'
                        : isPassed
                          ? 'bg-emerald-500 border-emerald-500'
                          : 'bg-slate-100 border-slate-200'
                        }`}
                    >
                      <Ionicons
                        name={isPassed ? 'checkmark' : (step.icon as any)}
                        size={14}
                        color={isPassed || isCurrent ? 'white' : '#94A3B8'}
                      />
                    </View>
                    <Text
                      className={`text-[11px] font-bold mt-1 text-center ${isCurrent
                        ? 'text-[#3C01A7] font-extrabold'
                        : isPassed
                          ? 'text-emerald-600'
                          : 'text-slate-400'
                        }`}
                    >
                      {step.title}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>

          {/* SCHEDULED APPOINTMENT BANNER */}
          {booking.scheduled_at && new Date(booking.scheduled_at) > new Date() && (
            <View className="bg-purple-50 border border-purple-200/90 rounded-2xl p-4 mb-4 flex-row items-center gap-3 shadow-xs">
              <View className="w-10 h-10 rounded-xl bg-purple-100 items-center justify-center">
                <Ionicons name="calendar" size={20} color="#7C3AED" />
              </View>
              <View className="flex-1">
                <Text className="text-purple-950 font-extrabold text-sm">
                  Scheduled Appointment
                </Text>
                <Text className="text-purple-800 text-xs font-bold mt-0.5">
                  {new Date(booking.scheduled_at).toLocaleString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </Text>
                <Text className="text-purple-600 text-[10px] font-medium mt-0.5">
                  {booking.status === BookingStatus.Partners_ACCEPTED
                    ? 'Partner is confirmed and reserved for this time slot.'
                    : orderStatus(booking)}
                </Text>
              </View>
            </View>
          )}

          {paymentBlocked && (
            <View className="rounded-2xl bg-amber-50 p-4 mb-4">
              <Text className="font-bold text-amber-950">{getStatusLabel(booking.status)}</Text>
              <Text className="mt-2 text-amber-900">Payment is not confirmed. If money was debited, contact support before paying again.</Text>
              <TouchableOpacity onPress={() => refetch()}><Text className="mt-3 font-bold text-purple-800">Refresh status</Text></TouchableOpacity>
            </View>
          )}
          {/* DYNAMIC RADAR SEARCHING CARD (When PENDING_ASSIGNMENT) */}
          {booking.status === BookingStatus.PENDING_ASSIGNMENT && (!booking.scheduled_at || Date.parse(booking.scheduled_at) <= Date.now() + 86400000) && (
            <View className="bg-white rounded-3xl p-6 border border-purple-200/80 shadow-premium mb-4 items-center">
              {/* Radar Animation Graphic */}
              <View className="w-20 h-20 rounded-full bg-purple-50 items-center justify-center mb-4 relative">
                <View className="absolute inset-0 rounded-full border-2 border-[#3C01A7]/30" />
                <View className="w-14 h-14 rounded-full bg-purple-100 items-center justify-center">
                  <Ionicons name="search" size={24} color="#3C01A7" />
                </View>
              </View>

              <Text className="text-slate-900 text-base font-extrabold text-center mb-1">
                {t('bookings.findingPartner') || 'Matching Verified Professional...'}
              </Text>
              <Text className="text-slate-500 text-xs text-center leading-4.5 max-w-[280px] mb-3">
                {t('bookings.findingPartnerMsg') || 'Notifying top-rated partners in your locality. Average match time is under 45 seconds.'}
              </Text>

              <View className="flex-row items-center gap-2 bg-purple-50 px-3 py-1.5 rounded-full border border-purple-200">
                <ActivityIndicator size="small" color="#3C01A7" />
                <Text className="text-purple-800 text-[11px] font-semibold shrink">
                  Radar active • Locating experts nearby
                </Text>
              </View>

              {/* 2-Minute Cancellation Countdown Window */}
              {secondsRemaining !== null && (
                <View className="w-full mt-4 p-3 bg-amber-50 rounded-2xl border border-amber-200/80 flex-row items-center justify-between">
                  <View className="flex-row items-center gap-2 flex-1 mr-2">
                    <Ionicons name="time-outline" size={16} color="#B45309" />
                    <View className="flex-1">
                      <Text className="text-amber-900 font-extrabold text-[11px]">
                        2-Minute Cancellation Window
                      </Text>
                      <Text className="text-amber-700 text-[10px]">
                        {secondsRemaining > 0
                          ? '1-tap cancel available before partner accepts'
                          : 'Cancellation window (2m) expired'}
                      </Text>
                    </View>
                  </View>
                  <View className="bg-white border border-amber-200 px-2.5 py-1 rounded-xl items-center">
                    <Text className="text-[8px] font-bold text-amber-700 uppercase font-mono">Cancel In</Text>
                    <Text className="text-amber-950 text-xs font-black font-mono">
                      {formatCountdown(secondsRemaining)}
                    </Text>
                  </View>
                </View>
              )}
            </View>
          )}

          {/* STATUS HERO BANNER (When partner is en route / arrived) */}
          {booking.status === BookingStatus.ARRIVED && (
            <View className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 mb-4 flex-row items-center gap-3">
              <View className="w-10 h-10 rounded-xl bg-amber-500/20 items-center justify-center">
                <Ionicons name="location" size={20} color="#D97706" />
              </View>
              <View className="flex-1">
                <Text className="text-amber-900 font-extrabold text-sm">
                  Partner Has Arrived!
                </Text>
                <Text className="text-amber-700 text-xs mt-0.5">
                  Please share the 4-digit PIN below to start your service.
                </Text>
              </View>
            </View>
          )}

          {booking.status === BookingStatus.ON_THE_WAY && (
            <View className="bg-blue-500/10 border border-blue-500/30 rounded-2xl p-4 mb-4 flex-row items-center gap-3">
              <View className="w-10 h-10 rounded-xl bg-blue-500/20 items-center justify-center">
                <Ionicons name="car" size={20} color="#2563EB" />
              </View>
              <View className="flex-1">
                <Text className="text-blue-900 font-extrabold text-sm">
                  Partner is En Route
                </Text>
                <Text className="text-blue-700 text-xs mt-0.5">
                  Track live location on the map below.
                </Text>
              </View>
            </View>
          )}

          {booking.status === BookingStatus.IN_PROGRESS && (
            <View className="bg-purple-500/10 border border-purple-500/30 rounded-2xl p-4 mb-4 flex-row items-center gap-3">
              <View className="w-10 h-10 rounded-xl bg-purple-500/20 items-center justify-center">
                <Ionicons name="flash" size={20} color="#7C3AED" />
              </View>
              <View className="flex-1">
                <Text className="text-purple-900 font-extrabold text-sm">
                  Work in Progress
                </Text>
                <Text className="text-purple-700 text-xs mt-0.5">
                  Your partner is completing your service.
                </Text>
              </View>
            </View>
          )}

          {booking.status === BookingStatus.COMPLETED && (
            <View className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-4 mb-4 flex-row items-center gap-3">
              <View className="w-10 h-10 rounded-xl bg-emerald-500/20 items-center justify-center">
                <Ionicons name="checkmark-circle" size={22} color="#059669" />
              </View>
              <View className="flex-1">
                <Text className="text-emerald-900 font-extrabold text-sm">
                  Service Completed!
                </Text>
                <Text className="text-emerald-700 text-xs mt-0.5">
                  Thank you for using Volo Home Services.
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => router.push(`/(customer)/bookings?openReview=${id}` as any)}
                activeOpacity={0.8}
                className="bg-emerald-600 px-3 py-2 rounded-xl"
              >
                <Text className="text-white text-xs font-bold">Rate</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* PROMINENT SECURITY START OTP CARD (When OTP exists & service not completed) */}
          {booking.otp && [
            BookingStatus.Partners_ACCEPTED,
            BookingStatus.ON_THE_WAY,
            BookingStatus.ARRIVED,
          ].includes(booking.status) && (
              <View className="bg-white rounded-3xl p-5 border-2 border-purple-300 shadow-premium mb-4">
                <View className="flex-row items-center justify-between mb-3">
                  <View className="flex-row items-center gap-2">
                    <View className="w-8 h-8 rounded-xl bg-purple-100 items-center justify-center">
                      <Ionicons name="shield-checkmark" size={18} color="#3C01A7" />
                    </View>
                    <View>
                      <Text className="text-slate-900 font-extrabold text-xs uppercase tracking-wider">
                        {t('bookings.verificationCode') || 'Service Start OTP'}
                      </Text>
                      <Text className="text-slate-400 text-[10px]">
                        Share with partner at doorstep
                      </Text>
                    </View>
                  </View>

                  {/* Copy OTP button */}
                  <TouchableOpacity
                    onPress={() => handleCopyOtp(booking.otp)}
                    activeOpacity={0.7}
                    className="flex-row items-center gap-1 bg-purple-50 px-2.5 py-1.5 rounded-xl border border-purple-200"
                  >
                    <Ionicons name={copiedOtp ? 'checkmark' : 'copy-outline'} size={12} color="#3C01A7" />
                    <Text className="text-[#3C01A7] text-[10px] font-bold shrink">
                      {copiedOtp ? 'Copied!' : 'Copy'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* 4 Digit Boxes */}
                <View className="flex-row justify-center gap-3 my-2">
                  {booking.otp.split('').map((char: string, idx: number) => (
                    <View
                      key={idx}
                      className="w-13 h-15 rounded-2xl bg-purple-50/70 border border-purple-200 items-center justify-center shadow-sm"
                    >
                      <Text className="text-3xl font-extrabold text-[#3C01A7] font-mono">
                        {char}
                      </Text>
                    </View>
                  ))}
                </View>

                <View className="mt-3 bg-amber-50 rounded-xl p-2.5 border border-amber-200/70 flex-row items-center gap-2">
                  <Ionicons name="lock-closed" size={14} color="#D97706" />
                  <Text className="text-amber-800 text-[11px] font-medium flex-1">
                    Do not share this OTP over phone. Share only when the professional arrives.
                  </Text>
                </View>
              </View>
            )}

          {/* ASSIGNED SERVICE PARTNER CARD */}
          {PartnersFullName && (
            <View className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-premium mb-4">
              <Text className="text-slate-400 text-[10px] font-extrabold uppercase tracking-wider mb-3">
                {t('bookings.yourServicePartner') || 'Assigned Volo Partner'}
              </Text>
              <View className="flex-row items-center justify-between">
                <View className="flex-row items-center flex-1 mr-3">
                  <View className="w-12 h-12 rounded-2xl bg-purple-100/70 border border-purple-200 items-center justify-center mr-3">
                    <Ionicons name="person" size={22} color="#3C01A7" />
                  </View>
                  <View className="flex-1">
                    <View className="flex-row items-center gap-1.5">
                      <Text className="text-slate-900 text-sm font-extrabold shrink">
                        Partner {PartnersFullName}
                      </Text>
                      <Ionicons name="checkmark-circle" size={14} color="#10B981" />
                    </View>
                    <View className="flex-row items-center gap-1 mt-0.5">
                      <Ionicons name="star" size={12} color="#F59E0B" />
                      <Text className="text-slate-700 text-xs font-semibold shrink">4.8</Text>
                      <Text className="text-slate-400 text-[10px] shrink">• Certified Volo Partner</Text>
                    </View>
                  </View>
                </View>

                {/* Call Partners Button */}
                {PartnersPhone && (
                  <TouchableOpacity
                    onPress={() => handleCallPartners(PartnersPhone)}
                    activeOpacity={0.8}
                    className="px-3.5 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex-row items-center gap-1.5 active:bg-emerald-100"
                  >
                    <Ionicons name="call" size={16} color="#059669" />
                    <Text className="text-emerald-700 text-xs font-bold shrink">Call</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}

          {/* LIVE SERVICE MAP (When partner is assigned or en route) */}
          {isPolled && booking.status !== BookingStatus.PENDING_ASSIGNMENT && (
            <View className="bg-white rounded-3xl p-4 border border-slate-200/80 shadow-premium mb-4">
              <View className="flex-row items-center justify-between mb-3">
                <View className="flex-row items-center gap-1.5">
                  <Ionicons name="map-outline" size={16} color="#3C01A7" />
                  <Text className="text-slate-900 text-xs font-extrabold shrink">
                    {t('bookings.liveServiceMap') || 'Live Partner Tracking'}
                  </Text>
                </View>
                <View className="flex-row items-center gap-1 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  <View className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  <Text className="text-emerald-700 text-[10px] font-bold shrink">Live GPS</Text>
                </View>
              </View>

              <MapPlaceholder
                PartnersLat={PartnersLat}
                PartnersLng={PartnersLng}
                destLat={booking.lat}
                destLng={booking.lng}
                PartnersName={PartnersFullName ?? t('bookings.yourServicePartner') ?? 'Service Partner'}
                statusText={getStatusLabel(booking.status)}
              />
            </View>
          )}

          {/* BOOKING DETAILS & SUMMARY CARD */}
          <View className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-premium mb-4">
            <Text className="text-slate-400 text-[10px] font-extrabold uppercase tracking-wider mb-3">
              {t('bookings.summary') || 'Booking Summary'}
            </Text>

            <View className="flex-row items-center justify-between py-2 border-b border-slate-100">
              <View className="flex-row items-center gap-2">
                <Ionicons name="construct-outline" size={15} color="#64748B" />
                <Text className="text-slate-600 text-xs font-medium shrink">{t('jobs.service') || 'Service'}</Text>
              </View>
              <Text className="text-slate-900 text-xs font-bold shrink">
                {booking.service_items?.name ?? 'Home Service'}
              </Text>
            </View>

            {booking.scheduled_at && (
              <View className="flex-row items-center justify-between py-2 border-b border-slate-100 bg-purple-50/50 -mx-5 px-5">
                <View className="flex-row items-center gap-2">
                  <Ionicons name="calendar" size={15} color="#7C3AED" />
                  <Text className="text-purple-900 text-xs font-bold shrink">Scheduled Time</Text>
                </View>
                <Text className="text-purple-950 text-xs font-extrabold font-mono shrink">
                  {new Date(booking.scheduled_at).toLocaleString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </Text>
              </View>
            )}

            <View className="flex-row items-center justify-between py-2 border-b border-slate-100">
              <View className="flex-row items-center gap-2">
                <Ionicons name="time-outline" size={15} color="#64748B" />
                <Text className="text-slate-600 text-xs font-medium shrink">Booked On</Text>
              </View>
              <Text className="text-slate-800 text-xs font-medium shrink">
                {new Date(booking.created_at).toLocaleString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Text>
            </View>

            <View className="flex-row items-center justify-between py-2 border-b border-slate-100">
              <View className="flex-row items-center gap-2">
                <Ionicons name="card-outline" size={15} color="#64748B" />
                <Text className="text-slate-600 text-xs font-medium shrink">{t('bookings.paymentMode') || 'Payment Method'}</Text>
              </View>
              <Text className="text-slate-800 text-xs font-bold uppercase shrink">
                {booking.payment_mode}
              </Text>
            </View>

            <View className="flex-row items-center justify-between py-2.5 border-b border-slate-100">
              <View className="flex-row items-center gap-2">
                <Ionicons name="cash-outline" size={15} color="#059669" />
                <Text className="text-slate-600 text-xs font-medium shrink">{t('bookings.serviceCharge') || 'Total Amount'}</Text>
              </View>
              <View className="bg-purple-50 px-2.5 py-1 rounded-lg border border-purple-200">
                <Text className="text-[#3C01A7] text-xs font-extrabold">₹{booking.total_amount}</Text>
              </View>
            </View>

            {booking.material_cost != null && (
              <View className="gap-1 rounded-xl bg-purple-50 p-3">
                <Text className="text-xs text-slate-700">Materials (direct to partner) · ₹{Number(booking.material_cost).toFixed(2)}</Text>
                <Text className="text-sm font-bold text-slate-900">Bill total · ₹{(Number(booking.total_amount) + Number(booking.material_cost)).toFixed(2)}</Text>
              </View>
            )}

            {/* Address */}
            <View className="pt-3">
              <View className="flex-row items-center gap-1.5 mb-1">
                <Ionicons name="location-outline" size={14} color="#64748B" />
                <Text className="text-slate-500 text-[11px] font-semibold shrink">
                  {t('jobs.address') || 'Service Delivery Address'}
                </Text>
              </View>
              <Text className="text-slate-800 text-xs font-medium leading-4.5 pl-5">
                {booking.address_line}
              </Text>
            </View>

            {booking.notes ? (
              <View className="mt-3 p-3 bg-slate-50 rounded-xl border border-slate-200/60">
                <Text className="text-slate-500 text-[10px] font-bold uppercase tracking-wider mb-1">
                  {t('bookings.specialNotes') || 'Special Instructions'}
                </Text>
                <Text className="text-slate-700 text-xs italic leading-4 font-medium">
                  "{booking.notes}"
                </Text>
              </View>
            ) : null}
          </View>

          {/* Cancel Booking Action */}
          {canCancel ? (
            <TouchableOpacity
              onPress={handleCancel}
              disabled={cancelMutation.isPending}
              activeOpacity={0.8}
              className="w-full min-h-[48px] py-2 rounded-2xl border border-red-200 bg-red-50/70 items-center justify-center mb-6 active:bg-red-100"
            >
              {cancelMutation.isPending ? (
                <ActivityIndicator color="#DC2626" />
              ) : (
                <Text className="text-red-600 text-xs font-bold">
                  {t('bookings.cancelRequest') || 'Cancel Booking'} {secondsRemaining !== null && secondsRemaining > 0 ? `(${formatCountdown(secondsRemaining)})` : ''}
                </Text>
              )}
            </TouchableOpacity>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
