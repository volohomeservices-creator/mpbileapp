import { stopJobAlarm } from '../features/notifications/jobAlarm';
import { Platform } from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';
import { apiClient, apiGet, apiPost, apiPatch } from '@/api/client';
import { Booking, JobListResponse } from '@volo/shared-types';

/** Get available / pending / upcoming / history jobs for the Partners. */
export const getAvailableJobs = (tab?: 'available' | 'upcoming' | 'history'): Promise<JobListResponse> =>
  apiGet('/api/worker/jobs', { params: { tab: tab === 'history' ? 'history' : tab === 'upcoming' ? 'upcoming' : 'new' } });

/** Get the Partners's current active job. */
export const getCurrentJob = (): Promise<{ job: Booking | null }> =>
  apiGet<JobListResponse>('/api/worker/jobs', { params: { tab: 'active' } }).then((res) => {
    const jobs = res.jobs || [];
    return { job: jobs[0] || null };
  });

/** Get a specific job by ID. */
export const getJobById = (id: string): Promise<{ job: Booking }> =>
  apiGet(`/api/worker/jobs/${id}`);

/** Accept a job offer. */
export const acceptJob = (id: string): Promise<{ success: boolean }> =>
  apiPatch<{ success: boolean }>(`/api/worker/jobs/${id}/status`, { status: 'ACCEPTED' }).then(result => {
    if (result.success) stopJobAlarm(id);
    return result;
  });

/** Reject a job offer. */
export const rejectJob = (id: string, reason?: string): Promise<{ success: boolean }> =>
  apiPost<{ success: boolean }>(`/api/worker/jobs/${id}/reject`, { reason }).then(result => {
    if (result.success) stopJobAlarm(id);
    return result;
  });

/** Start journey (Partners transitions to ON_THE_WAY). */
export const startJourney = (id: string): Promise<{ success: boolean }> =>
  apiPatch(`/api/worker/jobs/${id}/status`, { status: 'ON_THE_WAY' });

/** Mark arrived (Partners transitions to ARRIVED). */
export const markArrived = (id: string): Promise<{ success: boolean }> =>
  apiPatch(`/api/worker/jobs/${id}/status`, { status: 'ARRIVED' });

/** Mark job as started (Partners arrived + OTP verified). */
/** Start a job by verifying OTP and optionally attaching 1-5 before-work photo URLs. */
export const startJob = (
  id: string,
  otp: string,
  beforeImageUrls: string[] = []
): Promise<{ success: boolean }> =>
  apiPost(`/api/worker/jobs/${id}/verify-otp`, { otp, beforeImageUrls });

/** Mark job as completed. */
/** Compress and upload a single before/after work-proof photo to booking-images storage. */
export const uploadWorkProofPhoto = async (
  bookingId: string,
  fileUri: string,
  index: number,
  stage: 'before' | 'after' = 'after'
): Promise<string> => {
  let uploadUri = fileUri;
  let ext = 'webp';
  let mimeType = 'image/webp';

  try {
    const result = await ImageManipulator.manipulateAsync(
      fileUri,
      [{ resize: { width: 1280 } }],
      { compress: 0.65, format: ImageManipulator.SaveFormat.WEBP }
    );
    uploadUri = result.uri;
  } catch {
    try {
      const fallback = await ImageManipulator.manipulateAsync(
        fileUri,
        [{ resize: { width: 1280 } }],
        { compress: 0.6, format: ImageManipulator.SaveFormat.JPEG }
      );
      uploadUri = fallback.uri;
      ext = 'jpg';
      mimeType = 'image/jpeg';
    } catch {
      ext = 'jpg';
      mimeType = 'image/jpeg';
    }
  }

  const fileName = `${stage}_${Date.now()}_${index}.${ext}`;
  const path = `booking_${bookingId}/${fileName}`;
  const formData = new FormData();
  formData.append('bucket', 'booking-images');
  formData.append('path', path);

  if (Platform.OS === 'web') {
    const blobRes = await fetch(uploadUri);
    const blob = await blobRes.blob();
    formData.append('file', blob, fileName);
  } else {
    formData.append('file', {
      uri: Platform.OS === 'ios' ? uploadUri.replace('file://', '') : uploadUri,
      name: fileName,
      type: mimeType,
    } as any);
  }

  const res = await apiClient.post('/api/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });

  return res.data?.publicUrl || res.data?.path || path;
};

/** Mark a job as completed with 1-5 compressed proof photo URLs. */
export const completeJob = (
  id: string,
  imageUrls: string[],
  materialCost: number
): Promise<{ success: boolean }> =>
  apiPatch(`/api/worker/jobs/${id}/status`, {
    status: 'COMPLETED',
    materialCost,
    imageUrls,
    ...(imageUrls[0] ? { imageUrl: imageUrls[0] } : {}),
  });

/** Get Partners dashboard data. */
export const getPartnersDashboard = (): Promise<any> =>
  apiGet('/api/worker/dashboard');

export interface ManualOffer {
  id: string;
  status: string;
  notes: string | null;
  expiresAt: string;
  createdAt: string;
  bookingId: string;
  serviceName: string;
  addressLine: string;
  scheduledAt: string;
  distanceKm: number;
  estimatedEarnings: number;
}

/** Get manual targeted offers for Partners. */
export const getManualOffers = (): Promise<{ success: boolean; offers: ManualOffer[] }> =>
  apiGet('/api/worker/manual-offers');

/** Accept a direct manual offer. */
export const acceptManualOffer = (offerId: string): Promise<{ success: boolean }> =>
  apiPost(`/api/worker/manual-offers/${offerId}/accept`);

/** Reject a direct manual offer. */
export const rejectManualOffer = (offerId: string, reason = 'DECLINED_BY_Partners'): Promise<{ success: boolean }> =>
  apiPost(`/api/worker/manual-offers/${offerId}/reject`, { reason });

let cachedPartnersBanners: { banners: any[] } | null = null;

export const getInitialCachedPartnersBanners = () => cachedPartnersBanners || undefined;

/** Get active Partners announcement banners and incentives. */
export const getPartnersBanners = async (): Promise<{ banners: any[] }> => {
  try {
    const res = await apiGet<{ banners: any[] }>('/api/worker/banners?platform=mobile');
    if (res && Array.isArray(res.banners)) {
      cachedPartnersBanners = res;
    }
    return res;
  } catch (err) {
    if (cachedPartnersBanners) return cachedPartnersBanners;
    throw err;
  }
};

