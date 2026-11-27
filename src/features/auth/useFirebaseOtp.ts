import { useState } from 'react';
import { Platform } from 'react-native';
import { sendNativePhoneOtp } from '@/lib/firebase-native-auth';
import { monitor } from '@/lib/monitor';

/**
 * Hook wrapping Firebase OTP send behaviors.
 */
export function useFirebaseOtp() {
  const [loading, setLoading] = useState(false);
  const [confirmation, setConfirmation] = useState<any>(null);

  const sendOtp = async (phone: string) => {
    if (Platform.OS === 'web') {
      throw new Error('useFirebaseOtp is only supported on native platforms.');
    }
    setLoading(true);
    try {
      const result = await sendNativePhoneOtp(phone);
      setConfirmation(result);
      return result;
    } catch (error) {
      monitor.error('[Firebase OTP] Send error', error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  return { sendOtp, confirmation, loading };
}
