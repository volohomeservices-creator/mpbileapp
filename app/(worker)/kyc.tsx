import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Image,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useAuthStore } from '@/features/auth/authStore';
import {
  getKycDetails,
  uploadKycDocument,
  saveKycBankDetails,
  KycDocument,
  KycState,
} from '@/api/kyc';

type DocType =
  | 'AADHAAR_FRONT'
  | 'AADHAAR_BACK'
  | 'PAN_CARD'
  | 'SELFIE_VERIFICATION'
  | 'PROFILE_PHOTO'
  | 'EXPERIENCE_CERTIFICATE'
  | 'EXPERIENCE_CERTIFICATE_1'
  | 'EXPERIENCE_CERTIFICATE_2'
  | 'EXPERIENCE_CERTIFICATE_3'
  | 'CERTIFICATE';

const IDENTITY_DOC_CONFIGS: Array<{
  type: DocType;
  title: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
  isCameraPreferred?: boolean;
}> = [
    {
      type: 'AADHAAR_FRONT',
      title: 'Aadhaar Card (Front)',
      description: 'Front side showing your name, photo, and Aadhaar number.',
      icon: 'card-outline',
    },
    {
      type: 'AADHAAR_BACK',
      title: 'Aadhaar Card (Back)',
      description: 'Back side showing your address and QR code.',
      icon: 'card-outline',
    },
    {
      type: 'PAN_CARD',
      title: 'PAN Card',
      description: 'Clear photo of PAN card with visible PAN number & name.',
      icon: 'document-text-outline',
    },
    {
      type: 'SELFIE_VERIFICATION',
      title: 'Live Selfie / Portrait',
      description: 'Take a clear, well-lit photo of your face without sunglasses.',
      icon: 'camera-outline',
      isCameraPreferred: true,
    },
  ];

const CERTIFICATE_CONFIGS: Array<{
  type: DocType;
  title: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
  isMandatory: boolean;
}> = [
    {
      type: 'EXPERIENCE_CERTIFICATE_1',
      title: 'Certificate 1 (Primary)',
      description: 'Trade diploma, ITI license, or primary work experience certificate.',
      icon: 'ribbon-outline',
      isMandatory: true,
    },
    {
      type: 'EXPERIENCE_CERTIFICATE_2',
      title: 'Certificate 2 (Additional)',
      description: 'Optional: Secondary skill certification, previous employment letter.',
      icon: 'ribbon-outline',
      isMandatory: false,
    },
    {
      type: 'EXPERIENCE_CERTIFICATE_3',
      title: 'Certificate 3 (Specialization)',
      description: 'Optional: Specialized trade license, safety training, or course completion.',
      icon: 'ribbon-outline',
      isMandatory: false,
    },
  ];

export default function PartnersKycScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuthStore();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingType, setUploadingType] = useState<DocType | null>(null);

  // KYC data
  const [kycState, setKycState] = useState<KycState | null>(null);
  const [documents, setDocuments] = useState<KycDocument[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string; skills?: string[] }>>([]);
  const [selectedTrade, setSelectedTrade] = useState<string>('');
  const [selectedSubSkills, setSelectedSubSkills] = useState<string[]>([]);

  // Bank & Personal fields
  const [fullName, setFullName] = useState('');
  const [dob, setDob] = useState('');
  const [bankAccountName, setBankAccountName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [confirmAccountNumber, setConfirmAccountNumber] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');

  const loadKyc = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const data = await getKycDetails();
      setDocuments(data.documents || []);
      setKycState(data.kycState);

      // When refreshing after a single document upload, preserve unsaved form fields & scroll state
      if (silent) return;

      // Deduplicate categories and strictly preserve active catalog with admin skills
      const rawCategories = data.categories || [];
      const seenNames = new Set<string>();
      const cleanCategories: Array<{ id: string; name: string; skills: string[] }> = [];
      rawCategories.forEach((c) => {
        const norm = (c.name || '').trim().toLowerCase();
        if (norm && !seenNames.has(norm)) {
          seenNames.add(norm);
          cleanCategories.push({
            id: c.id,
            name: c.name.trim(),
            skills: Array.isArray(c.skills) ? c.skills : []
          });
        }
      });
      setCategories(cleanCategories);

      // Enforce single primary trade and load specialist sub-skills
      const savedSkills: string[] = Array.isArray(data.skills) ? data.skills : [];
      if (savedSkills.length > 0) {
        const matchedCat = cleanCategories.find((c) =>
          savedSkills.some((s) => s.toLowerCase() === c.name.toLowerCase() || c.name.toLowerCase().includes(s.toLowerCase()))
        );
        if (matchedCat) {
          setSelectedTrade(matchedCat.name);
          const subs = savedSkills.filter((s) => s.toLowerCase() !== matchedCat.name.toLowerCase());
          setSelectedSubSkills(subs.length > 0 ? subs : (matchedCat.skills || []));
        } else {
          setSelectedTrade(savedSkills[0]);
          setSelectedSubSkills(savedSkills.slice(1));
        }
      }

      if (data.bankDetails) {
        setFullName(data.bankDetails.full_name || user?.full_name || '');
        const rawDob = String(data.bankDetails.dob || '').trim();
        const isoMatch = rawDob.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        setDob(isoMatch ? `${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}` : rawDob);
        setBankAccountName(data.bankDetails.bank_account_name || '');
        setBankAccountNumber(data.bankDetails.bank_account_number || '');
        setConfirmAccountNumber(data.bankDetails.bank_account_number || '');
        setBankIfsc(data.bankDetails.bank_ifsc || '');
      } else if (user?.full_name) {
        setFullName(user.full_name);
      }
    } catch (err: any) {
      console.error('[KYC Screen] Failed to fetch KYC details:', err);
      Alert.alert('Error', err?.response?.data?.error || 'Failed to load KYC information.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadKyc();
  }, []);

  const getDocStatus = (type: DocType): KycDocument | undefined => {
    if (type === 'EXPERIENCE_CERTIFICATE_1') {
      return (
        documents.find((d) => d.document_type === 'EXPERIENCE_CERTIFICATE_1') ||
        documents.find((d) => d.document_type === 'EXPERIENCE_CERTIFICATE') ||
        documents.find((d) => d.document_type === 'CERTIFICATE')
      );
    }
    return documents.find((d) => d.document_type === type);
  };

  const handleCaptureImage = async (type: DocType) => {
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (perm.status !== ImagePicker.PermissionStatus.GRANTED) {
        Alert.alert(
          'Camera Permission Required',
          'VOLO needs camera access to capture identity documents for KYC verification.'
        );
        return;
      }

      const isSelfie = type === 'SELFIE_VERIFICATION';
      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: isSelfie ? [1, 1] : [4, 3],
        quality: 0.8,
        cameraType: isSelfie ? ImagePicker.CameraType.front : ImagePicker.CameraType.back,
      });

      if (!result.canceled && result.assets && result.assets[0]?.uri) {
        await executeUpload(type, result.assets[0].uri);
      }
    } catch (err: any) {
      Alert.alert('Camera Error', err?.message || 'Could not launch camera.');
    }
  };

  const handlePickFromGallery = async (type: DocType) => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (perm.status !== ImagePicker.PermissionStatus.GRANTED) {
        Alert.alert(
          'Photos Permission Required',
          'VOLO needs photo gallery access to select your KYC documents.'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        allowsEditing: true,
        quality: 0.8,
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
      });

      if (!result.canceled && result.assets && result.assets[0]?.uri) {
        await executeUpload(type, result.assets[0].uri);
      }
    } catch (err: any) {
      Alert.alert('Gallery Error', err?.message || 'Could not pick photo from gallery.');
    }
  };

  const executeUpload = async (type: DocType, uri: string) => {
    if (!user?.id) {
      Alert.alert('Authentication Error', 'Please log in again to upload documents.');
      return;
    }

    setUploadingType(type);
    try {
      const res = await uploadKycDocument(user.id, type, uri);
      if (res.success) {
        Alert.alert('Upload Successful', `${type.replace(/_/g, ' ')} has been uploaded.`);
        await loadKyc(true);
      } else {
        Alert.alert('Upload Failed', res.message || 'Could not register document.');
      }
    } catch (err: any) {
      const errorMsg = err?.response?.status === 404
        ? err.config?.url === '/api/upload'
          ? 'Document storage is unavailable. Please try again later.'
          : 'The file was sent, but KYC registration is unavailable. Check your KYC status before uploading again.'
        : err?.response?.data?.error || err?.message || 'Document upload failed. Please try again.';
      Alert.alert('Upload Error', errorMsg);
    } finally {
      setUploadingType(null);
    }
  };

  const selectTrade = (tradeName: string) => {
    setSelectedTrade(tradeName);
    const cat = categories.find((c) => c.name === tradeName);
    setSelectedSubSkills(cat?.skills || []);
  };

  const toggleSubSkill = (skill: string) => {
    setSelectedSubSkills((prev) =>
      prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]
    );
  };

  const handleSaveAndSubmit = async () => {
    // Basic validation
    if (!fullName.trim()) {
      Alert.alert('Full Name Required', 'Please enter your full legal name as shown on your ID.');
      return;
    }

    const dobMatch = dob.trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (!dobMatch) {
      Alert.alert(
        'Date of Birth Required',
        'Please enter your date of birth in DD-MM-YYYY format (e.g. 24-08-1995).'
      );
      return;
    }
    const [, ddStr, mmStr, yyyyStr] = dobMatch;
    const dd = Number(ddStr);
    const mm = Number(mmStr);
    const yyyy = Number(yyyyStr);
    const parsedDate = new Date(yyyy, mm - 1, dd);
    if (
      mm < 1 ||
      mm > 12 ||
      dd < 1 ||
      dd > 31 ||
      yyyy < 1930 ||
      yyyy > new Date().getFullYear() - 18 ||
      parsedDate.getFullYear() !== yyyy ||
      parsedDate.getMonth() !== mm - 1 ||
      parsedDate.getDate() !== dd
    ) {
      Alert.alert(
        'Invalid Date of Birth',
        'Please enter a valid DD-MM-YYYY date of birth (Partners must be 18+ years old).'
      );
      return;
    }
    const isoDob = `${yyyyStr}-${mmStr}-${ddStr}`;

    if (!bankAccountName.trim()) {
      Alert.alert('Bank Account Name Required', 'Please enter the name on your bank account.');
      return;
    }

    if (!bankAccountNumber.trim()) {
      Alert.alert('Bank Account Number Required', 'Please enter your bank account number.');
      return;
    }

    if (bankAccountNumber.trim() !== confirmAccountNumber.trim()) {
      Alert.alert('Account Number Mismatch', 'Bank account numbers do not match. Please verify.');
      return;
    }

    const cleanIfsc = bankIfsc.trim().toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc)) {
      Alert.alert(
        'Valid IFSC Required',
        'IFSC must be 11 characters (XXXX0YYYYYY): 4 letters (bank code), 0 in the 5th position, and 6 alphanumeric characters (branch code), e.g. HDFC0001234.'
      );
      return;
    }

    if (!selectedTrade) {
      Alert.alert('Select Service Trade', 'Please select 1 primary service trade you provide.');
      return;
    }

    // Check mandatory documents (Aadhaar Front, Aadhaar Back, PAN Card, Selfie, Certificate 1)
    const hasAadhaarFront = !!getDocStatus('AADHAAR_FRONT');
    const hasAadhaarBack = !!getDocStatus('AADHAAR_BACK');
    const hasPan = !!getDocStatus('PAN_CARD');
    const hasSelfie = !!getDocStatus('SELFIE_VERIFICATION');
    const hasCert1 = !!getDocStatus('EXPERIENCE_CERTIFICATE_1');

    const missingList: string[] = [];
    if (!hasAadhaarFront) missingList.push('Aadhaar Card (Front)');
    if (!hasAadhaarBack) missingList.push('Aadhaar Card (Back)');
    if (!hasPan) missingList.push('PAN Card');
    if (!hasSelfie) missingList.push('Live Selfie / Portrait');
    if (!hasCert1) missingList.push('Experience Certificate 1 (Mandatory)');

    if (missingList.length > 0) {
      Alert.alert(
        'Mandatory Documents Required',
        `Please upload all required identity and certificate documents before submitting:\n\n• ${missingList.join('\n• ')}`
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await saveKycBankDetails({
        full_name: fullName.trim(),
        dob: isoDob,
        bank_account_name: bankAccountName.trim(),
        bank_account_number: bankAccountNumber.trim(),
        bank_ifsc: bankIfsc.trim().toUpperCase(),
        skills: [selectedTrade, ...selectedSubSkills],
      });

      if (res.success) {
        Alert.alert(
          'KYC Submitted Successfully',
          'Your documents and bank details have been submitted for verification. The VOLO team will review and approve your profile within 24 hours.',
          [
            {
              text: 'Go to Home',
              onPress: () => router.replace('/(worker)/home'),
            },
          ]
        );
        await loadKyc();
      } else {
        Alert.alert('Submission Error', res.message || 'Failed to submit KYC details.');
      }
    } catch (err: any) {
      const msg = err?.response?.data?.error || err?.message || 'Failed to save KYC details.';
      Alert.alert('Error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const isApproved = kycState?.overall_status === 'APPROVED';
  const isRejected = kycState?.overall_status === 'REJECTED';
  const hasAadhaarFront = !!getDocStatus('AADHAAR_FRONT');
  const hasAadhaarBack = !!getDocStatus('AADHAAR_BACK');
  const hasPan = !!getDocStatus('PAN_CARD');
  const hasSelfie = !!getDocStatus('SELFIE_VERIFICATION');
  const hasCert1 = !!getDocStatus('EXPERIENCE_CERTIFICATE_1');

  const mandatoryUploadedCount =
    (hasAadhaarFront ? 1 : 0) +
    (hasAadhaarBack ? 1 : 0) +
    (hasPan ? 1 : 0) +
    (hasSelfie ? 1 : 0) +
    (hasCert1 ? 1 : 0);

  const isPendingReview =
    kycState?.overall_status === 'PENDING' && mandatoryUploadedCount >= 5;

  if (loading) {
    return (
      <SafeAreaView className="flex-1 bg-white items-center justify-center p-6">
        <ActivityIndicator size="large" color="#3C01A7" />
        <Text className="text-slate-500 text-xs font-bold mt-4 uppercase tracking-wider">
          Loading KYC Verification…
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-[#F8FAFC]">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        {/* Header */}
        <View className="bg-white border-b border-slate-200 px-4 py-3.5 flex-row flex-wrap gap-2 items-center justify-between shadow-xs">
          <View className="flex-row items-center gap-3 shrink">
            <TouchableOpacity
              onPress={() => {
                if (router.canGoBack()) {
                  router.back();
                } else {
                  router.replace('/(worker)/home');
                }
              }}
              activeOpacity={0.7}
              className="w-9 h-9 rounded-xl bg-slate-100 items-center justify-center border border-slate-200"
            >
              <Ionicons name="arrow-back" size={20} color="#1E1535" />
            </TouchableOpacity>
            <View className="shrink">
              <Text className="text-[#1E1535] text-lg font-black tracking-tight">
                KYC & Verification
              </Text>
              <Text className="text-slate-500 text-[10px] font-bold uppercase tracking-wider">
                Volo Partner Onboarding
              </Text>
            </View>
          </View>

          {/* Overall Status Badge */}
          <View
            className={`px-3 py-1.5 rounded-full flex-row items-center gap-1.5 ${isApproved
                ? 'bg-emerald-50 border border-emerald-200'
                : isRejected
                  ? 'bg-rose-50 border border-rose-200'
                  : isPendingReview
                    ? 'bg-amber-50 border border-amber-200'
                    : 'bg-purple-50 border border-purple-200'
              }`}
          >
            <View
              className={`w-2 h-2 rounded-full ${isApproved
                  ? 'bg-emerald-500'
                  : isRejected
                    ? 'bg-rose-500'
                    : isPendingReview
                      ? 'bg-amber-500'
                      : 'bg-purple-600'
                }`}
            />
            <Text
              className={`text-[10px] font-black tracking-wider uppercase ${isApproved
                  ? 'text-emerald-700'
                  : isRejected
                    ? 'text-rose-700'
                    : isPendingReview
                      ? 'text-amber-700'
                      : 'text-purple-700'
                }`}
            >
              {kycState?.overall_status || 'INCOMPLETE'}
            </Text>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: Math.max(insets.bottom, 16) + 90 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Status Message Banner */}
          {isApproved ? (
            <View className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 mb-5 flex-row items-start gap-3">
              <View className="w-10 h-10 rounded-xl bg-emerald-100 items-center justify-center shrink-0">
                <Ionicons name="shield-checkmark" size={24} color="#059669" />
              </View>
              <View className="flex-1">
                <Text className="text-emerald-900 font-extrabold text-sm">
                  Profile Verified & Active!
                </Text>
                <Text className="text-emerald-700 text-xs mt-1 leading-relaxed">
                  Your identity documents and bank account have been approved by the VOLO team. You
                  can toggle your status to <Text className="font-bold">Online</Text> on the
                  dashboard to accept jobs.
                </Text>
                <TouchableOpacity
                  onPress={() => router.replace('/(worker)/home')}
                  activeOpacity={0.8}
                  className="mt-3 bg-emerald-600 self-start px-4 py-2 rounded-xl"
                >
                  <Text className="text-white text-xs font-black uppercase tracking-wider">
                    Go to Dashboard &gt;
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : isRejected ? (
            <View className="bg-rose-50 border border-rose-200 rounded-2xl p-4 mb-5 flex-row items-start gap-3">
              <View className="w-10 h-10 rounded-xl bg-rose-100 items-center justify-center shrink-0">
                <Ionicons name="alert-circle" size={24} color="#E11D48" />
              </View>
              <View className="flex-1">
                <Text className="text-rose-900 font-extrabold text-sm">
                  KYC Verification Rejected
                </Text>
                <Text className="text-rose-700 text-xs mt-1 leading-relaxed">
                  Reason: {kycState?.remarks || 'Documents were blurry or invalid.'}
                </Text>
                <Text className="text-rose-800 text-[11px] font-semibold mt-1">
                  Please re-upload clear photos of the rejected documents below and resubmit.
                </Text>
              </View>
            </View>
          ) : isPendingReview ? (
            <View className="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-5 flex-row items-start gap-3">
              <View className="w-10 h-10 rounded-xl bg-amber-100 items-center justify-center shrink-0">
                <Ionicons name="time" size={24} color="#D97706" />
              </View>
              <View className="flex-1">
                <Text className="text-amber-900 font-extrabold text-sm">
                  Verification in Progress
                </Text>
                <Text className="text-amber-800 text-xs mt-1 leading-relaxed">
                  All documents have been submitted and are under review by our operations team.
                  Verification is typically completed within 24 hours.
                </Text>
              </View>
            </View>
          ) : (
            <View className="bg-purple-50 border border-purple-200 rounded-2xl p-4 mb-5 flex-row items-start gap-3">
              <View className="w-10 h-10 rounded-xl bg-purple-100 items-center justify-center shrink-0">
                <Ionicons name="information-circle" size={24} color="#7C3AED" />
              </View>
              <View className="flex-1">
                <Text className="text-purple-900 font-extrabold text-sm">
                  Action Required: Complete KYC
                </Text>
                <Text className="text-purple-800 text-xs mt-1 leading-relaxed">
                  To start receiving customer bookings and payouts, you must upload your Aadhaar,
                  PAN card, live selfie, and bank details.
                </Text>
                <View className="mt-2.5 bg-purple-200/60 rounded-full h-2 w-full overflow-hidden">
                  <View
                    className="bg-purple-600 h-full rounded-full"
                    style={{ width: `${Math.min(100, (mandatoryUploadedCount / 5) * 100)}%` }}
                  />
                </View>
                <Text className="text-purple-900 text-[10px] font-bold mt-1 text-right">
                  {mandatoryUploadedCount}/5 Required Documents Uploaded
                </Text>
              </View>
            </View>
          )}

          {/* ================= SECTION 1: IDENTITY DOCUMENTS ================= */}
          <View className="mb-6">
            <View className="gap-1 mb-3">
              <Text className="text-slate-800 text-sm font-black uppercase tracking-wider">
                1. Identity Verification Documents
              </Text>
              <Text className="text-slate-500 text-xs font-bold">
                Aadhaar, PAN & Selfie
              </Text>
            </View>

            <View className="gap-3">
              {IDENTITY_DOC_CONFIGS.map((docConfig) => {
                const doc = getDocStatus(docConfig.type);
                const isUploading = uploadingType === docConfig.type;
                const isDocApproved = doc?.status === 'APPROVED';

                return (
                  <View
                    key={docConfig.type}
                    className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs"
                  >
                    <View className="items-start gap-3">
                      <View className="flex-row items-start gap-3 w-full pr-2">
                        <View className="w-10 h-10 rounded-xl bg-slate-100 items-center justify-center border border-slate-200 shrink-0">
                          <Ionicons name={docConfig.icon} size={20} color="#3C01A7" />
                        </View>
                        <View className="flex-1">
                          <View className="flex-row items-center gap-1.5 flex-wrap">
                            <Text className="text-slate-900 font-extrabold text-sm shrink">
                              {docConfig.title}
                            </Text>
                            <View className="bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">
                              <Text className="text-rose-600 text-[9px] font-black uppercase">
                                Mandatory *
                              </Text>
                            </View>
                          </View>
                          <Text className="text-slate-500 text-xs mt-0.5 leading-snug">
                            {docConfig.description}
                          </Text>
                        </View>
                      </View>

                      {/* Status indicator */}
                      <View
                        className={`px-2.5 py-1 rounded-full flex-row items-center gap-1 ${doc?.status === 'APPROVED'
                            ? 'bg-emerald-50 border border-emerald-200'
                            : doc?.status === 'REJECTED'
                              ? 'bg-rose-50 border border-rose-200'
                              : doc
                                ? 'bg-amber-50 border border-amber-200'
                                : 'bg-slate-100 border border-slate-200'
                          }`}
                      >
                        <Ionicons
                          name={
                            doc?.status === 'APPROVED'
                              ? 'checkmark-circle'
                              : doc?.status === 'REJECTED'
                                ? 'close-circle'
                                : doc
                                  ? 'time'
                                  : 'cloud-upload-outline'
                          }
                          size={12}
                          color={
                            doc?.status === 'APPROVED'
                              ? '#059669'
                              : doc?.status === 'REJECTED'
                                ? '#E11D48'
                                : doc
                                  ? '#D97706'
                                  : '#64748B'
                          }
                        />
                        <Text
                          className={`text-[9px] font-black uppercase tracking-wider ${doc?.status === 'APPROVED'
                              ? 'text-emerald-700'
                              : doc?.status === 'REJECTED'
                                ? 'text-rose-700'
                                : doc
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                            }`}
                        >
                          {doc?.status || 'NOT UPLOADED'}
                        </Text>
                      </View>
                    </View>

                    {/* Thumbnail preview if available */}
                    {doc?.signedUrl && (
                      <View className="mt-3 pt-3 border-t border-slate-100 flex-row items-center gap-3">
                        <Image
                          source={{ uri: doc.signedUrl }}
                          className="w-16 h-12 rounded-lg bg-slate-100 border border-slate-200"
                          resizeMode="cover"
                        />
                        <View className="flex-1">
                          <Text className="text-slate-800 text-xs font-bold">
                            File Uploaded
                          </Text>
                          <Text className="text-slate-400 text-[10px]">
                            {doc.uploaded_at
                              ? new Date(doc.uploaded_at).toLocaleDateString()
                              : 'Uploaded'}
                          </Text>
                        </View>
                      </View>
                    )}

                    {/* Upload Buttons */}
                    {!isDocApproved && (
                      <View className="mt-3.5 pt-3 border-t border-slate-100">
                        {docConfig.type === 'SELFIE_VERIFICATION' ? (
                          <TouchableOpacity
                            onPress={() => handleCaptureImage(docConfig.type)}
                            disabled={isUploading}
                            activeOpacity={0.8}
                            className="w-full bg-[#3C01A7] py-3 rounded-xl flex-row items-center justify-center gap-2 shadow-2xs"
                          >
                            {isUploading ? (
                              <ActivityIndicator size="small" color="#FFFFFF" />
                            ) : (
                              <>
                                <Ionicons name="camera" size={17} color="#FFFFFF" />
                                <Text className="text-white text-xs font-black uppercase tracking-wider">
                                  {doc ? 'Retake Live Selfie (Front Camera)' : 'Open Camera & Take Live Selfie'}
                                </Text>
                              </>
                            )}
                          </TouchableOpacity>
                        ) : (
                          <View className="flex-row items-center gap-2">
                            <TouchableOpacity
                              onPress={() => handleCaptureImage(docConfig.type)}
                              disabled={isUploading}
                              activeOpacity={0.8}
                              className="flex-1 bg-[#3C01A7] py-2.5 rounded-xl flex-row items-center justify-center gap-1.5 shadow-2xs"
                            >
                              {isUploading ? (
                                <ActivityIndicator size="small" color="#FFFFFF" />
                              ) : (
                                <>
                                  <Ionicons name="camera" size={15} color="#FFFFFF" />
                                  <Text className="text-white text-xs font-black uppercase tracking-wider">
                                    Camera
                                  </Text>
                                </>
                              )}
                            </TouchableOpacity>

                            <TouchableOpacity
                              onPress={() => handlePickFromGallery(docConfig.type)}
                              disabled={isUploading}
                              activeOpacity={0.8}
                              className="flex-1 bg-slate-100 border border-slate-200 py-2.5 rounded-xl flex-row items-center justify-center gap-1.5"
                            >
                              <Ionicons name="images" size={15} color="#334155" />
                              <Text className="text-slate-700 text-xs font-bold uppercase tracking-wider shrink text-center">
                                Gallery
                              </Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          </View>

          {/* ================= SECTION 2: EXPERIENCE CERTIFICATES (3 SLOTS) ================= */}
          <View className="mb-6">
            <View className="flex-row items-center justify-between mb-3">
              <View>
                <Text className="text-slate-800 text-sm font-black uppercase tracking-wider">
                  2. Experience & Certificates
                </Text>
                <Text className="text-slate-500 text-[11px] mt-0.5">
                  Upload up to 3 trade certificate photos (under 100KB fast upload)
                </Text>
              </View>
              <View className="bg-purple-100 px-2 py-0.5 rounded-md">
                <Text className="text-purple-900 text-[10px] font-extrabold uppercase">
                  3 Images
                </Text>
              </View>
            </View>

            <View className="gap-3">
              {CERTIFICATE_CONFIGS.map((certConfig) => {
                const doc = getDocStatus(certConfig.type);
                const isUploading = uploadingType === certConfig.type;
                const isDocApproved = doc?.status === 'APPROVED';

                return (
                  <View
                    key={certConfig.type}
                    className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs"
                  >
                    <View className="items-start gap-3">
                      <View className="flex-row items-start gap-3 w-full pr-2">
                        <View className="w-10 h-10 rounded-xl bg-purple-50 items-center justify-center border border-purple-200 shrink-0">
                          <Ionicons name={certConfig.icon} size={20} color="#7C3AED" />
                        </View>
                        <View className="flex-1">
                          <View className="flex-row items-center gap-1.5 flex-wrap">
                            <Text className="text-slate-900 font-extrabold text-sm shrink">
                              {certConfig.title}
                            </Text>
                            <View
                              className={`px-1.5 py-0.5 rounded border ${certConfig.isMandatory
                                  ? 'bg-rose-50 border-rose-200'
                                  : 'bg-slate-100 border-slate-200'
                                }`}
                            >
                              <Text
                                className={`text-[9px] font-black uppercase ${certConfig.isMandatory ? 'text-rose-600' : 'text-slate-600'
                                  }`}
                              >
                                {certConfig.isMandatory ? 'Mandatory *' : 'Optional'}
                              </Text>
                            </View>
                          </View>
                          <Text className="text-slate-500 text-xs mt-0.5 leading-snug">
                            {certConfig.description}
                          </Text>
                        </View>
                      </View>

                      {/* Status indicator */}
                      <View
                        className={`px-2.5 py-1 rounded-full flex-row items-center gap-1 ${doc?.status === 'APPROVED'
                            ? 'bg-emerald-50 border border-emerald-200'
                            : doc?.status === 'REJECTED'
                              ? 'bg-rose-50 border border-rose-200'
                              : doc
                                ? 'bg-amber-50 border border-amber-200'
                                : 'bg-slate-100 border border-slate-200'
                          }`}
                      >
                        <Ionicons
                          name={
                            doc?.status === 'APPROVED'
                              ? 'checkmark-circle'
                              : doc?.status === 'REJECTED'
                                ? 'close-circle'
                                : doc
                                  ? 'time'
                                  : 'cloud-upload-outline'
                          }
                          size={12}
                          color={
                            doc?.status === 'APPROVED'
                              ? '#059669'
                              : doc?.status === 'REJECTED'
                                ? '#E11D48'
                                : doc
                                  ? '#D97706'
                                  : '#64748B'
                          }
                        />
                        <Text
                          className={`text-[9px] font-black uppercase tracking-wider ${doc?.status === 'APPROVED'
                              ? 'text-emerald-700'
                              : doc?.status === 'REJECTED'
                                ? 'text-rose-700'
                                : doc
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                            }`}
                        >
                          {doc?.status || 'NOT UPLOADED'}
                        </Text>
                      </View>
                    </View>

                    {/* Thumbnail preview if available */}
                    {doc?.signedUrl && (
                      <View className="mt-3 pt-3 border-t border-slate-100 flex-row items-center gap-3">
                        <Image
                          source={{ uri: doc.signedUrl }}
                          className="w-16 h-12 rounded-lg bg-slate-100 border border-slate-200"
                          resizeMode="cover"
                        />
                        <View className="flex-1">
                          <Text className="text-slate-800 text-xs font-bold">
                            Certificate Uploaded
                          </Text>
                          <Text className="text-slate-400 text-[10px]">
                            {doc.uploaded_at
                              ? new Date(doc.uploaded_at).toLocaleDateString()
                              : 'Uploaded'}
                          </Text>
                        </View>
                      </View>
                    )}

                    {/* Fast Upload Buttons */}
                    {!isDocApproved && (
                      <View className="mt-3.5 pt-3 border-t border-slate-100">
                        <View className="flex-row items-center gap-2">
                          <TouchableOpacity
                            onPress={() => handleCaptureImage(certConfig.type)}
                            disabled={isUploading}
                            activeOpacity={0.8}
                            className="flex-1 bg-[#3C01A7] py-2.5 rounded-xl flex-row items-center justify-center gap-1.5 shadow-2xs"
                          >
                            {isUploading ? (
                              <ActivityIndicator size="small" color="#FFFFFF" />
                            ) : (
                              <>
                                <Ionicons name="camera" size={15} color="#FFFFFF" />
                                <Text className="text-white text-xs font-black uppercase tracking-wider">
                                  Camera
                                </Text>
                              </>
                            )}
                          </TouchableOpacity>

                          <TouchableOpacity
                            onPress={() => handlePickFromGallery(certConfig.type)}
                            disabled={isUploading}
                            activeOpacity={0.8}
                            className="flex-1 bg-slate-100 border border-slate-200 py-2.5 rounded-xl flex-row items-center justify-center gap-1.5"
                          >
                            <Ionicons name="images" size={15} color="#334155" />
                            <Text className="text-slate-700 text-xs font-bold uppercase tracking-wider shrink text-center">
                              Gallery
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          </View>

          {/* ================= SECTION 3: PERSONAL DETAILS ================= */}
          <View className="bg-white rounded-2xl border border-slate-200 p-4 mb-6 shadow-2xs">
            <Text className="text-slate-800 text-sm font-black uppercase tracking-wider mb-4">
              3. Personal Details
            </Text>

            <View className="gap-3.5">
              <View>
                <Text className="text-slate-600 text-xs font-bold mb-1.5 uppercase tracking-wider">
                  Full Name (As on ID) *
                </Text>
                <TextInput
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder="e.g. Ramesh Kumar"
                  placeholderTextColor="#94A3B8"
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-900 text-sm font-semibold focus:border-[#3C01A7] focus:bg-white"
                />
              </View>

              <View>
                <Text className="text-slate-600 text-xs font-bold mb-1.5 uppercase tracking-wider">
                  Date of Birth (DD-MM-YYYY) *
                </Text>
                <TextInput
                  value={dob}
                  onChangeText={(val) => {
                    const digits = val.replace(/\D/g, '').slice(0, 8);
                    let formatted = digits;
                    if (digits.length > 4) {
                      formatted = `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
                    } else if (digits.length > 2) {
                      formatted = `${digits.slice(0, 2)}-${digits.slice(2)}`;
                    }
                    setDob(formatted);
                  }}
                  placeholder="e.g. 24-08-1995"
                  placeholderTextColor="#94A3B8"
                  keyboardType="number-pad"
                  maxLength={10}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-900 text-sm font-semibold font-mono focus:border-[#3C01A7] focus:bg-white"
                />
              </View>
            </View>
          </View>

          {/* ================= SECTION 4: BANK DETAILS ================= */}
          <View className="bg-white rounded-2xl border border-slate-200 p-4 mb-6 shadow-2xs">
            <Text className="text-slate-800 text-sm font-black uppercase tracking-wider mb-1">
              4. Bank Account for Settlements
            </Text>
            <Text className="text-slate-400 text-xs mb-4">
              Direct bank transfers are credited every Monday for completed jobs.
            </Text>

            <View className="gap-3.5">
              <View>
                <Text className="text-slate-600 text-xs font-bold mb-1.5 uppercase tracking-wider">
                  Account Holder Name *
                </Text>
                <TextInput
                  value={bankAccountName}
                  onChangeText={setBankAccountName}
                  placeholder="e.g. Ramesh Kumar"
                  placeholderTextColor="#94A3B8"
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-900 text-sm font-semibold focus:border-[#3C01A7] focus:bg-white"
                />
              </View>

              <View>
                <Text className="text-slate-600 text-xs font-bold mb-1.5 uppercase tracking-wider">
                  Bank Account Number *
                </Text>
                <TextInput
                  value={bankAccountNumber}
                  onChangeText={setBankAccountNumber}
                  placeholder="Enter account number"
                  placeholderTextColor="#94A3B8"
                  keyboardType="number-pad"
                  secureTextEntry={false}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-900 text-sm font-semibold focus:border-[#3C01A7] focus:bg-white"
                />
              </View>

              <View>
                <Text className="text-slate-600 text-xs font-bold mb-1.5 uppercase tracking-wider">
                  Confirm Account Number *
                </Text>
                <TextInput
                  value={confirmAccountNumber}
                  onChangeText={setConfirmAccountNumber}
                  placeholder="Re-enter account number"
                  placeholderTextColor="#94A3B8"
                  keyboardType="number-pad"
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-900 text-sm font-semibold focus:border-[#3C01A7] focus:bg-white"
                />
              </View>

              <View>
                <Text className="text-slate-600 text-xs font-bold mb-1.5 uppercase tracking-wider">
                  Bank IFSC Code *
                </Text>
                <TextInput
                  value={bankIfsc}
                  onChangeText={(val) =>
                    setBankIfsc(val.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 11))
                  }
                  placeholder="e.g. HDFC0001234"
                  placeholderTextColor="#94A3B8"
                  maxLength={11}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-900 text-sm font-semibold font-mono focus:border-[#3C01A7] focus:bg-white"
                />
                {bankIfsc.length > 0 && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(bankIfsc) ? (
                  <Text className="text-rose-600 text-[11px] font-semibold mt-1">
                    {bankIfsc.length >= 5 && bankIfsc[4] !== '0'
                      ? '5th character must be 0 (zero), e.g. HDFC0001234.'
                      : 'Format: 4 letters + 0 + 6 alphanumeric chars (e.g. HDFC0001234).'}
                  </Text>
                ) : /^[A-Z]{4}0[A-Z0-9]{6}$/.test(bankIfsc) ? (
                  <Text className="text-emerald-600 text-[11px] font-bold mt-1">
                    ✓ Valid IFSC structure ({bankIfsc.slice(0, 4)} • Branch {bankIfsc.slice(5)})
                  </Text>
                ) : (
                  <Text className="text-slate-400 text-[11px] mt-1">
                    11 chars: 4-letter Bank Code + 0 + 6-char Branch Code
                  </Text>
                )}
              </View>
            </View>
          </View>

          {/* ================= SECTION 5: SERVICE TRADES ================= */}
          <View className="bg-white rounded-2xl border border-slate-200 p-4 mb-6 shadow-2xs">
            <View className="flex-row items-center justify-between mb-1">
              <Text className="text-slate-800 text-sm font-black uppercase tracking-wider shrink">
                5. Service Trade & Skills
              </Text>
              <View className="bg-[#3C01A7]/10 px-2.5 py-0.5 rounded-full border border-[#3C01A7]/20">
                <Text className="text-[10px] font-black text-[#3C01A7] uppercase tracking-wider">
                  Choose 1 Only
                </Text>
              </View>
            </View>
            <Text className="text-slate-400 text-xs mb-3.5">
              Select your primary service trade. Partners can only be registered for 1 category.
            </Text>

            <View className="flex-row flex-wrap gap-2">
              {categories.length > 0 ? (
                categories.map((cat) => {
                  const isSelected = selectedTrade === cat.name;
                  return (
                    <TouchableOpacity
                      key={cat.id}
                      onPress={() => selectTrade(cat.name)}
                      activeOpacity={0.8}
                      className={`px-3.5 py-2.5 rounded-xl border flex-row items-center gap-2 ${isSelected
                          ? 'bg-[#3C01A7] border-[#3C01A7] shadow-xs'
                          : 'bg-slate-50 border-slate-200'
                        }`}
                    >
                      <Ionicons
                        name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                        size={16}
                        color={isSelected ? '#FFFFFF' : '#64748B'}
                      />
                      <Text
                        className={`text-xs font-bold ${isSelected ? 'text-white' : 'text-slate-700'
                          }`}
                      >
                        {cat.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })
              ) : (
                <Text className="text-slate-400 text-xs">No service categories loaded.</Text>
              )}
            </View>

            {/* Quick list of 4–5 specific skill checkboxes under the selected main category */}
            {(() => {
              const activeCategory = categories.find((c) => c.name === selectedTrade);
              if (!activeCategory) return null;

              return (
                <View className="mt-4 bg-purple-50/70 border border-purple-200 rounded-2xl p-4">
                  <View className="flex-row items-center justify-between mb-2">
                    <View className="flex-row items-center gap-2">
                      <Ionicons name="build" size={16} color="#3C01A7" />
                      <Text className="text-xs font-black text-slate-900 shrink">
                        Specific Skills in {activeCategory.name}
                      </Text>
                    </View>
                    <View className="bg-white px-2 py-0.5 rounded-full border border-purple-200">
                      <Text className="text-[10px] font-black text-[#3C01A7]">
                        {selectedSubSkills.length} of {activeCategory.skills?.length || 0}
                      </Text>
                    </View>
                  </View>
                  <Text className="text-slate-500 text-[11px] mb-3">
                    Check the specific tasks you handle (managed via Admin Dashboard):
                  </Text>

                  {activeCategory.skills && activeCategory.skills.length > 0 ? (
                    <View className="gap-2">
                      {activeCategory.skills.map((skill) => {
                        const isSkillChecked = selectedSubSkills.includes(skill);
                        return (
                          <TouchableOpacity
                            key={skill}
                            onPress={() => toggleSubSkill(skill)}
                            activeOpacity={0.7}
                            className={`p-3 rounded-xl border flex-row items-center justify-between ${isSkillChecked
                                ? 'bg-[#3C01A7] border-[#3C01A7]'
                                : 'bg-white border-slate-200'
                              }`}
                          >
                            <View className="flex-row items-center gap-2.5 flex-1 pr-2">
                              <Ionicons
                                name={isSkillChecked ? 'checkbox' : 'square-outline'}
                                size={18}
                                color={isSkillChecked ? '#FFFFFF' : '#94A3B8'}
                              />
                              <Text
                                className={`text-xs font-bold ${isSkillChecked ? 'text-white' : 'text-slate-800'
                                  }`}
                              >
                                {skill}
                              </Text>
                            </View>
                            {isSkillChecked && (
                              <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                            )}
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ) : (
                    <View className="bg-white p-3 rounded-xl border border-dashed border-slate-200">
                      <Text className="text-xs text-slate-500 text-center">
                        All standard services in this trade are assigned automatically.
                      </Text>
                    </View>
                  )}
                </View>
              );
            })()}
          </View>
        </ScrollView>

        {/* Sticky Submit Footer */}
        <View
          style={{ paddingBottom: Math.max(insets.bottom, 16) }}
          className="bg-white border-t border-slate-200 px-4 pt-3.5 shadow-2xl absolute bottom-0 left-0 right-0 z-50"
        >
          <TouchableOpacity
            onPress={handleSaveAndSubmit}
            disabled={submitting}
            activeOpacity={0.85}
            className="w-full bg-[#3C01A7] py-3.5 rounded-2xl flex-row items-center justify-center gap-2 shadow-md"
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <>
                <Ionicons name="shield-checkmark" size={18} color="#FFFFFF" />
                <Text className="text-white text-sm font-black uppercase tracking-wider">
                  {isApproved ? 'Update Profile & Bank Info' : 'Submit KYC for Verification'}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
