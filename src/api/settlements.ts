import { apiGet, apiPatch } from '@/api/client';
import { SettlementsResponse, SettlementLedger } from '@volo/shared-types';

/** Get Partners settlement history. */
export const getSettlements = (): Promise<SettlementsResponse> =>
  apiGet('/api/Partners/settlements');

/** Get Partners payouts list. */
export const getPayouts = (): Promise<any> =>
  apiGet('/api/Partners/payouts');

/** Get Partners registered bank account & UPI ID. */
export const getPartnersBankAccount = (): Promise<any> =>
  apiGet('/api/Partners/bank-accounts');

/** Quick update Partners UPI ID for zero-fee instant payouts. */
export const updatePartnersUpiId = (upiId: string): Promise<any> =>
  apiPatch('/api/Partners/bank-accounts', { upi_id: upiId });
