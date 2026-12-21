import { apiPost, apiPatch } from '@/api/client';
import { LocationUpdatePayload } from '@volo/shared-types';

/** Send Partners location update to the backend. */
export const pushPartnersLocation = (
  payload: LocationUpdatePayload
): Promise<{ success: boolean; activeBookingId?: string }> =>
  apiPost('/api/worker/location', payload);

/** Toggle/update Partners status. */
export const updatePartnersStatus = (data: {
  status: 'ONLINE' | 'OFFLINE' | 'VACATION';
  latitude: number | null;
  longitude: number | null;
}): Promise<{ success: boolean }> => apiPatch('/api/worker/status', data);
