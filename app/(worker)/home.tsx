import { useResponsiveLayout } from '@/components/ui/responsive';
import { displayPartnerJobAlert } from '@/features/notifications/PartnerJobAlertModal';
import { alarmExpiry, stopJobAlarm } from '@/features/notifications/jobAlarm';
import { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Switch,
  Platform,
  Linking,
  StyleSheet,
  AppState,
  BackHandler,
  ToastAndroid,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter, useFocusEffect, useIsFocused } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import {
  getPartnersDashboard,
  getAvailableJobs,
  acceptJob,
  rejectJob,
  getCurrentJob,
  getManualOffers,
  acceptManualOffer,
  rejectManualOffer,
  getPartnersBanners,
  getInitialCachedPartnersBanners,
} from '@/api/jobs';
import { updatePartnersStatus, pushPartnersLocation } from '@/api/tracking';
import { startBackgroundLocationTracking, stopBackgroundLocationTracking } from '@/features/tracking/useWorkerTracking';
import { useAuth } from '@/hooks/useAuth';
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus';
import { formatCurrency } from '@/utils/formatCurrency';
import { useLanguage } from '@/hooks/useLanguage';
import { BookingStatus } from '@volo/shared-types';
import { getPublicMediaUrl } from '@/utils/media';
import { Skeleton, PartnersHomeSkeleton } from '@/components/ui/Skeleton';
import { LocationPickerModal } from '@/components/LocationPickerModal';
import { LocationDisclosureModal, BG_LOCATION_DISCLOSURE_KEY } from '@/components/LocationDisclosureModal';
import { EmergencySupportModal } from '@/components/EmergencySupportModal';
import { PartnersIdCardModal } from '@/components/PartnersIdCardModal';
import { storage } from '@/utils/storage';
import { useGuidance } from '@/hooks/useGuidance';
import { PersistentGuidanceBanner } from '@/components/guidance/PersistentGuidanceBanner';
import { WelcomeOrientationModal } from '@/components/guidance/WelcomeOrientationModal';
import { InteractiveFeatureTour } from '@/components/guidance/InteractiveFeatureTour';



// Platform-resilient showAlert helper
const showAlert = (title: string, message: string) => {
  if (Platform.OS === 'web') {
    alert(`${title}\n\n${message}`);
  } else {
    Alert.alert(title, message);
  }
};

// Countdown Timer Component for Direct/Manual Offers
const OfferTimer = ({ expiresAt, onExpire }: { expiresAt: string; onExpire: () => void }) => {
  const [timeLeft, setTimeLeft] = useState(() => {
    return Math.max(Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000), 0);
  });

  useEffect(() => {
    const calc = () => Math.max(Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000), 0);
    const initial = calc();
    setTimeLeft(initial);
    if (initial <= 0) {
      onExpire();
      return;
    }
    const timer = setInterval(() => {
      const left = calc();
      setTimeLeft(left);
      if (left <= 0) {
        clearInterval(timer);
        onExpire();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  const mins = Math.floor(timeLeft / 60);
  const secs = timeLeft % 60;

  if (timeLeft <= 0) {
    return null;
  }

  return (
    <View className={`px-2 py-0.5 rounded-full border flex-row items-center ${timeLeft < 60 ? 'bg-red-50 border-red-200' : 'bg-amber-50 border-amber-200'}`}>
      <Ionicons name="timer-outline" size={10} color={timeLeft < 60 ? '#DC2626' : '#B45309'} style={{ marginRight: 3 }} />
      <Text className={`text-[10px] font-bold ${timeLeft < 60 ? 'text-red-600' : 'text-amber-700'}`}>
        {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
      </Text>
    </View>
  );
};

export default function PartnersHomeScreen() {
  const layout = useResponsiveLayout();
  const screenFocused = useIsFocused();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { t } = useLanguage();
  const guidance = useGuidance();

  // State
  const [isOnline, setIsOnline] = useState(true);
  const [currentCoords, setCurrentCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [serviceCity, setServiceCity] = useState('Hyderabad');
  const [locationModalVisible, setLocationModalVisible] = useState(false);
  const [locationDisclosureVisible, setLocationDisclosureVisible] = useState(false);
  const [locationDisclosureAccepted, setLocationDisclosureAccepted] = useState<boolean | null>(null);
  const [emergencyModalVisible, setEmergencyModalVisible] = useState(false);
  const [idCardVisible, setIdCardVisible] = useState(false);

  // Double-tap hardware back button to exit cleanly on Android
  const lastBackPressTime = useRef(0);
  useFocusEffect(
    useCallback(() => {
      const onBackPress = () => {
        const now = Date.now();
        if (now - lastBackPressTime.current < 2000) {
          BackHandler.exitApp();
          return true;
        }
        lastBackPressTime.current = now;
        if (Platform.OS === 'android') {
          ToastAndroid.show('Press back again to exit', ToastAndroid.SHORT);
        }
        return true;
      };

      const sub = BackHandler.addEventListener('hardwareBackPress', onBackPress);
      return () => sub.remove();
    }, [])
  );

  useEffect(() => {
    storage.getItem('volo_Partners_service_city').then((saved) => {
      if (saved) setServiceCity(saved);
    });
  }, []);

  const handleSelectCity = async (city: string) => {
    setServiceCity(city);
    await storage.setItem('volo_Partners_service_city', city);
  };

  // Time-based greeting helper
  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning,';
    if (hour < 17) return 'Good afternoon,';
    return 'Good evening,';
  };

  // Queries
  const {
    data: dashboardData,
    isLoading: dashLoading,
    refetch: refetchDash,
  } = useQuery({
    queryKey: ['Partners-dashboard', user?.id],
    queryFn: getPartnersDashboard,
    staleTime: 5000,
    enabled: !!user?.id,
    refetchInterval: (query) => {
      // Auto-poll every 10s if KYC is pending so approval syncs immediately without app reload
      const kyc = query.state.data?.kycStatus;
      return kyc !== 'APPROVED' ? 10000 : false;
    },
  });

  const {
    data: availableData,
    isLoading: jobsLoading,
    refetch: refetchJobs,
  } = useQuery({
    queryKey: ['Partners-available-jobs', user?.id],
    queryFn: () => getAvailableJobs('available'),
    enabled: isOnline && !!user?.id,
    refetchInterval: 5000,
    refetchIntervalInBackground: false,
  });

  const {
    data: activeJobData,
    isLoading: activeLoading,
    refetch: refetchActive,
  } = useQuery({
    queryKey: ['Partners-active-job', user?.id],
    queryFn: getCurrentJob,
    enabled: !!user?.id,
    refetchInterval: screenFocused ? 6000 : false,
    refetchIntervalInBackground: false,
  });

  const {
    data: manualOffersData,
    refetch: refetchManual,
  } = useQuery({
    queryKey: ['Partners-manual-offers', user?.id],
    queryFn: getManualOffers,
    enabled: isOnline && !!user?.id,
    refetchInterval: 5000,
  });

  const manualDecision = useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) =>
      accept ? acceptManualOffer(id) : rejectManualOffer(id),
    onSuccess: async (_, { id, accept }) => {
      const offer = manualOffersData?.offers.find(item => item.id === id);
      if (offer) stopJobAlarm(offer.bookingId);
      await Promise.all([refetchManual(), refetchActive(), refetchDash(), refetchJobs()]);
      if (accept) showAlert('Offer accepted', 'View the booking in your jobs.');
    },
    onError: (error: any) => {
      showAlert('Offer update failed', error?.response?.data?.error ?? 'Please try again.');
      void refetchManual();
    },
  });

  const {
    data: PartnersBannersData,
  } = useQuery({
    queryKey: ['Partners-active-banners'],
    queryFn: getPartnersBanners,
    initialData: getInitialCachedPartnersBanners,
    initialDataUpdatedAt: 0,
    staleTime: 60_000,
    gcTime: 10 * 60 * 1000,
  });

  // Focus refetches
  useRefreshOnFocus(refetchDash, 5000);
  useRefreshOnFocus(refetchJobs);
  useRefreshOnFocus(refetchActive, 5000);
  useRefreshOnFocus(refetchManual);

  const isPartnersHeroPlacement = (p?: string) =>
    p === 'WORKER_HERO' || p === 'ALL_HERO' || p === 'UNIVERSAL_HERO' || p === 'HERO';

  const isPartnersPromoPlacement = (p?: string) =>
    p === 'WORKER_PROMO' || p === 'ALL_PROMO' || p === 'UNIVERSAL_PROMO' || p === 'PROMO';

  const allPartnersBanners = PartnersBannersData?.banners || [];

  const PartnersHeroBanner =
    allPartnersBanners.find((b: any) =>
      !b.id?.startsWith('worker-incentive-') && b.active && isPartnersHeroPlacement(b?.placement)
    ) || null;

  const PartnersPromoBanner =
    allPartnersBanners.find((b: any) =>
      b.active && b.id !== PartnersHeroBanner?.id && (
        isPartnersPromoPlacement(b?.placement) ||
        b.id?.startsWith('worker-incentive-') ||
        b?.placement === 'WORKER_MOBILE' ||
        b?.placement === 'ALL_MOBILE' ||
        b?.placement === 'ALL'
      )
    ) || null;

  const inStreamPartnersBanner =
    allPartnersBanners.find((b: any) =>
      b.active && b.id !== PartnersHeroBanner?.id && b.id !== PartnersPromoBanner?.id
    ) || null;

  const stats = dashboardData?.stats ?? { today_earnings: 0, completed_today: 0, rating: 5.0 };
  const [expiredManualIds, setExpiredManualIds] = useState<Set<string>>(new Set());

  // Strictly filter out any offers older than 2 minutes (120s)
  const availableJobs = (availableData?.jobs ?? []).filter((j: any) => {
    const exp = j.expiresAt ? new Date(j.expiresAt).getTime() : (new Date(j.created_at || Date.now()).getTime() + 120000);
    return exp > Date.now();
  });

  const manualOffers = (manualOffersData?.offers ?? []).filter((o: any) => {
    if (expiredManualIds.has(o.id)) return false;
    const exp = o.expiresAt ? new Date(o.expiresAt).getTime() : 0;
    return exp > Date.now();
  });

  // Active Job resolution from database
  const rawActiveJob = activeJobData?.job || dashboardData?.activeJob || null;
  const activeJob = rawActiveJob
    ? {
      ...rawActiveJob,
      service_name: rawActiveJob.service_name || rawActiveJob.service?.name || rawActiveJob.service_items?.name || 'Home Service',
      customer_name: rawActiveJob.customer?.full_name || rawActiveJob.customer_name || 'Customer',
      customer_phone: rawActiveJob.customer?.phone || rawActiveJob.customer_phone || '',
      address_line: rawActiveJob.address_line || 'Service Address',
      lat: rawActiveJob.lat,
      lng: rawActiveJob.lng,
      image_url: rawActiveJob.service_items?.image_url || rawActiveJob.service_items?.icon_url || rawActiveJob.service?.icon_url,
    }
    : null;

  // Sync isOnline switch with database status
  useEffect(() => {
    if (dashboardData?.currentStatus) {
      setIsOnline(dashboardData.currentStatus === 'ONLINE');
    }
  }, [dashboardData?.currentStatus]);

  // Audio/Visual Notification Triggers for Platform Web & Browser testing
  const playNotificationSound = () => {
    try {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const AudioContextClass = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (!AudioContextClass) return;
        const audioCtx = new AudioContextClass();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.2);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.2);
      }
    } catch (e) { }
  };

  const lastOfferIds = useRef(new Map<string, string>());
  useEffect(() => {
    if (!manualOffersData || !isOnline || Platform.OS === 'web') return;
    const previous = lastOfferIds.current;
    const current = new Map(manualOffers.map(offer => [offer.id, offer.bookingId]));
    lastOfferIds.current = current;
    for (const [offerId, bookingId] of previous) {
      if (!current.has(offerId)) stopJobAlarm(bookingId);
    }
    const offer = manualOffers.find(item => !previous.has(item.id));
    if (offer) displayPartnerJobAlert({
      bookingId: offer.bookingId,
      expiresAt: alarmExpiry(offer.expiresAt),
      title: offer.serviceName || 'Direct Job Request',
      body: offer.addressLine || 'A job was offered directly to you.',
      onAcceptOrView: () => router.push(`/(worker)/jobs/${offer.bookingId}`),
    });
  }, [manualOffers, manualOffersData, isOnline]);

  const lastJobIdsRef = useRef<string[]>([]);
  useEffect(() => {
    if (!availableData || !isOnline) return;
    const previous = lastJobIdsRef.current;
    const ids = availableJobs.map((job: any) => job.id);
    lastJobIdsRef.current = ids;
    for (const id of previous) if (!ids.includes(id)) stopJobAlarm(id);
    const job = availableJobs.find(item => !previous.includes(item.id)) as
      (typeof availableJobs[number] & { expiresAt?: string; service_name?: string; locality?: string }) | undefined;
    if (!job) return;
    if (Platform.OS === 'web') {
      playNotificationSound();
      showAlert('New Job Request!', 'A new customer booking is available nearby.');
    } else {
      displayPartnerJobAlert({
        bookingId: job.id,
        expiresAt: alarmExpiry(job.expiresAt, Date.parse(job.created_at) || Date.now()),
        title: job.service_name || 'New Job Request!',
        body: job.locality || 'A new customer booking is available nearby.',
        onAcceptOrView: () => router.push(`/(worker)/jobs/${job.id}`),
      });
    }
  }, [availableJobs, availableData, isOnline]);

  const [lastGpsAck, setLastGpsAck] = useState(0);
  const gpsSynced = lastGpsAck > Date.now() - 300000;

  // Live Location Background Watch
  const watchSubscriptionRef = useRef<Location.LocationSubscription | null>(null);

  useEffect(() => {
    let isCancelled = false;
    let lastUpdateEpoch = 0;

    let latestCapture = 0;
    let permissionGranted = false;
    const upload = (loc: Location.LocationObject, force = false) => {
      if (isCancelled || loc.timestamp <= latestCapture) return;
      setCurrentCoords({ lat: loc.coords.latitude, lng: loc.coords.longitude });
      if (!force && Date.now() - lastUpdateEpoch < 20000) return;
      latestCapture = loc.timestamp;
      lastUpdateEpoch = Date.now();
      pushPartnersLocation({
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
        accuracy: loc.coords.accuracy ?? undefined,
        speed: loc.coords.speed ?? undefined,
        heading: (loc.coords.heading ?? -1) < 0 ? undefined : loc.coords.heading!,
        capturedAt: loc.timestamp,
        deviceType: Platform.OS === 'ios' ? 'IOS' : 'ANDROID',
      }).then(result => {
        if (!isCancelled && result.success) setLastGpsAck(prev => Math.max(prev, loc.timestamp));
      }).catch(console.error);
    };

    const refreshPosition = () => {
      if (!permissionGranted || isCancelled) return;
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
        .then(pos => upload(pos, true))
        .catch(err => console.warn('GPS refresh failed', err));
    };

    const startTracking = async () => {
      try {
        // Google Play Prominent Disclosure gate: never trigger OS location prompts
        // before the Partner has seen and accepted our in-app background location disclosure.
        if (Platform.OS !== 'web') {
          const [fgNow, bgNow] = await Promise.all([
            Location.getForegroundPermissionsAsync(),
            Location.getBackgroundPermissionsAsync(),
          ]);
          const bothGranted = fgNow.status === 'granted' && bgNow.status === 'granted';
          if (!bothGranted) {
            let accepted = locationDisclosureAccepted === true;
            if (locationDisclosureAccepted === null) {
              const savedConsent = await storage.getItem(BG_LOCATION_DISCLOSURE_KEY);
              accepted = savedConsent === 'true';
              if (!isCancelled) setLocationDisclosureAccepted(accepted);
            }
            if (!accepted) {
              if (!isCancelled) setLocationDisclosureVisible(true);
              return;
            }
          }
        }

        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted' || isCancelled) return;
        permissionGranted = true;
        refreshPosition();
        void startBackgroundLocationTracking();
        const sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, distanceInterval: 0, timeInterval: 30000 },
          loc => upload(loc)
        );
        if (isCancelled) sub.remove();
        else watchSubscriptionRef.current = sub;
      } catch (err) {
        console.warn('Location tracker error:', err);
      }
    };

    const resume = isOnline ? AppState.addEventListener('change', state => {
      if (state === 'active') refreshPosition();
    }) : undefined;
    if (isOnline) {
      startTracking();
    } else {
      void stopBackgroundLocationTracking();
      setCurrentCoords(null);
      setLastGpsAck(0);
    }

    return () => {
      isCancelled = true;
      resume?.remove();
      if (watchSubscriptionRef.current) {
        watchSubscriptionRef.current.remove();
        watchSubscriptionRef.current = null;
      }
    };
  }, [isOnline, locationDisclosureAccepted]);

  // Toggle Online Status Mutation (optimistic + non-blocking GPS)
  const toggleStatusMutation = useMutation({
    mutationFn: async (nextOnline: boolean) => {
      let lat: number | null = null;
      let lng: number | null = null;
      if (nextOnline) {
        try {
          const { status } = await Location.getForegroundPermissionsAsync();
          const granted = status === 'granted'
            ? true
            : (await Location.requestForegroundPermissionsAsync()).status === 'granted';
          if (granted) {
            const lastKnown = await Location.getLastKnownPositionAsync();
            if (lastKnown?.coords) {
              lat = lastKnown.coords.latitude;
              lng = lastKnown.coords.longitude;
            } else {
              const pos = await Promise.race([
                Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
                new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
              ]);
              if (pos && 'coords' in pos) {
                lat = pos.coords.latitude;
                lng = pos.coords.longitude;
              }
            }
          }
        } catch (err) {
          console.warn('GPS location fetch error:', err);
        }
      }
      return updatePartnersStatus({
        status: nextOnline ? 'ONLINE' : 'OFFLINE',
        latitude: lat,
        longitude: lng,
      });
    },
    onMutate: async (nextOnline: boolean) => {
      const prevOnline = isOnline;
      setIsOnline(nextOnline);
      await queryClient.cancelQueries({ queryKey: ['Partners-dashboard', user?.id] });
      const prevDashboard = queryClient.getQueryData(['Partners-dashboard', user?.id]);
      queryClient.setQueryData(['Partners-dashboard', user?.id], (old: any) =>
        old ? { ...old, currentStatus: nextOnline ? 'ONLINE' : 'OFFLINE' } : old
      );
      return { prevOnline, prevDashboard };
    },
    onSuccess: (_res, nextOnline) => {
      setIsOnline(nextOnline);
      queryClient.invalidateQueries({ queryKey: ['Partners-dashboard', user?.id] });
      if (nextOnline) {
        queryClient.invalidateQueries({ queryKey: ['Partners-available-jobs', user?.id] });
      }
    },
    onError: (err: any, _nextOnline, context) => {
      if (context) {
        setIsOnline(context.prevOnline);
        queryClient.setQueryData(['Partners-dashboard', user?.id], context.prevDashboard);
      }
      Alert.alert('Status Error', err?.response?.data?.error ?? 'Failed to update duty status.');
    },
  });

  const toggleOnline = async () => {
    if (toggleStatusMutation.isPending) return;

    if (!isOnline && dashboardData?.kycStatus !== 'APPROVED') {
      // Check fresh status directly from server first to avoid any cached stale state!
      try {
        const fresh = await refetchDash();
        if (fresh.data?.kycStatus === 'APPROVED') {
          toggleStatusMutation.mutate(true);
          return;
        }
      } catch (err) {
        // Fallback to cached alert
      }

      Alert.alert(
        'KYC Approval Required',
        'You must complete your KYC verification (Aadhaar, PAN & Bank details) and be approved before you can go online to receive jobs.',
        [
          { text: 'Check KYC Status', onPress: () => router.push('/(worker)/kyc' as any) },
          { text: 'Cancel', style: 'cancel' },
        ]
      );
      return;
    }
    toggleStatusMutation.mutate(!isOnline);
  };

  // Open native turn-by-turn navigation
  const handleOpenNavigation = (lat?: number, lng?: number) => {
    if (!lat || !lng) {
      showAlert('Address Notice', 'Customer address coordinates are pending.');
      return;
    }
    const url = Platform.select({
      ios: `maps://?daddr=${lat},${lng}`,
      android: `google.navigation:q=${lat},${lng}`,
      default: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
    });
    Linking.openURL(url).catch(() => {
      showAlert('Navigation Error', 'Could not open native navigation app.');
    });
  };

  const handleCallCustomer = (phone?: string) => {
    if (!phone) {
      showAlert('Phone Notice', 'Customer phone number not available.');
      return;
    }
    Linking.openURL(`tel:${phone}`).catch(() => {
      showAlert('Call Failed', 'Unable to initiate call on this device.');
    });
  };

  // Active Job Stepper index mapping
  const getActiveJobStep = (status: string) => {
    switch (status) {
      case BookingStatus.Partners_ACCEPTED:
        return 0; // Accepted
      case BookingStatus.ON_THE_WAY:
        return 1; // On the Way
      case BookingStatus.ARRIVED:
        return 2; // Arrived
      case BookingStatus.IN_PROGRESS:
        return 3; // In Progress
      case BookingStatus.COMPLETED:
        return 4; // Completed
      default:
        return 0;
    }
  };

  const activeStepIndex = activeJob ? getActiveJobStep(activeJob.status) : 0;
  const isDashboardForCurrentUser = (dashboardData as any)?.user?.id === user?.id || (dashboardData as any)?.worker?.id === user?.id;
  const PartnersFullName = user?.full_name || (isDashboardForCurrentUser ? (dashboardData as any)?.worker?.full_name : null) || 'Partner';
  const cleanFullName = PartnersFullName.replace(/^partner\s+/i, '').trim();
  const displayPartnersName = cleanFullName || 'Partner';
  const PartnersInitial = (cleanFullName || PartnersFullName).charAt(0).toUpperCase() || 'C';

  // Real profile avatar URL from Supabase storage
  const rawAvatarPath = (user as any)?.avatar_url || (isDashboardForCurrentUser ? ((dashboardData as any)?.user?.avatar_url || (dashboardData as any)?.worker?.avatar_url) : null);
  const avatarUrl = getPublicMediaUrl(rawAvatarPath, 'profile-images');

  // Real distance calculation to active job
  const activeDistKm = currentCoords && activeJob?.lat && activeJob?.lng
    ? (Math.sqrt(Math.pow(activeJob.lat - currentCoords.lat, 2) + Math.pow(activeJob.lng - currentCoords.lng, 2)) * 111).toFixed(1)
    : null;
  const activeEtaMins = activeDistKm ? Math.max(2, Math.round(Number(activeDistKm) * 3.5)) : null;

  return (
    <SafeAreaView style={{ backgroundColor: '#FFFFFF' }} className="flex-1" edges={['top', 'left', 'right']}>
      {/* ========================================================================= */}
      {/* CRISP WHITE TOP NAVIGATION BAR (Matching Customer App) */}
      {/* ========================================================================= */}
      <View className="px-4 py-2 bg-white border-b border-slate-100 flex-row flex-wrap gap-y-2 items-center justify-between z-30">
        {/* Left: Brand Logo Image (assets/volo logo 2.png) */}
        <TouchableOpacity
          onPress={() => router.push('/(worker)/home')}
          activeOpacity={0.8}
          className="flex-row items-center py-1"
        >
          <Image
            source={require('../../assets/volo logo 2.png')}
            style={{ width: layout.narrow ? 72 : 88, height: 30 }}
            contentFit="contain"
            contentPosition="left center"
          />
        </TouchableOpacity>


        {/* Right: Actions (Emergency SOS, Notification Bell & Profile Avatar) */}
        <View className="flex-row items-center gap-1.5">
          {/* Emergency SOS Button */}
          <TouchableOpacity
            onPress={() => setEmergencyModalVisible(true)}
            activeOpacity={0.8}
            className="w-10 h-10 rounded-full bg-rose-50 border border-rose-200 items-center justify-center relative active:bg-rose-100"
          >
            <MaterialCommunityIcons name="shield-alert" size={17} color="#E11D48" />
            <View className="w-2 h-2 rounded-full bg-[#EF4444] absolute top-1 right-1 border border-white" />
          </TouchableOpacity>

          {/* Digital ID Card Button */}
          <TouchableOpacity
            onPress={() => setIdCardVisible(true)}
            activeOpacity={0.8}
            className="w-10 h-10 rounded-full bg-purple-50 border border-purple-200 items-center justify-center relative active:bg-purple-100"
          >
            <Ionicons name="card" size={17} color="#7C3AED" />
          </TouchableOpacity>

          {/* Notification Button */}
          <TouchableOpacity
            onPress={() => router.push('/(worker)/notifications')}
            activeOpacity={0.8}
            className="w-10 h-10 rounded-full bg-slate-100 border border-slate-200/80 items-center justify-center relative active:bg-slate-200"
          >
            <Ionicons name="notifications-outline" size={18} color="#1E293B" />
            <View className="w-2.5 h-2.5 rounded-full bg-[#EF4444] absolute top-1.5 right-1.5 border-2 border-white" />
          </TouchableOpacity>

          {/* Profile Avatar Button */}
          <TouchableOpacity
            onPress={() => router.push('/(worker)/profile')}
            activeOpacity={0.8}
            className="w-10 h-10 rounded-full overflow-hidden bg-purple-600 border border-purple-200 items-center justify-center active:opacity-90 shadow-sm"
          >
            {avatarUrl ? (
              <Image
                source={{ uri: avatarUrl }}
                style={{ width: '100%', height: '100%' }}
                contentFit="cover"
              />
            ) : (
              <Text className="text-white text-xs font-black">
                {PartnersInitial}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {dashLoading && !dashboardData ? (
        <PartnersHomeSkeleton />
      ) : (
        <ScrollView
          className="flex-1 bg-[#F6F6F8]"
          contentContainerStyle={{ paddingBottom: 20, width: '100%', maxWidth: 620, alignSelf: 'center' }}
          showsVerticalScrollIndicator={false}
        >
          {/* In-App Partner Profile Guidance Banner (Auto-dismisses when 100% complete) */}
          <PersistentGuidanceBanner
            completion={guidance.completion}
            role="worker"
          />
          {/* ========================================================================= */}
          {/* GREETING & DUTY STATUS CARD */}
          {/* ========================================================================= */}
          <View className="px-4 pt-4 pb-3 gap-3">
            <View className={layout.narrow ? 'gap-1' : 'flex-row items-center justify-between gap-3'}>
              <View style={{ flex: layout.narrow ? undefined : 1 }}>
                <Text className="text-sm text-slate-500">{getGreeting()}</Text>
                <Text className="text-xl font-bold text-slate-950 mt-0.5">{displayPartnersName}</Text>
              </View>
              <TouchableOpacity accessibilityRole="button" onPress={() => setLocationModalVisible(true)}
                className="flex-row items-center gap-1 py-2" style={{ maxWidth: layout.narrow ? '100%' : '44%' }}>
                <Ionicons name="location-outline" size={16} color="#5416AF" />
                <Text className="text-sm font-semibold text-slate-800 shrink">{serviceCity}</Text>
                <Ionicons name="chevron-down" size={13} color="#64748B" />
              </TouchableOpacity>
            </View>
            <View className="flex-row items-center gap-3 bg-white border border-slate-200 px-4 py-3 rounded-2xl">
              <View className={isOnline ? 'w-2.5 h-2.5 rounded-full bg-emerald-600' : 'w-2.5 h-2.5 rounded-full bg-slate-400'} />
              <View className="flex-1 gap-0.5">
                <Text className="text-sm font-semibold text-slate-900">
                  {isOnline ? 'Available for jobs' : 'Offline'}
                </Text>
                <Text className="text-xs text-slate-600">
                  {!isOnline ? 'Go online to receive jobs' : gpsSynced ? 'Location synced' : 'Waiting for GPS sync'}
                </Text>
              </View>
              <Switch accessibilityLabel="Available for jobs" value={isOnline} onValueChange={toggleOnline}
                disabled={toggleStatusMutation.isPending} trackColor={{ false: '#CBD5E1', true: '#059669' }}
                thumbColor="#FFFFFF" ios_backgroundColor="#CBD5E1" />
            </View>
          </View>

          {/* ⚠️ KYC Action Required Banner (When not approved) */}
          {dashboardData?.kycStatus !== 'APPROVED' && (
            <TouchableOpacity
              onPress={() => router.push('/(worker)/kyc' as any)}
              activeOpacity={0.9}
              className="mx-4 mb-3.5 rounded-2xl p-4 shadow-sm border border-amber-300 flex-row items-center gap-3.5"
              style={{ backgroundColor: '#FEF3C7' }}
            >
              <View className="w-10 h-10 rounded-xl bg-amber-500 items-center justify-center shrink-0 shadow-2xs">
                <Ionicons name="shield-outline" size={22} color="#FFFFFF" />
              </View>
              <View className="flex-1">
                <Text className="text-amber-950 text-xs font-black uppercase tracking-wider">
                  KYC Verification Required
                </Text>
                <Text className="text-amber-800 text-[11px] font-semibold mt-0.5 leading-snug">
                  Upload Aadhaar, PAN & bank details to go online and accept bookings.
                </Text>
              </View>
              <View className="bg-amber-500 px-3 py-1.5 rounded-xl shrink-0">
                <Text className="text-white text-[10px] font-black uppercase tracking-wider">
                  Verify &gt;
                </Text>
              </View>
            </TouchableOpacity>
          )}

          {/* 🌟 HERO ANNOUNCEMENT BANNER (Clean In-Stream Card) */}
          {PartnersHeroBanner && (
            <View className="mx-4 mb-3">
              <TouchableOpacity
                activeOpacity={PartnersHeroBanner.action_url ? 0.9 : 1}
                onPress={() => {
                  if (PartnersHeroBanner.action_url) {
                    router.push(PartnersHeroBanner.action_url as any);
                  }
                }}
                className="bg-[#1E0B4B] rounded-2xl overflow-hidden p-4 border border-purple-800/40 shadow-sm relative min-h-[110px] justify-center"
              >
                {PartnersHeroBanner.image_url ? (
                  <>
                    <Image
                      source={{ uri: PartnersHeroBanner.image_url }}
                      style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
                      contentFit="cover"
                      contentPosition={(PartnersHeroBanner.image_position as any) || 'center'}
                      cachePolicy="memory-disk"
                      transition={200}
                    />
                    <LinearGradient
                      colors={['rgba(24, 7, 62, 0.94)', 'rgba(24, 7, 62, 0.68)', 'rgba(24, 7, 62, 0.2)']}
                      start={{ x: 0, y: 0.5 }}
                      end={{ x: 1, y: 0.5 }}
                      style={StyleSheet.absoluteFill}
                    />
                  </>
                ) : (
                  <LinearGradient
                    colors={['rgba(30, 11, 75, 0.95)', 'rgba(49, 14, 116, 0.95)']}
                    style={StyleSheet.absoluteFill}
                  />
                )}
                <View className="relative z-10 max-w-[85%]">
                  <View className="bg-amber-400/20 border border-amber-300/30 px-2.5 py-0.5 rounded-full self-start mb-1.5 flex-row items-center gap-1">
                    <Ionicons name="star" size={10} color="#FBBF24" />
                    <Text className="text-amber-200 text-[9px] font-black uppercase tracking-wider shrink">
                      {PartnersHeroBanner.discount_label || 'PARTNER UPDATE'}
                    </Text>
                  </View>
                  <Text className="text-white text-base font-black leading-snug">
                    {PartnersHeroBanner.title}
                  </Text>
                  {PartnersHeroBanner.subtitle ? (
                    <Text className="text-white/80 text-xs font-medium mt-1 leading-relaxed" numberOfLines={2}>
                      {PartnersHeroBanner.subtitle}
                    </Text>
                  ) : null}
                  {PartnersHeroBanner.button_text ? (
                    <View className="bg-emerald-500 px-3.5 py-1.5 rounded-full self-start flex-row items-center gap-1 mt-2.5 shadow-xs">
                      <Text className="text-slate-950 text-xs font-black shrink">
                        {PartnersHeroBanner.button_text}
                      </Text>
                      <Ionicons name="arrow-forward" size={12} color="#022c22" />
                    </View>
                  ) : null}
                </View>
              </TouchableOpacity>
            </View>
          )}

          {/* ========================================================================= */}
          {/* MAIN DASHBOARD CONTENT */}
          {/* ========================================================================= */}
          <View className="px-4">
            <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/(worker)/wallet')}
              activeOpacity={0.85} className="bg-white rounded-2xl border border-slate-200 mb-5 overflow-hidden">
              <LinearGradient colors={['#251343', '#482080']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                style={{ paddingHorizontal: 18, paddingVertical: 16 }}>
                <View className="flex-row items-center justify-between gap-2">
                  <Text className="text-white/90 text-sm font-medium shrink">Today's earnings</Text>
                  <View className="flex-row items-center gap-1">
                    <Text className="text-white text-xs font-semibold">Wallet</Text>
                    <Ionicons name="chevron-forward" size={14} color="#FFFFFF" />
                  </View>
                </View>
                <Text className="text-white text-3xl font-bold mt-1" adjustsFontSizeToFit numberOfLines={1}>
                  {formatCurrency(stats.today_earnings ?? 0)}
                </Text>
              </LinearGradient>
              <View className={layout.stack ? 'px-4 py-2' : 'flex-row py-4'}>
                {[
                  { label: 'Total jobs', count: dashboardData?.todayJobsCount ?? stats.completed_today ?? 0 },
                  { label: 'Completed', count: stats.completed_today ?? 0 },
                  { label: 'In progress', count: activeJob ? 1 : (dashboardData?.pendingJobsCount ?? 0) },
                ].map(({ label, count }, index) => (
                  <View key={label} className={layout.stack ? 'flex-row-reverse justify-between items-center py-1' : 'flex-1 items-center px-1'}
                    style={{ borderLeftWidth: index && !layout.stack ? 1 : 0, borderLeftColor: '#E5E7EB' }}>
                    <Text className="text-lg font-bold text-slate-950">{count}</Text>
                    <Text className="text-xs text-center text-slate-600">{label}</Text>
                  </View>
                ))}
              </View>
            </TouchableOpacity>

            {/* 🎁 2. DYNAMIC Partners PROMO / INCENTIVE BANNER (Below Earnings Card) */}
            {PartnersPromoBanner && (
              <TouchableOpacity
                activeOpacity={PartnersPromoBanner.action_url ? 0.88 : 1}
                onPress={() => {
                  if (PartnersPromoBanner.action_url) {
                    router.push(PartnersPromoBanner.action_url as any);
                  }
                }}
                style={{
                  backgroundColor: PartnersPromoBanner.background_color || '#130438',
                  borderRadius: 24,
                  position: 'relative',
                  overflow: 'hidden',
                  minHeight: 140,
                  padding: 16,
                  marginBottom: 16,
                  borderWidth: 1,
                  borderColor: 'rgba(147, 51, 234, 0.3)',
                  justifyContent: 'center',
                }}
              >
                {PartnersPromoBanner.image_url && (
                  <>
                    <Image
                      source={{ uri: PartnersPromoBanner.image_url }}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        width: '100%',
                        height: '100%',
                      }}
                      contentFit="cover"
                      contentPosition={(PartnersPromoBanner.image_position as any) || 'center'}
                      cachePolicy="memory-disk"
                      transition={200}
                    />
                    <LinearGradient
                      colors={PartnersPromoBanner.title ? ['rgba(19, 4, 56, 0.92)', 'rgba(19, 4, 56, 0.65)', 'rgba(19, 4, 56, 0.2)'] : ['transparent', 'transparent']}
                      start={{ x: 0, y: 0.5 }}
                      end={{ x: 1, y: 0.5 }}
                      style={StyleSheet.absoluteFill}
                    />
                  </>
                )}
                <View style={{ position: 'relative', zIndex: 10, maxWidth: '100%' }}>
                  <View className="bg-emerald-500/25 border border-emerald-400/30 px-2.5 py-0.5 rounded-full self-start mb-1.5 flex-row items-center gap-1 backdrop-blur-md">
                    <Ionicons name="flash" size={10} color="#34D399" />
                    <Text className="text-emerald-300 text-[9px] font-black uppercase tracking-wider shrink">
                      {PartnersPromoBanner.discount_label || 'PARTNER INCENTIVE'}
                    </Text>
                  </View>
                  <Text
                    className="text-white text-base font-black leading-tight"
                    style={{
                      textShadowColor: 'rgba(0, 0, 0, 0.85)',
                      textShadowOffset: { width: 0, height: 1 },
                      textShadowRadius: 4,
                    }}
                    numberOfLines={2}
                  >
                    {PartnersPromoBanner.title}
                  </Text>
                  <Text
                    className="text-white/90 text-[11px] font-medium mt-1 leading-snug"
                    style={{
                      textShadowColor: 'rgba(0, 0, 0, 0.85)',
                      textShadowOffset: { width: 0, height: 1 },
                      textShadowRadius: 3,
                    }}
                    numberOfLines={2}
                  >
                    {PartnersPromoBanner.subtitle}
                  </Text>
                  {PartnersPromoBanner.action_url && (
                    <View className="self-start mt-2.5 bg-emerald-500 px-3 py-1 rounded-full flex-row items-center gap-1 shadow-sm">
                      <Text className="text-slate-950 text-[10px] font-black shrink">
                        {PartnersPromoBanner.button_text || 'View Opportunity'}
                      </Text>
                      <Ionicons name="arrow-forward" size={10} color="#020617" />
                    </View>
                  )}
                </View>
              </TouchableOpacity>
            )}

            {/* ========================================================================= */}
            {/* ACTIVE JOB COMPONENT (Dominant Component When Job Exists) */}
            {/* ========================================================================= */}
            {activeJob ? (
              <View className="bg-white rounded-[24px] p-5 border border-purple-200/90 shadow-premium mb-4">
                {/* Active Job Header */}
                <View className="flex-row items-center justify-between mb-3.5">
                  <View className="flex-row items-center gap-1.5">
                    <View className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    <Text className="text-slate-900 text-xs font-black uppercase tracking-wider shrink">
                      ACTIVE JOB
                    </Text>
                  </View>

                  <View className="bg-purple-50 border border-purple-200 px-2.5 py-1 rounded-full flex-row items-center gap-1">
                    <View className="w-1.5 h-1.5 rounded-full bg-[#3C01A7]" />
                    <Text className="text-[#3C01A7] text-[10px] font-extrabold uppercase tracking-wide shrink">
                      {activeJob.status?.replace(/^WORKER_/, 'PARTNER_').replace(/_/g, ' ') || 'ACTIVE'}
                    </Text>
                  </View>
                </View>

                {/* Job Details Card Top Body */}
                <TouchableOpacity
                  onPress={() => router.push(`/(worker)/jobs/${activeJob.id}`)}
                  activeOpacity={0.88}
                  className="flex-row items-center justify-between pb-3.5 border-b border-slate-100"
                >
                  {/* Service Category Thumbnail from Real Database Image */}
                  <View className="w-16 h-16 rounded-2xl bg-purple-50 border border-purple-100 items-center justify-center mr-3.5 overflow-hidden">
                    {activeJob.image_url ? (
                      <Image
                        source={{ uri: getPublicMediaUrl(activeJob.image_url, 'service-images') || activeJob.image_url }}
                        style={{ width: '100%', height: '100%' }}
                        contentFit="cover"
                      />
                    ) : (
                      <Ionicons name="construct" size={24} color="#3C01A7" />
                    )}
                  </View>

                  {/* Real Information Column */}
                  <View className="flex-1 mr-2">
                    <Text className="text-slate-900 text-sm font-extrabold">
                      {activeJob.service_name}
                    </Text>
                    <Text className="text-slate-600 text-xs font-semibold mt-0.5">
                      {activeJob.customer_name}
                    </Text>

                    <View className="flex-row items-center gap-1 mt-1">
                      <Ionicons name="location-outline" size={12} color="#64748B" />
                      <Text className="text-slate-500 text-xs font-medium shrink">
                        {activeJob.address_line}
                      </Text>
                    </View>

                    {activeDistKm ? (
                      <View className="flex-row items-center gap-1 mt-0.5">
                        <Ionicons name="navigate-outline" size={11} color="#6D28D9" />
                        <Text className="text-purple-700 text-xs font-bold shrink">
                          ~{activeDistKm} km away • ETA {activeEtaMins} min
                        </Text>
                      </View>
                    ) : (
                      <View className="flex-row items-center gap-1 mt-0.5">
                        <Ionicons name="navigate-outline" size={11} color="#6D28D9" />
                        <Text className="text-purple-700 text-xs font-bold shrink">
                          Customer Destination
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Right Arrow to Open Job */}
                  <View className="w-8 h-8 rounded-full bg-slate-100 items-center justify-center">
                    <Ionicons name="chevron-forward" size={16} color="#64748B" />
                  </View>
                </TouchableOpacity>

                {/* Progress Stepper */}
                <View className="py-4">
                  <View className={layout.compact ? 'gap-2' : 'flex-row items-start justify-between relative'}>
                    {[
                      { label: 'Accepted', icon: 'checkmark' },
                      { label: 'On the Way', icon: 'car' },
                      { label: 'Arrived', icon: 'location' },
                      { label: 'In Progress', icon: 'construct' },
                      { label: 'Completed', icon: 'checkmark-done' },
                    ].map((step, idx) => {
                      const isPassed = activeStepIndex > idx;
                      const isCurrent = activeStepIndex === idx;

                      return (
                        <View key={idx} className={layout.compact ? 'flex-row items-center gap-3' : 'items-center flex-1 z-10'}>
                          <View
                            className={`w-7 h-7 rounded-full items-center justify-center border-2 ${isCurrent
                              ? 'bg-[#3C01A7] border-[#3C01A7] shadow-sm'
                              : isPassed
                                ? 'bg-purple-600 border-purple-600'
                                : 'bg-white border-slate-200'
                              }`}
                          >
                            <Ionicons
                              name={isPassed ? 'checkmark' : (step.icon as any)}
                              size={12}
                              color={isPassed || isCurrent ? 'white' : '#94A3B8'}
                            />
                          </View>
                          <Text
                            className={`text-[11px] mt-1 font-bold text-center ${isCurrent
                              ? 'text-[#3C01A7] font-extrabold'
                              : isPassed
                                ? 'text-purple-700'
                                : 'text-slate-400'
                              }`}
                          >
                            {step.label}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </View>

                {/* Prominent Quick Action Buttons */}
                <View className={layout.compact ? 'gap-2 pt-1' : 'flex-row gap-3 pt-1'}>
                  {/* Navigation Button */}
                  <TouchableOpacity
                    onPress={() => handleOpenNavigation(activeJob.lat, activeJob.lng)}
                    activeOpacity={0.88}
                    style={{ flex: layout.compact ? undefined : 1 }} className="min-h-[48px] px-3 py-3 rounded-2xl bg-[#3C01A7] flex-row items-center justify-center gap-2 shadow-sm active:scale-[0.99]"
                  >
                    <Ionicons name="navigate-outline" size={16} color="white" />
                    <Text className="text-white text-xs font-extrabold shrink text-center">Open Navigation</Text>
                  </TouchableOpacity>

                  {/* Call Customer Button */}
                  <TouchableOpacity
                    onPress={() => handleCallCustomer(activeJob.customer_phone)}
                    activeOpacity={0.88}
                    style={{ flex: layout.compact ? undefined : 1 }} className="min-h-[48px] px-3 py-3 rounded-2xl bg-white border border-slate-200 flex-row items-center justify-center gap-2 active:bg-slate-50"
                  >
                    <Ionicons name="call" size={16} color="#059669" />
                    <Text className="text-slate-800 text-xs font-extrabold shrink text-center">Call Customer</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            {/* DIRECT TARGETED MANUAL OFFERS (If Present) */}
            {isOnline && manualOffers.length > 0 && (
              <View className="mb-4">
                <View className="flex-row justify-between items-center mb-2 px-1">
                  <Text className="text-slate-900 text-xs font-black uppercase tracking-wider shrink">
                    Direct Assignment For You
                  </Text>
                  <View className="bg-purple-100 px-2.5 py-0.5 rounded-full border border-purple-200">
                    <Text className="text-purple-800 text-[10px] font-bold">Exclusive</Text>
                  </View>
                </View>

                {manualOffers.map((offer) => (
                  <View
                    key={offer.id}
                    className="bg-white rounded-[22px] p-4 border border-amber-300 shadow-sm mb-3"
                  >
                    <View className="flex-row justify-between items-start mb-2">
                      <View className="flex-1 mr-2">
                        <Text className="text-slate-900 text-sm font-extrabold">
                          {offer.serviceName}
                        </Text>
                        <View className="flex-row items-center mt-0.5">
                          <Ionicons name="location-outline" size={12} color="#64748B" style={{ marginRight: 3 }} />
                          <Text className="text-slate-500 text-xs shrink">
                            {offer.distanceKm} km away
                          </Text>
                        </View>
                      </View>
                      <OfferTimer
                        expiresAt={offer.expiresAt}
                        onExpire={() => {
                          setExpiredManualIds(prev => new Set(prev).add(offer.id));
                          refetchManual();
                        }}
                      />
                    </View>

                    <View className="flex-row items-center justify-between py-2 border-t border-slate-100 my-1">
                      <Text className="text-slate-600 text-xs font-semibold shrink">Net Payout</Text>
                      <Text className="text-emerald-700 text-sm font-black shrink">
                        ₹{offer.estimatedEarnings}
                      </Text>
                    </View>

                    <Text className="mb-3 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">Get customer approval before using materials or spare parts. Enter the agreed cost before completing the job, or ₹0 if none. Collect material charges directly from the customer.</Text>
              <View className="flex-row gap-2 mt-2">
                      <TouchableOpacity
                        disabled={manualDecision.isPending}
                        onPress={() => manualDecision.mutate({ id: offer.id, accept: false })}
                        activeOpacity={0.8}
                        className="flex-1 min-h-[44px] py-2 rounded-xl bg-slate-100 items-center justify-center"
                      >
                        <Text className="text-slate-600 text-xs font-bold">Decline</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        disabled={manualDecision.isPending}
                        onPress={() => manualDecision.mutate({ id: offer.id, accept: true })}
                        activeOpacity={0.85}
                        className="flex-1 min-h-[44px] py-2 rounded-xl bg-[#3C01A7] items-center justify-center"
                      >
                        <Text className="text-white text-xs font-bold">Accept Offer</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* ========================================================================= */}
            {/* Shortcuts */}
            <View className="mb-5">
              <Text className="text-slate-950 text-base font-bold mb-3">Quick actions</Text>
              <View className="flex-row flex-wrap justify-between gap-y-2">
                {([
                  ['KYC info', 'shield-checkmark-outline', '/(worker)/kyc'],
                  ['Job history', 'time-outline', '/(worker)/jobs'],
                  ['My wallet', 'wallet-outline', '/(worker)/wallet'],
                  ['Settlements', 'card-outline', '/(worker)/settlements'],
                ] as const).map(([label, icon, href]) => (
                  <TouchableOpacity key={href} accessibilityRole="button" onPress={() => router.push(href)}
                    style={{ width: layout.stack ? '100%' : '48.5%', minHeight: 56 }}
                    className="bg-white px-3 py-3 rounded-xl border border-slate-200 flex-row gap-2 items-center">
                    <Ionicons name={icon} size={20} color="#5416AF" />
                    <Text className="text-slate-900 text-sm font-semibold flex-1">{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* 🌟 In-Stream Partner Promotional / Announcement Banner */}
            {(inStreamPartnersBanner || (!PartnersPromoBanner && allPartnersBanners.length > 0 ? allPartnersBanners[0] : null)) && (
              <View className="mb-4">
                {(() => {
                  const b = inStreamPartnersBanner || (allPartnersBanners.length > 0 ? allPartnersBanners[0] : null);
                  if (!b || b.id === PartnersHeroBanner?.id) return null;
                  return (
                    <TouchableOpacity
                      activeOpacity={b.action_url ? 0.88 : 1}
                      onPress={() => {
                        if (b.action_url) {
                          router.push(b.action_url as any);
                        }
                      }}
                      style={{
                        backgroundColor: b.background_color || '#130438',
                        borderRadius: 22,
                        position: 'relative',
                        overflow: 'hidden',
                        minHeight: 115,
                        padding: 16,
                        borderWidth: 1,
                        borderColor: 'rgba(147, 51, 234, 0.25)',
                        justifyContent: 'center',
                      }}
                    >
                      {b.image_url ? (
                        <>
                          <Image
                            source={{ uri: b.image_url }}
                            style={{
                              position: 'absolute',
                              top: 0,
                              left: 0,
                              right: 0,
                              bottom: 0,
                              width: '100%',
                              height: '100%',
                            }}
                            contentFit="cover"
                            contentPosition={(b.image_position as any) || 'center'}
                            cachePolicy="memory-disk"
                            transition={200}
                          />
                          <LinearGradient
                            colors={b.title ? ['rgba(19, 4, 56, 0.92)', 'rgba(19, 4, 56, 0.65)', 'rgba(19, 4, 56, 0.2)'] : ['transparent', 'transparent']}
                            start={{ x: 0, y: 0.5 }}
                            end={{ x: 1, y: 0.5 }}
                            style={StyleSheet.absoluteFill}
                          />
                        </>
                      ) : null}
                      <View style={{ position: 'relative', zIndex: 10, maxWidth: '85%' }}>
                        <View className="bg-emerald-500/25 border border-emerald-400/30 px-2.5 py-0.5 rounded-full self-start mb-1 flex-row items-center gap-1 backdrop-blur-md">
                          <Ionicons name="star" size={10} color="#34D399" />
                          <Text className="text-emerald-300 text-[9px] font-black uppercase tracking-wider shrink">
                            {b.discount_label || 'PARTNER ANNOUNCEMENT'}
                          </Text>
                        </View>
                        <Text className="text-white text-sm font-black leading-tight" numberOfLines={2}>
                          {b.title}
                        </Text>
                        {b.subtitle ? (
                          <Text className="text-white/80 text-[11px] font-medium mt-0.5 leading-snug" numberOfLines={2}>
                            {b.subtitle}
                          </Text>
                        ) : null}
                        {b.button_text ? (
                          <View className="self-start mt-2 bg-emerald-500 px-3 py-1 rounded-full flex-row items-center gap-1 shadow-sm">
                            <Text className="text-slate-950 text-[10px] font-black shrink">{b.button_text}</Text>
                            <Ionicons name="arrow-forward" size={10} color="#020617" />
                          </View>
                        ) : null}
                      </View>
                    </TouchableOpacity>
                  );
                })()}
              </View>
            )}

            {/* ========================================================================= */}
            {/* JOBS NEAR YOU / AVAILABLE JOBS */}
            {/* ========================================================================= */}
            <View className="mb-4">
              <View className="flex-row items-center justify-between mb-3 px-1">
                <Text className="text-slate-950 text-base font-bold shrink">
                  Jobs near you
                </Text>
                <TouchableOpacity onPress={() => router.push('/(worker)/jobs')} activeOpacity={0.8}>
                  <Text className="text-[#3C01A7] text-xs font-bold">View all</Text>
                </TouchableOpacity>
              </View>

              {!isOnline ? (
                <View className="bg-white rounded-[22px] p-6 items-center border border-slate-200/80 shadow-xs mb-4">
                  <View className="w-14 h-14 rounded-2xl bg-slate-100 items-center justify-center mb-3">
                    <Ionicons name="eye-off-outline" size={26} color="#94A3B8" />
                  </View>
                  <Text className="text-slate-800 text-sm font-extrabold text-center mb-1">
                    You are Currently Offline
                  </Text>
                  <Text className="text-slate-500 text-xs text-center max-w-[260px] leading-4">
                    Turn your status Online above to view and accept incoming job requests in your locality.
                  </Text>
                </View>
              ) : jobsLoading ? (
                <View className="bg-white rounded-[22px] p-8 items-center border border-slate-200/80 shadow-xs mb-4">
                  <ActivityIndicator size="small" color="#3C01A7" />
                  <Text className="text-slate-500 text-xs font-semibold mt-2.5">
                    Scanning for nearby job orders...
                  </Text>
                </View>
              ) : availableJobs.length === 0 ? (
                <View className="bg-white rounded-[22px] p-6 items-center border border-slate-200/80 shadow-xs mb-4">
                  <View className="w-14 h-14 rounded-2xl bg-purple-50 items-center justify-center mb-3 border border-purple-100">
                    <Ionicons name="radio-outline" size={26} color="#3C01A7" />
                  </View>
                  <Text className="text-slate-900 text-sm font-extrabold text-center mb-1">
                    No New Jobs Nearby
                  </Text>
                  <Text className="text-slate-500 text-xs text-center max-w-[270px] leading-4.5">
                    You are available for jobs. You will receive an instant notification as soon as a new booking is requested.
                  </Text>
                </View>
              ) : (
                <View className="gap-3">
                  {availableJobs.map((job: any) => {
                    const estEarning = job.estimated_earnings || (job.total_amount ? (job.total_amount * 0.85).toFixed(0) : 0);
                    const jobImgUrl = getPublicMediaUrl(job.service?.icon_url || job.service_items?.icon_url, 'service-images');
                    const isScheduledJob = !!job.scheduled_at;
                    const formattedScheduledDate = job.scheduled_at
                      ? new Date(job.scheduled_at).toLocaleDateString('en-IN', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                      : (job.created_at
                        ? new Date(job.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : 'Flexible');

                    return (
                      <TouchableOpacity
                        key={job.id}
                        onPress={() => router.push(`/(worker)/jobs/${job.id}`)}
                        activeOpacity={0.88}
                        className="bg-white rounded-[22px] p-4 border border-slate-200/90 shadow-sm flex-row items-center justify-between"
                      >
                        {/* Left: Real Service Thumbnail or Category Icon */}
                        <View className="w-16 h-16 rounded-2xl bg-purple-50 border border-purple-100 items-center justify-center mr-3 overflow-hidden">
                          {jobImgUrl ? (
                            <Image
                              source={{ uri: jobImgUrl }}
                              style={{ width: '100%', height: '100%' }}
                              contentFit="cover"
                            />
                          ) : (
                            <Ionicons name="construct" size={22} color="#3C01A7" />
                          )}
                        </View>

                        {/* Center: Real Details */}
                        <View className="flex-1 mr-2">
                          <View className="flex-row items-center justify-between">
                            <Text className="text-slate-900 text-xs font-extrabold flex-1 mr-1">
                              {job.service?.name || job.service_name || 'Home Service'}
                            </Text>
                            <OfferTimer
                              expiresAt={job.expiresAt || new Date(new Date(job.created_at || Date.now()).getTime() + 120000).toISOString()}
                              onExpire={() => refetchJobs()}
                            />
                          </View>

                          {/* Scheduled vs Instant Badge */}
                          <View className="flex-row items-center gap-1 mt-1">
                            {isScheduledJob ? (
                              <View className="bg-purple-100 border border-purple-200/90 px-1.5 py-0.5 rounded-md flex-row items-center gap-1">
                                <Ionicons name="calendar" size={10} color="#6D28D9" />
                                <Text className="text-purple-900 text-[9px] font-extrabold uppercase font-mono shrink">
                                  {formattedScheduledDate}
                                </Text>
                              </View>
                            ) : (
                              <View className="bg-amber-100 border border-amber-200 px-1.5 py-0.5 rounded-md flex-row items-center gap-1">
                                <Ionicons name="flash" size={10} color="#D97706" />
                                <Text className="text-amber-900 text-[9px] font-extrabold uppercase font-mono shrink">
                                  Instant Job
                                </Text>
                              </View>
                            )}
                          </View>

                          <View className="flex-row items-center gap-1 mt-1">
                            <Ionicons name="location-outline" size={11} color="#64748B" />
                            <Text className="text-slate-500 text-[10px] font-medium shrink">
                              {job.locality || job.address_line || 'Nearby Customer'}
                            </Text>
                          </View>
                          <View className="flex-row items-center gap-1 mt-0.5">
                            <Ionicons name="navigate-outline" size={10} color="#6D28D9" />
                            <Text className="text-purple-700 text-[10px] font-bold shrink">
                              {job.distance_km ? `${job.distance_km} km away` : 'Nearby'}
                            </Text>
                          </View>
                        </View>

                        {/* Right: Real Earning */}
                        <View className="items-end">
                          <Text className="text-slate-900 text-base font-black">
                            {formatCurrency(Number(estEarning))}
                          </Text>
                          <Text className="text-slate-400 text-[9px] font-semibold">
                            Est. Earning
                          </Text>
                          <View className="w-6 h-6 rounded-full bg-slate-100 items-center justify-center mt-1">
                            <Ionicons name="chevron-forward" size={13} color="#64748B" />
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>
          </View>
        </ScrollView>
      )}
      {/* Google Play Prominent Background Location Disclosure Modal */}
      <LocationDisclosureModal
        visible={locationDisclosureVisible}
        onAccept={async () => {
          setLocationDisclosureVisible(false);
          await storage.setItem(BG_LOCATION_DISCLOSURE_KEY, 'true');
          setLocationDisclosureAccepted(true);
        }}
        onDecline={() => {
          setLocationDisclosureVisible(false);
          setLocationDisclosureAccepted(false);
        }}
      />

      {/* Location Picker Modal */}
      <LocationPickerModal
        visible={locationModalVisible}
        onClose={() => setLocationModalVisible(false)}
        currentCity={serviceCity}
        onSelectCity={handleSelectCity}
        title="Operating City"
        subtitle="Select the city where you are available to accept jobs"
      />

      {/* Partners Emergency & Operations Desk Modal */}
      <EmergencySupportModal
        visible={emergencyModalVisible}
        onClose={() => setEmergencyModalVisible(false)}
        role="worker"
        activeBookingId={activeJob?.id}
      />

      {/* Welcome Orientation Modal (First-time or restarted onboarding) */}
      <WelcomeOrientationModal
        visible={guidance.shouldShowWelcome}
        userName={user?.full_name}
        role="worker"
        onGetStarted={() => {
          guidance.dismissWelcome();
          guidance.startTour('worker_welcome_tour');
        }}
        onExploreOnMyOwn={guidance.dismissWelcome}
      />

      {/* Interactive Guided Tour */}
      <InteractiveFeatureTour
        visible={Boolean(guidance.activeTour)}
        step={guidance.activeTourStep}
        stepIndex={guidance.activeStepIndex}
        totalSteps={guidance.totalSteps}
        onNext={guidance.nextTourStep}
        onPrev={guidance.prevTourStep}
        onSkip={guidance.skipTour}
        tourTitle={guidance.activeTour?.title}
      />

      {/* Official Partner Digital ID Card Modal */}
      <PartnersIdCardModal
        visible={idCardVisible}
        onClose={() => setIdCardVisible(false)}
        Partners={{
          id: user?.id || '',
          full_name: dashboardData?.worker?.full_name || user?.full_name || 'Volo Partner',
          phone: dashboardData?.worker?.phone || user?.phone || '',
          worker_id_code: dashboardData?.worker?.worker_id_code || dashboardData?.worker_id_code || null,
          service_categories: [],
          skills: dashboardData?.worker?.skills || [],
          photo_url: avatarUrl,
          rating: stats.rating,
          kyc_status: dashboardData?.kycStatus
        }}
      />
    </SafeAreaView>
  );
}
