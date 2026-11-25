import AsyncStorage from '@react-native-async-storage/async-storage';

export type CollectionPaymentPeriod = { start: string; end: string };
const KEY = 'milkey_collection_payment_period_v1';

function isDateKey(value: unknown): value is string {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function validCollectionPaymentPeriod(period: CollectionPaymentPeriod): boolean {
    return isDateKey(period.start) && isDateKey(period.end) && period.start <= period.end;
}

export function defaultCollectionPaymentPeriod(today = new Date()): CollectionPaymentPeriod {
    const key = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    return { start: key(new Date(today.getFullYear(), today.getMonth(), 1)), end: key(today) };
}

const storageKey = (userId: string) => `${KEY}.${userId}`;

export async function loadCollectionPaymentPeriod(userId: string): Promise<CollectionPaymentPeriod | null> {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    if (!raw) return null;
    try {
        const period = JSON.parse(raw);
        return period && validCollectionPaymentPeriod(period) ? { start: period.start, end: period.end } : null;
    } catch {
        return null;
    }
}

export async function saveCollectionPaymentPeriod(userId: string, period: CollectionPaymentPeriod): Promise<void> {
    if (!validCollectionPaymentPeriod(period)) throw new Error('Invalid calculation period');
    await AsyncStorage.setItem(storageKey(userId), JSON.stringify(period));
}
