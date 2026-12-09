import { apiGet, apiPost, apiPatch } from '@/api/client';
import { Booking, JobListResponse } from '@volo/shared-types';

/** Get available / pending / upcoming / history jobs for the Partners. */
export const getAvailableJobs = (tab?: 'available' | 'upcoming' | 'history'): Promise<JobListResponse> =>
  apiGet('/api/Partners/jobs', { params: { tab: tab === 'history' ? 'history' : tab === 'upcoming' ? 'upcoming' : 'new' } });

/** Get the Partners's current active job. */
export const getCurrentJob = (): Promise<{ job: Booking | null }> =>
  apiGet<JobListResponse>('/api/Partners/jobs', { params: { tab: 'active' } }).then((res) => {
    const jobs = res.jobs || [];
    return { job: jobs[0] || null };
  });

/** Get a specific job by ID. */
export const getJobById = (id: string): Promise<{ job: Booking }> =>
  apiGet(`/api/Partners/jobs/${id}`);

/** Accept a job offer. */
export const acceptJob = (id: string): Promise<{ success: boolean }> =>
  apiPatch(`/api/Partners/jobs/${id}/status`, { status: 'ACCEPTED' });

/** Reject a job offer. */
export const rejectJob = (id: string, reason?: string): Promise<{ success: boolean }> =>
  apiPost(`/api/Partners/jobs/${id}/reject`, { reason });

/** Start journey (Partners transitions to ON_THE_WAY). */
export const startJourney = (id: string): Promise<{ success: boolean }> =>
  apiPatch(`/api/Partners/jobs/${id}/status`, { status: 'ON_THE_WAY' });

/** Mark arrived (Partners transitions to ARRIVED). */
export const markArrived = (id: string): Promise<{ success: boolean }> =>
  apiPatch(`/api/Partners/jobs/${id}/status`, { status: 'ARRIVED' });

/** Mark job as started (Partners arrived + OTP verified). */
export const startJob = (id: string, otp: string): Promise<{ success: boolean }> =>
  apiPost(`/api/Partners/jobs/${id}/verify-otp`, { otp });

/** Mark job as completed. */
export const completeJob = (id: string): Promise<{ success: boolean }> =>
  apiPatch(`/api/Partners/jobs/${id}/status`, { status: 'COMPLETED' });

/** Get Partners dashboard data. */
export const getPartnersDashboard = (): Promise<any> =>
  apiGet('/api/Partners/dashboard');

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
  apiGet('/api/Partners/manual-offers');

/** Accept a direct manual offer. */
export const acceptManualOffer = (offerId: string): Promise<{ success: boolean }> =>
  apiPost(`/api/Partners/manual-offers/${offerId}/accept`);

/** Reject a direct manual offer. */
export const rejectManualOffer = (offerId: string, reason = 'DECLINED_BY_Partners'): Promise<{ success: boolean }> =>
  apiPost(`/api/Partners/manual-offers/${offerId}/reject`, { reason });

let cachedPartnersBanners: { banners: any[] } | null = null;

export const getInitialCachedPartnersBanners = () => cachedPartnersBanners || undefined;

/** Get active Partners announcement banners and incentives. */
export const getPartnersBanners = async (): Promise<{ banners: any[] }> => {
  try {
    const res = await apiGet<{ banners: any[] }>('/api/Partners/banners?platform=mobile');
    if (res && Array.isArray(res.banners)) {
      cachedPartnersBanners = res;
    }
    return res;
  } catch (err) {
    if (cachedPartnersBanners) return cachedPartnersBanners;
    throw err;
  }
};

