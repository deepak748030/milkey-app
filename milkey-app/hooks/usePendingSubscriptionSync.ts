import { useEffect, useRef } from 'react';
import { userSubscriptionsApi, razorpayApi } from '@/lib/milkeyApi';
import { getAuthToken } from '@/lib/authStore';
import { useSubscriptionStore } from '@/lib/subscriptionStore';

/**
 * Hook to sync pending subscriptions on app startup.
 * This handles the case where user paid but closed the app before confirmation.
 * Recover confirmed Razorpay and ZapUPI payments independently after interruption.
 */
export function usePendingSubscriptionSync() {
    const syncedRef = useRef(false);

    useEffect(() => {
        const syncPendingSubscriptions = async () => {
            // Only sync once per app session
            if (syncedRef.current) return;

            try {
                const token = await getAuthToken();
                if (!token) return; // Not logged in

                syncedRef.current = true;

                // Recover Razorpay first: an unrelated ZapUPI timeout must not
                // prevent a confirmed Razorpay subscription from refreshing.
                const razorpay = await razorpayApi.syncPending();
                if (razorpay.success && razorpay.response?.synced.some(s => s.status === 'activated')) {
                    useSubscriptionStore.getState().clearCache();
                    await useSubscriptionStore.getState().fetchStatus();
                }
                const result = await userSubscriptionsApi.checkPending();
                if (result.success && result.response?.synced.some(s => s.status === 'activated')) {
                    useSubscriptionStore.getState().clearCache();
                    await useSubscriptionStore.getState().fetchStatus();
                }
            } catch (error) {
                // Silent fail - this is a background sync
            }
        };

        // Run sync after a short delay to not block app startup
        const timeout = setTimeout(syncPendingSubscriptions, 2000);

        return () => clearTimeout(timeout);
    }, []);
}
