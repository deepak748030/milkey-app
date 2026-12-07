import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL, SERVER_BASE_URL } from '@/lib/apiConfig';
import { getAuthToken } from './authStore';

// Types
export interface ApiResponse<T> {
    success: boolean;
    message?: string;
    response?: T;
    code?: string; // Error code like 'SUBSCRIPTION_REQUIRED'
    requiredTab?: string; // Tab that requires subscription
    isQueued?: boolean; // For subscription purchases - if queued after existing one
    startsAt?: string; // When queued subscription will start
}

export interface Farmer {
    currentBalance: number;
    _id: string;
    code: string;
    name: string;
    mobile: string;
    address: string;
    rate?: number;
    type: 'farmer' | 'member';
    totalPurchase: number;
    totalLiters: number;
    pendingAmount: number;
    isActive: boolean;
}

export interface Member {
    _id: string;
    name: string;
    mobile: string;
    address: string;
    ratePerLiter: number;
    totalLiters: number;
    totalAmount: number;
    pendingAmount: number;
    sellingPaymentBalance: number;
    isActive: boolean;
    // Daily auto entry (bulk/quick session entry) settings
    dailyAutoEntry?: boolean;
    defaultMorningQuantity?: number;
    defaultEveningQuantity?: number;
    defaultNotes?: string;
}

export interface SellingEntry {
    _id: string;
    member: { _id: string; name: string; mobile: string; ratePerLiter: number };
    date: string;
    morningQuantity: number;
    eveningQuantity: number;
    rate: number;
    amount: number;
    isPaid: boolean;
    notes: string;
    entryCount?: number;
}

export interface PurchaseFarmer {
    _id: string;
    code: string;
    name: string;
    mobile: string;
    address: string;
    cowEnabled: boolean;
    buffaloEnabled: boolean;
    defaultMilk: 'cow' | 'buffalo';
    priceBasis: 'rate' | 'fat' | 'fat_snf';
    cowRate: number;
    buffaloRate: number;
    cowFat: number;
    buffaloFat: number;
    cowSnf: number;
    buffaloSnf: number;
    totalQuantity: number;
    totalAmount: number;
    lastPurchaseDate?: string;
    isActive: boolean;
    alertMethod?: 'sms' | 'whatsapp' | 'none';
    printEntrySlip?: 'default' | 'yes' | 'no';
    showRateChart?: boolean;
    showRateSetting?: boolean;
    linkedRateChartId?: string | null;
}

export interface Advance {
    _id: string;
    farmer: { _id: string; code: string; name: string };
    amount: number;
    date: string;
    note: string;
    status: 'pending' | 'settled' | 'partial';
    settledAmount: number;
}

export interface Product {
    _id: string;
    name: string;
    price: number;
    unit: string;
    icon: string;
    image?: string;
    description: string;
    stock: number;
    isActive: boolean;
    subscriptionOnly?: boolean;
}

export interface Order {
    _id: string;
    orderNumber: string;
    items: Array<{
        product: string;
        name: string;
        price: number;
        quantity: number;
        total: number;
    }>;
    totalAmount: number;
    status: string;
    paymentStatus: string;
    createdAt: string;
}

export interface UserStats {
    farmers: number;
    totalSales: number;
    pendingAdvances: number;
}

export interface MilkCollection {
    _id: string;
    purchaseFarmer: { _id: string; code: string; name: string; mobile: string } | null;
    farmerCode?: string;
    milkType?: 'cow' | 'buffalo';
    date: string;
    shift: 'morning' | 'evening';
    quantity: number;
    fat: number;
    snf: number;
    rate: number;
    amount: number;
    /** Milk value before bonus (qty x rate) */
    baseAmount?: number;
    /** Bonus added on top, when Rate Setting > Bonus is ON */
    bonusAmount?: number;
    bonusType?: 'perLitre' | 'percent' | '';
    bonusRate?: number;
    isPaid: boolean;
    notes: string;
}

export interface TodaySummary {
    morning: { quantity: number; amount: number; farmers: number };
    evening: { quantity: number; amount: number; farmers: number };
    total: { quantity: number; amount: number; farmers: number };
}

export interface AdvanceItem {
    _id: string;
    amount: number;
    settledAmount: number;
    remaining: number;
    date: string;
    note: string;
    status: 'pending' | 'settled' | 'partial';
}

export interface FarmerPaymentSummary {
    farmer: { id: string; code: string; name: string; mobile: string; currentBalance?: number };
    milk: { totalQuantity: number; totalAmount: number; totalBonus?: number; totalBase?: number; collections: number; periodStart: string; periodEnd: string };
    advances: { totalPending: number; count: number; items?: AdvanceItem[] };
    netPayable: number;
    closingBalance: number;
    advanceBalance?: number;
}

export interface SettledAdvanceInPayment {
    _id: string;
    amount: number;
    date: string;
    note?: string;
    status: 'pending' | 'settled' | 'partial';
    farmer?: { _id: string; code: string; name: string };
}

export interface CollectionSettlementSnapshot {
    id: string;
    date?: string;
    shift?: string;
    quantity?: number;
    fat?: number;
    snf?: number;
    rate?: number;
    bonusAmount?: number;
    amount?: number;
}

export interface Payment {
    _id: string;
    farmer: { _id: string; code: string; name: string };
    amount: number;
    date: string;
    paymentMethod: string;
    reference: string;
    totalMilkAmount: number;
    entriesAmount?: number | null;
    extraMilkAmount?: number | null;
    collectionSnapshots?: CollectionSettlementSnapshot[];
    totalAdvanceDeduction: number;
    netPayable: number;
    closingBalance?: number;
    previousBalance?: number;
    periodStart?: string;
    periodEnd?: string;
    createdAt?: string;
    settledAdvances?: SettledAdvanceInPayment[];
    /** Collections settled by this payment — populated (full documents) by GET /payments/:id. */
    settledCollections?: any[];
}

export interface RateSetting {

    _id: string;
    name: string;
    milkType: 'cow' | 'buffalo' | 'mixed';
    calculationType: 'fat_only' | 'fat_snf' | 'fixed';
    fixedRate: number;
    fatRate: number;
    snfRate: number;
    baseFat: number;
    baseSnf: number;
    baseRate: number;
    isActive: boolean;
}
export type RateChart = RateSetting;

export interface ReportSummary {
    totalQuantity: number;
    totalAmount: number;
    avgRate: number;
    avgFat: number;
    avgSnf: number;
    morningQty: number;
    eveningQty: number;
    farmersCount: number;
    collectionsCount: number;
}

export interface MilkReport {
    period: { startDate: string; endDate: string };
    summary: ReportSummary;
    groupedData: any[];
    details: any[];
}

export interface PaymentReport {
    period: { startDate: string; endDate: string };
    summary: {
        totalPayments: number;
        totalAmount: number;
        totalMilkAmount: number;
        totalAdvanceDeduction: number;
        farmersCount: number;
        byMethod: { cash: number; upi: number; bank: number; cheque: number };
    };
    groupedByFarmer: any[];
    details: any[];
}

export interface FarmerStatement {
    farmer: { _id: string; code: string; name: string; mobile: string };
    period: { startDate: string; endDate: string };
    summary: {
        totalMilk: number;
        totalMilkAmount: number;
        totalPayments: number;
        closingBalance: number;
        collectionsCount: number;
        paymentsCount: number;
    };
    statement: Array<{
        date: string;
        type: 'collection' | 'payment';
        description: string;
        credit: number;
        debit: number;
        balance: number;
    }>;
}

export interface Feedback {
    _id: string;
    type: 'feedback' | 'complaint' | 'suggestion' | 'query' | 'bug_report';
    subject: string;
    message: string;
    priority: 'low' | 'medium' | 'high';
    status: 'pending' | 'in_review' | 'resolved' | 'closed';
    adminResponse?: string;
    respondedAt?: string;
    createdAt: string;
}

export interface DashboardStats {
    today: { quantity: number; amount: number; count: number };
    thisMonth: { quantity: number; amount: number; count: number };
    weekPayments: { amount: number; count: number };
    totalFarmers: number;
    totalMembers: number;
}

export interface HomeStats {
    today: { quantity: number; amount: number; count: number };
    todaySell: { quantity: number; amount: number; count: number };
    totalFarmers: number;
    totalMembers: number;
    totalCollectionFarmers: number;
    todayCollectionQty: number;
}

export interface ReferralData {
    code: string;
    stats: {
        totalReferrals: number;
        activeUsers: number;
        totalEarnings: number;
        pendingEarnings: number;
        commissionRate: number;
    };
    referrals: Array<{
        id: string;
        name: string;
        date: string;
        earnings: number;
        status: string;
    }>;
}

// Read the current session id, including one renewed after a fresh login.
async function getCachedDeviceId(): Promise<string | null> {
    try {
        return await AsyncStorage.getItem('milkey_device_id');
    } catch {}
    return null;
}

// API Request helper with auth
const apiRequest = async <T>(
    endpoint: string,
    options: RequestInit = {}
): Promise<ApiResponse<T>> => {
    try {
        const token = await getAuthToken();
        const deviceId = await getCachedDeviceId();

        const headers: HeadersInit = {
            'Content-Type': 'application/json',
            ...options.headers,
        };

        if (token) {
            (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
        }
        if (deviceId) {
            (headers as Record<string, string>)['X-Device-Id'] = deviceId;
        }

        const isAuthCall = endpoint.startsWith('/auth/');
        if (isAuthCall) console.log('[api] →', options.method || 'GET', endpoint);

        const response = await fetch(`${API_BASE_URL}${endpoint}`, {
            ...options,
            headers,
        });

        // Some errors return non-JSON, so guard parsing
        let data: any = null;
        try {
            data = await response.json();
        } catch {
            data = null;
        }

        if (isAuthCall) console.log('[api] ←', endpoint, 'status:', response.status, 'success:', data?.success, 'msg:', data?.message);

        if (!response.ok) {
            // Extract clean error message without HTTP codes
            const serverMessage = data?.message || data?.error || 'Something went wrong';

            // Helpful auth hint + device-logged-out check
            if (response.status === 401) {
                const msg = data?.code === 'DEVICE_LOGGED_OUT'
                    ? (data?.message || 'This device has been logged out. Please login again.')
                    : 'Session expired. Please login again.';
                return {
                    success: false,
                    message: msg,
                    code: data?.code,
                } as ApiResponse<T>;
            }

            // Handle subscription required error
            if (response.status === 403 && data?.code === 'SUBSCRIPTION_REQUIRED') {
                return {
                    success: false,
                    message: data?.message || 'Subscription required',
                    code: 'SUBSCRIPTION_REQUIRED',
                    requiredTab: data?.requiredTab,
                };
            }

            return {
                success: false,
                message: serverMessage,
            };
        }

        return (data ?? { success: true, response: null }) as ApiResponse<T>;
    } catch (error) {
        return {
            success: false,
            message: error instanceof Error ? error.message : 'Network error',
        };
    }
};

// Farmers API
export const farmersApi = {
    getAll: async (params?: { type?: 'farmer' | 'member'; search?: string; includeInactive?: boolean }) => {
        const queryParams = new URLSearchParams();
        if (params?.type) queryParams.append('type', params.type);
        if (params?.search) queryParams.append('search', params.search);
        if (params?.includeInactive) queryParams.append('includeInactive', 'true');
        const query = queryParams.toString();
        return apiRequest<{ data: Farmer[]; count: number }>(`/farmers${query ? `?${query}` : ''}`);
    },

    getByCode: async (code: string) => {
        return apiRequest<Farmer>(`/farmers/code/${code}`);
    },

    create: async (data: { code: string; name: string; mobile: string; address?: string; type?: 'farmer' | 'member' }) => {
        return apiRequest<Farmer>('/farmers', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    update: async (id: string, data: { code?: string; name?: string; mobile?: string; address?: string }) => {
        return apiRequest<Farmer>(`/farmers/${id}`, {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    },

    delete: async (id: string) => {
        return apiRequest<void>(`/farmers/${id}`, {
            method: 'DELETE',
        });
    },
    restore: async (id: string) => {
        return apiRequest<Farmer>(`/farmers/${id}/restore`, {
            method: 'PUT',
        });
    },
};

// Purchase Farmers API (for Purchase tab only)
export const purchaseFarmersApi = {
    getAll: async (params?: { search?: string; page?: number; limit?: number; includeInactive?: boolean; status?: 'all' | 'active' | 'inactive' }) => {
        const queryParams = new URLSearchParams();
        if (params?.search) queryParams.append('search', params.search);
        if (params?.page) queryParams.append('page', params.page.toString());
        if (params?.limit) queryParams.append('limit', params.limit.toString());
        if (params?.includeInactive) queryParams.append('includeInactive', 'true');
        if (params?.status && params.status !== 'all') queryParams.append('status', params.status);
        const query = queryParams.toString();
        return apiRequest<{ data: PurchaseFarmer[]; count: number; statusCounts?: { active: number; inactive: number }; pagination?: { page: number; limit: number; total: number; pages: number } }>(`/purchase-farmers${query ? `?${query}` : ''}`);
    },

    getByCode: async (code: string) => {
        return apiRequest<PurchaseFarmer>(`/purchase-farmers/code/${code}`);
    },

    checkCode: async (code: string) => {
        return apiRequest<{ available: boolean }>(`/purchase-farmers/check-code/${code}`);
    },

    create: async (data: Partial<PurchaseFarmer>) => {
        return apiRequest<PurchaseFarmer>('/purchase-farmers', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    update: async (id: string, data: Partial<PurchaseFarmer>) => {
        return apiRequest<PurchaseFarmer>(`/purchase-farmers/${id}`, {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    },

    updateStats: async (id: string, data: { quantity: number; amount: number }) => {
        return apiRequest<PurchaseFarmer>(`/purchase-farmers/${id}/stats`, {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    },

    delete: async (id: string) => {
        return apiRequest<void>(`/purchase-farmers/${id}`, {
            method: 'DELETE',
        });
    },
    restore: async (id: string) => {
        return apiRequest<PurchaseFarmer>(`/purchase-farmers/${id}/restore`, {
            method: 'PUT',
        });
    },
};

// Advances API
export const advancesApi = {
    getAll: async (params?: {
        farmerId?: string;
        status?: string;
        page?: number;
        limit?: number;
        search?: string;
        sortOrder?: 'pendingFirst' | 'date';
        sortBy?: 'amount' | 'date';
        order?: 'asc' | 'desc';
    }) => {
        const queryParams = new URLSearchParams();
        if (params?.farmerId) queryParams.append('farmerId', params.farmerId);
        if (params?.status) queryParams.append('status', params.status);
        if (params?.page) queryParams.append('page', params.page.toString());
        if (params?.limit) queryParams.append('limit', params.limit.toString());
        if (params?.search) queryParams.append('search', params.search);
        if (params?.sortOrder) queryParams.append('sortOrder', params.sortOrder);
        if (params?.sortBy) queryParams.append('sortBy', params.sortBy);
        if (params?.order) queryParams.append('order', params.order);
        const query = queryParams.toString();

        return apiRequest<{
            data: Advance[];
            pagination: {
                page: number;
                limit: number;
                total: number;
                pages: number;
                pendingCount: number;
                settledCount: number;
            };
            totalPendingAmount: number;
        }>(`/advances${query ? `?${query}` : ''}`);
    },

    create: async (data: { farmerCode: string; amount: number; date?: string; note?: string }) => {
        return apiRequest<Advance>('/advances', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    settle: async (id: string, settledAmount?: number) => {
        return apiRequest<Advance>(`/advances/${id}/settle`, {
            method: 'PUT',
            body: JSON.stringify({ settledAmount }),
        });
    },

    delete: async (id: string) => {
        return apiRequest<void>(`/advances/${id}`, {
            method: 'DELETE',
        });
    },
};

// Products API
export const productsApi = {
    getAll: async (params?: { subscribed?: boolean }) => {
        const queryParams = new URLSearchParams();
        if (params?.subscribed) queryParams.append('subscribed', 'true');
        const query = queryParams.toString();
        return apiRequest<{ data: Product[]; count: number }>(`/products${query ? `?${query}` : ''}`);
    },

    getDefault: async () => {
        return apiRequest<{ data: Array<{ id: string; name: string; price: number; icon: string; unit: string }> }>('/products/default');
    },

    create: async (data: { name: string; price: number; unit?: string; icon?: string }) => {
        return apiRequest<Product>('/products', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    update: async (id: string, data: Partial<Product>) => {
        return apiRequest<Product>(`/products/${id}`, {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    },

    delete: async (id: string) => {
        return apiRequest<void>(`/products/${id}`, {
            method: 'DELETE',
        });
    },

    seed: async () => {
        return apiRequest<{ data: Product[] }>('/products/seed', {
            method: 'POST',
        });
    },
};

// Orders API
export const ordersApi = {
    getAll: async (params?: { status?: string; page?: number; limit?: number }) => {
        const queryParams = new URLSearchParams();
        if (params?.status) queryParams.append('status', params.status);
        if (params?.page) queryParams.append('page', params.page.toString());
        if (params?.limit) queryParams.append('limit', params.limit.toString());
        const query = queryParams.toString();

        return apiRequest<{ data: Order[] }>(`/orders${query ? `?${query}` : ''}`);
    },

    create: async (data: {
        items: Array<{ id: string; name: string; price: number; quantity: number }>;
        deliveryAddress?: string;
        notes?: string;
        paymentMethod?: string;
    }) => {
        return apiRequest<Order>('/orders', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    updateStatus: async (id: string, status: string) => {
        return apiRequest<Order>(`/orders/${id}/status`, {
            method: 'PUT',
            body: JSON.stringify({ status }),
        });
    },

    cancel: async (id: string) => {
        return apiRequest<void>(`/orders/${id}`, {
            method: 'DELETE',
        });
    },
};

// Users API
export const usersApi = {
    getStats: async () => {
        return apiRequest<UserStats>('/users/stats');
    },

    getProfile: async () => {
        return apiRequest<any>('/users/profile');
    },

    updateProfile: async (data: { name?: string; avatar?: string }) => {
        return apiRequest<any>('/auth/profile', {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    },
};

// Referrals API
export const referralsApi = {
    getData: async () => {
        return apiRequest<ReferralData>('/referrals');
    },

    validate: async (code: string) => {
        return apiRequest<{ valid: boolean; referrerName: string }>('/referrals/validate', {
            method: 'POST',
            body: JSON.stringify({ code }),
        });
    },
};

// Milk Collections API
export const milkCollectionsApi = {
    getAll: async (params?: {
        farmerCode?: string;
        date?: string;
        startDate?: string;
        endDate?: string;
        shift?: string;
        isPaid?: boolean | 'all';
        limit?: number;
        page?: number;
        /** Device timezone as minutes AHEAD of UTC (IST = 330). Lets the server
         *  treat the picked calendar day as the user's local day, so rows that were
         *  bulk-filled/imported with a local time (or as strings) still show up. */
        tzOffsetMinutes?: number;
    }) => {
        const queryParams = new URLSearchParams();
        if (params?.farmerCode) queryParams.append('farmerCode', params.farmerCode);
        if (params?.date) queryParams.append('date', params.date);
        if (params?.startDate) queryParams.append('startDate', params.startDate);
        if (params?.endDate) queryParams.append('endDate', params.endDate);
        if (params?.shift) queryParams.append('shift', params.shift);
        if (params?.isPaid !== undefined) queryParams.append('isPaid', String(params.isPaid));
        if (params?.limit) queryParams.append('limit', params.limit.toString());
        if (params?.page) queryParams.append('page', params.page.toString());
        if (params?.tzOffsetMinutes !== undefined) queryParams.append('tzOffsetMinutes', String(params.tzOffsetMinutes));
        const query = queryParams.toString();

        return apiRequest<{ data: MilkCollection[]; count: number; totals: { quantity: number; amount: number; baseAmount?: number; bonusAmount?: number } }>(
            `/milk-collections${query ? `?${query}` : ''}`
        );
    },

    getTodaySummary: async () => {
        return apiRequest<TodaySummary>('/milk-collections/today');
    },

    create: async (data: {
        farmerCode: string;
        purchaseFarmerId?: string;
        quantity: number;
        rate: number;
        date?: string;
        shift?: 'morning' | 'evening';
        fat?: number;
        snf?: number;
        notes?: string;
        milkType?: 'cow' | 'buffalo';
        /** Bonus snapshot — only sent when Rate Setting > Bonus is ON */
        bonusType?: 'perLitre' | 'percent';
        bonusRate?: number;
    }) => {
        if (data.bonusType && Number(data.bonusRate) > 0) {
            const capability = await apiRequest<{ bonusPersistence: boolean }>('/milk-collections/bonus-capability');
            if (!capability.success || capability.response?.bonusPersistence !== true) {
                return { success: false, message: 'Bonus save nahi ho sakta. Server update karke dobara try karein.' } as ApiResponse<MilkCollection>;
            }
        }
        return apiRequest<MilkCollection>('/milk-collections', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    update: async (id: string, data: Partial<{ quantity: number; rate: number; fat: number; snf: number; notes: string }>) => {
        return apiRequest<MilkCollection>(`/milk-collections/${id}`, {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    },

    getById: async (id: string) => {
        return apiRequest<MilkCollection>(`/milk-collections/${id}`);
    },

    delete: async (id: string) => {
        return apiRequest<void>(`/milk-collections/${id}`, {
            method: 'DELETE',
        });
    },
};

// Payments API
export const paymentsApi = {
    getAll: async (params?: { farmerId?: string; startDate?: string; endDate?: string; limit?: number; page?: number; latestPerFarmer?: boolean }) => {
        const queryParams = new URLSearchParams();
        if (params?.farmerId) queryParams.append('farmerId', params.farmerId);
        if (params?.startDate) queryParams.append('startDate', params.startDate);
        if (params?.endDate) queryParams.append('endDate', params.endDate);
        if (params?.limit) queryParams.append('limit', params.limit.toString());
        if (params?.page) queryParams.append('page', params.page.toString());
        if (params?.latestPerFarmer) queryParams.append('latestPerFarmer', 'true');
        const query = queryParams.toString();

        return apiRequest<{ data: Payment[] }>(`/payments${query ? `?${query}` : ''}`);
    },

    getFarmerSummary: async (farmerCode: string, startDate?: string, endDate?: string, tzOffsetMinutes?: number) => {
        const queryParams = new URLSearchParams();
        if (startDate) queryParams.append('startDate', startDate);
        if (endDate) queryParams.append('endDate', endDate);
        // Device timezone as minutes AHEAD of UTC (IST = 330) so the server treats the
        // Calculation Period's calendar days as the user's local days (no extra rows).
        if (tzOffsetMinutes !== undefined) queryParams.append('tzOffsetMinutes', String(tzOffsetMinutes));
        const query = queryParams.toString();
        return apiRequest<FarmerPaymentSummary>(`/payments/farmer-summary/${farmerCode}${query ? `?${query}` : ''}`);
    },

    create: async (data: {
        farmerCode: string;
        amount: number;
        paymentMethod?: string;
        reference?: string;
        notes?: string;
        totalMilkAmount?: number;
        entriesAmount?: number;
        extraMilkAmount?: number;
        tzOffsetMinutes?: number;
        expectedAdvance?: number;
        expectedBalance?: number;
        periodStart?: string;
        periodEnd?: string;
    }) => {
        return apiRequest<Payment>('/payments', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    getById: async (id: string) => {
        return apiRequest<Payment>(`/payments/${id}`);
    },

    update: async (id: string, data: {
        amount?: number;
        paymentMethod?: string;
        reference?: string;
        notes?: string;
        totalMilkAmount?: number;
        extraMilkAmount?: number;
        periodStart?: string;
        periodEnd?: string;
    }) => {
        return apiRequest<Payment>(`/payments/${id}`, {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    },

    getSummaryStats: async (date?: string) => {
        const queryParams = new URLSearchParams();
        if (date) queryParams.append('date', date);
        const query = queryParams.toString();
        return apiRequest<{ paidOnDate: number; totalCurrentBalance: number }>(`/payments/summary-stats${query ? `?${query}` : ''}`);
    },

    addAdvance: async (paymentId: string, data: { amount: number; note?: string }) => {
        return apiRequest<Payment>(`/payments/${paymentId}/advances`, {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    deleteAdvance: async (paymentId: string, advanceId: string) => {
        return apiRequest<Payment>(`/payments/${paymentId}/advances/${advanceId}`, {
            method: 'DELETE',
        });
    },
};

// Rate Setting API (alias rateChartsApi kept for compat)
export const rateChartsApi = {
    getAll: async () => {
        return apiRequest<{ data: RateChart[] }>('/rate-charts');
    },

    getActive: async () => {
        return apiRequest<RateChart>('/rate-charts/active');
    },

    calculate: async (fat: number, snf: number) => {
        return apiRequest<{ rate: number; fat: number; snf: number; chartName: string }>('/rate-charts/calculate', {
            method: 'POST',
            body: JSON.stringify({ fat, snf }),
        });
    },

    create: async (data: Partial<RateChart>) => {
        return apiRequest<RateChart>('/rate-charts', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    update: async (id: string, data: Partial<RateChart>) => {
        return apiRequest<RateChart>(`/rate-charts/${id}`, {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    },

    getTable: async (params?: { fatMin?: number; fatMax?: number; snfMin?: number; snfMax?: number; step?: number }) => {
        const queryParams = new URLSearchParams();
        if (params?.fatMin) queryParams.append('fatMin', params.fatMin.toString());
        if (params?.fatMax) queryParams.append('fatMax', params.fatMax.toString());
        if (params?.snfMin) queryParams.append('snfMin', params.snfMin.toString());
        if (params?.snfMax) queryParams.append('snfMax', params.snfMax.toString());
        if (params?.step) queryParams.append('step', params.step.toString());
        const query = queryParams.toString();

        return apiRequest<{ chart: RateChart; table: Array<{ fat: number; rates: Array<{ snf: number; rate: number }> }> }>(
            `/rate-charts/table${query ? `?${query}` : ''}`
        );
    },

    getQuickSettings: async () => {
        return apiRequest<{
            _id: string;
            rate: number;
            fatMin: number;
            fatMax: number;
            snfMin: number;
            snfMax: number;
            step: number;
            presetKey: string;
        }>('/rate-charts/quick-settings');
    },

    updateQuickSettings: async (data: {
        rate?: number;
        fatMin?: number;
        fatMax?: number;
        snfMin?: number;
        snfMax?: number;
        step?: number;
        presetKey?: string;
    }) => {
        return apiRequest<{
            _id: string;
            rate: number;
            fatMin: number;
            fatMax: number;
            snfMin: number;
            snfMax: number;
            step: number;
            presetKey: string;
        }>('/rate-charts/quick-settings', {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    },
};
export const rateSettingsApi = rateChartsApi;

// Reports API
export const reportsApi = {
    getMilkCollections: async (params: {
        startDate: string;
        endDate: string;
        farmerCode?: string;
        shift?: string;
        groupBy?: 'date' | 'farmer';
    }) => {
        const queryParams = new URLSearchParams();
        queryParams.append('startDate', params.startDate);
        queryParams.append('endDate', params.endDate);
        if (params.farmerCode) queryParams.append('farmerCode', params.farmerCode);
        if (params.shift) queryParams.append('shift', params.shift);
        if (params.groupBy) queryParams.append('groupBy', params.groupBy);

        return apiRequest<MilkReport>(`/reports/milk-collections?${queryParams.toString()}`);
    },

    getPayments: async (params: {
        startDate: string;
        endDate: string;
        farmerCode?: string;
        paymentMethod?: string;
    }) => {
        const queryParams = new URLSearchParams();
        queryParams.append('startDate', params.startDate);
        queryParams.append('endDate', params.endDate);
        if (params.farmerCode) queryParams.append('farmerCode', params.farmerCode);
        if (params.paymentMethod) queryParams.append('paymentMethod', params.paymentMethod);

        return apiRequest<PaymentReport>(`/reports/payments?${queryParams.toString()}`);
    },

    getFarmerStatement: async (farmerCode: string, startDate?: string, endDate?: string) => {
        const queryParams = new URLSearchParams();
        if (startDate) queryParams.append('startDate', startDate);
        if (endDate) queryParams.append('endDate', endDate);
        const query = queryParams.toString();

        return apiRequest<FarmerStatement>(`/reports/farmer-statement/${farmerCode}${query ? `?${query}` : ''}`);
    },

    getDashboard: async (params?: { farmerType?: 'farmer' | 'member' }) => {
        const queryParams = new URLSearchParams();
        if (params?.farmerType) queryParams.append('farmerType', params.farmerType);
        const query = queryParams.toString();
        return apiRequest<DashboardStats>(`/reports/dashboard${query ? `?${query}` : ''}`);
    },

    getHomeStats: async () => {
        return apiRequest<HomeStats>('/reports/home-stats');
    },

    getAnalytics: async (params?: { period?: string; days?: number }) => {
        const queryParams = new URLSearchParams();
        if (params?.period) queryParams.append('period', params.period);
        if (params?.days) queryParams.append('days', params.days.toString());
        const query = queryParams.toString();

        return apiRequest<{
            period: { startDate: string; endDate: string };
            chartData: Array<{
                date: string;
                label: string;
                quantity: number;
                amount: number;
                morningQty: number;
                eveningQty: number;
                payments: number;
            }>;
            totals: {
                totalQuantity: number;
                totalAmount: number;
                totalPayments: number;
                avgDailyQty: number;
                maxQty: number;
                minQty: number;
            };
        }>(`/reports/analytics${query ? `?${query}` : ''}`);
    },

    getTopFarmers: async (params?: { days?: number; limit?: number }) => {
        const queryParams = new URLSearchParams();
        if (params?.days) queryParams.append('days', params.days.toString());
        if (params?.limit) queryParams.append('limit', params.limit.toString());
        const query = queryParams.toString();

        return apiRequest<Array<{
            farmer: { _id: string; code: string; name: string };
            totalQuantity: number;
            totalAmount: number;
            collections: number;
            avgRate: number;
        }>>(`/reports/top-farmers${query ? `?${query}` : ''}`);
    },
};

// Feedback API
export const feedbackApi = {
    getMyFeedbacks: async () => {
        return apiRequest<{ data: Feedback[] }>('/feedback/my');
    },

    submit: async (data: {
        type: string;
        subject: string;
        message: string;
        priority?: string
    }) => {
        return apiRequest<Feedback>('/feedback', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    getById: async (id: string) => {
        return apiRequest<Feedback>(`/feedback/${id}`);
    },

    // Admin endpoints
    getAll: async (params?: { status?: string; type?: string; page?: number; limit?: number }) => {
        const queryParams = new URLSearchParams();
        if (params?.status) queryParams.append('status', params.status);
        if (params?.type) queryParams.append('type', params.type);
        if (params?.page) queryParams.append('page', params.page.toString());
        if (params?.limit) queryParams.append('limit', params.limit.toString());
        const query = queryParams.toString();

        return apiRequest<{ data: Feedback[]; total: number; page: number; pages: number }>(
            `/feedback${query ? `?${query}` : ''}`
        );
    },

    getStats: async () => {
        return apiRequest<{ total: number; pending: number; inReview: number; resolved: number; byType: any }>(
            '/feedback/stats'
        );
    },

    updateStatus: async (id: string, status: string, adminResponse?: string) => {
        return apiRequest<Feedback>(`/feedback/${id}/status`, {
            method: 'PUT',
            body: JSON.stringify({ status, adminResponse }),
        });
    },
};

// Auth API
export const authApiNew = {
    login: async (email: string, password: string) => {
        return apiRequest<{ token: string; user: any }>('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email, password }),
        });
    },

    register: async (data: { name: string; email: string; phone: string; password: string; address?: string; referralCode?: string }) => {
        return apiRequest<{ token: string; user: any }>('/auth/register', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    sendOtp: async (email: string) => {
        return apiRequest<{ message: string }>('/auth/send-otp', {
            method: 'POST',
            body: JSON.stringify({ email }),
        });
    },

    verifyOtp: async (email: string, otp: string) => {
        return apiRequest<{ verified: boolean }>('/auth/verify-otp', {
            method: 'POST',
            body: JSON.stringify({ email, otp }),
        });
    },

    logout: async () => {
        return apiRequest<void>('/auth/logout', {
            method: 'POST',
        });
    },

    getMe: async () => {
        return apiRequest<any>('/auth/me');
    },

    forgotPassword: async (email: string) => {
        return apiRequest<{ message: string }>('/auth/forgot-password', {
            method: 'POST',
            body: JSON.stringify({ email }),
        });
    },

    verifyForgotPasswordOtp: async (email: string, otp: string) => {
        return apiRequest<{ verified: boolean; resetToken: string }>('/auth/verify-forgot-otp', {
            method: 'POST',
            body: JSON.stringify({ email, otp }),
        });
    },

    resetPassword: async (email: string, resetToken: string, newPassword: string) => {
        return apiRequest<{ message: string }>('/auth/reset-password', {
            method: 'POST',
            body: JSON.stringify({ email, resetToken, newPassword }),
        });
    },

    updatePushToken: async (expoPushToken: string) => {
        return apiRequest<{ message: string }>('/auth/push-token', {
            method: 'PUT',
            body: JSON.stringify({ expoPushToken }),
        });
    },

    updateProfile: async (data: { name?: string; avatar?: string; address?: string }) => {
        return apiRequest<any>('/auth/profile', {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    },

    uploadAvatar: async (imageBase64: string) => {
        return apiRequest<any>('/auth/upload-avatar', {
            method: 'POST',
            body: JSON.stringify({ image: imageBase64 }),
        });
    },

    googleLogin: async (idToken: string) => {
        return apiRequest<{ token: string; user: any }>('/auth/google', {
            method: 'POST',
            body: JSON.stringify({ idToken }),
        });
    },

    googleLoginWithInfo: async (data: { email: string; name: string; picture: string }) => {
        return apiRequest<{ token: string; user: any }>('/auth/google-info', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    sendPhoneOtp: async (phone: string) => {
        return apiRequest<{ message: string }>('/auth/send-phone-otp', {
            method: 'POST',
            body: JSON.stringify({ phone }),
        });
    },

    verifyPhoneOtp: async (phone: string, otp: string) => {
        return apiRequest<{ verified: boolean }>('/auth/verify-phone-otp', {
            method: 'POST',
            body: JSON.stringify({ phone, otp }),
        });
    },

    phoneLogin: async (phone: string, otp: string) => {
        return apiRequest<{ token: string; user: any; needsRegistration?: boolean; phone?: string }>('/auth/phone-login', {
            method: 'POST',
            body: JSON.stringify({ phone, otp }),
        });
    },

    firebasePhoneLogin: async (firebaseIdToken: string, phone: string) => {
        return apiRequest<{ token: string; user: any; needsRegistration?: boolean; phone?: string }>('/auth/firebase-phone-login', {
            method: 'POST',
            body: JSON.stringify({ firebaseIdToken, phone }),
        });
    },

    phoneRegister: async (data: { phone: string; name: string; email: string; password?: string; address?: string; state?: string; avatar?: string; referralCode?: string }) => {
        return apiRequest<{ token: string; user: any }>('/auth/phone-register', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    checkGoogleEmail: async (data: { idToken?: string; email?: string; name?: string; picture?: string }) => {
        return apiRequest<{ email: string; name: string; picture: string; exists: boolean }>('/auth/check-google-email', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    googleSignupRegister: async (data: { googleEmail: string; phone: string; name: string; address?: string; referralCode?: string }) => {
        return apiRequest<{ token: string; user: any }>('/auth/google-signup-register', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
};

// Devices / Sessions API — real session management via server-clone
export interface DeviceInfo {
    _id: string;
    user: string;
    deviceId: string;
    deviceName: string;
    platform: string;
    modelName?: string;
    osName?: string;
    osVersion?: string;
    appVersion?: string;
    ip?: string;
    lastActive: string;
    firstSeenAt?: string;
    isActive: boolean;
    isCurrent?: boolean;
    createdAt?: string;
    updatedAt?: string;
}
export const devicesApi = {
    register: async (meta: { deviceId: string; deviceName?: string; platform?: string; modelName?: string; osName?: string; osVersion?: string; appVersion?: string; pushToken?: string; userAgent?: string }) => {
        return apiRequest<DeviceInfo>('/devices/register', { method: 'POST', body: JSON.stringify(meta) });
    },
    list: async (currentDeviceId?: string) => {
        const q = currentDeviceId ? `?currentDeviceId=${encodeURIComponent(currentDeviceId)}` : '';
        return apiRequest<DeviceInfo[]>(`/devices${q}`);
    },
    logoutDevice: async (id: string) => {
        return apiRequest<{ message: string }>(`/devices/${id}`, { method: 'DELETE' });
    },
    logoutOthers: async (currentDeviceId: string) => {
        return apiRequest<{ message: string }>('/devices/logout-others', { method: 'POST', body: JSON.stringify({ currentDeviceId }) });
    },
    logoutCurrent: async (deviceId: string) => {
        return apiRequest<{ message: string }>('/devices/logout-current', { method: 'POST', body: JSON.stringify({ deviceId }) });
    },
    ping: async (deviceId: string) => {
        return apiRequest<void>('/devices/ping', { method: 'POST', body: JSON.stringify({ deviceId }) });
    },
};

// Custom Forms API
export interface CustomForm {
    _id: string;
    formName: string;
    fields: { label: string; value: string }[];
    status: 'pending' | 'reviewed' | 'approved' | 'rejected';
    adminNotes?: string;
    createdAt: string;
    user?: { _id: string; name: string; email: string; phone: string };
}

export const customFormsApi = {
    getAll: async (params?: { page?: number; limit?: number }) => {
        const queryParams = new URLSearchParams();
        if (params?.page) queryParams.append('page', params.page.toString());
        if (params?.limit) queryParams.append('limit', params.limit.toString());
        const query = queryParams.toString();
        return apiRequest<{ data: CustomForm[]; count: number; hasMore: boolean }>(
            `/custom-forms${query ? `?${query}` : ''}`
        );
    },

    getAdminForms: async (params?: { page?: number; limit?: number; status?: string }) => {
        const queryParams = new URLSearchParams();
        if (params?.page) queryParams.append('page', params.page.toString());
        if (params?.limit) queryParams.append('limit', params.limit.toString());
        if (params?.status) queryParams.append('status', params.status);
        const query = queryParams.toString();
        return apiRequest<{ data: CustomForm[]; count: number; hasMore: boolean }>(
            `/custom-forms/admin${query ? `?${query}` : ''}`
        );
    },

    create: async (data: { formName: string; description?: string; attachments?: string[]; fields?: { label: string; value: string }[] }) => {
        return apiRequest<CustomForm>('/custom-forms', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    uploadAttachments: async (images: string[]) => {
        return apiRequest<{ urls: string[] }>('/custom-forms/upload', {
            method: 'POST',
            body: JSON.stringify({ images }),
        });
    },

    updateStatus: async (id: string, data: { status: string; adminNotes?: string }) => {
        return apiRequest<CustomForm>(`/custom-forms/${id}/status`, {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    },

    delete: async (id: string) => {
        return apiRequest<void>(`/custom-forms/${id}`, {
            method: 'DELETE',
        });
    },
};

// Balance Report types
export interface MemberBalanceReport {
    _id: string;
    name: string;
    mobile: string;
    ratePerLiter: number;
    currentBalance: number;
    unpaidAmount: number;
    totalBalance: number;
    unpaidEntriesCount: number;
    unpaidQuantity: number;
    date: string;
    lastPaymentDate: string | null;
    lastPeriodEnd: string | null;
}

export interface BalanceReportSummary {
    totalMembers: number;
    totalReceivable: number;
    totalPayable: number;
    netBalance: number;
    totalUnpaidAmount: number;
    totalUnpaidQuantity: number;
}

// Members API (for Selling tab)
export const membersApi = {
    getAll: async (params?: { search?: string; includeInactive?: boolean; limit?: number; page?: number; status?: 'all' | 'active' | 'inactive' }) => {
        const queryParams = new URLSearchParams();
        if (params?.search) queryParams.append('search', params.search);
        if (params?.includeInactive) queryParams.append('includeInactive', 'true');
        if (params?.limit) queryParams.append('limit', String(params.limit));
        if (params?.page) queryParams.append('page', String(params.page));
        if (params?.status && params.status !== 'all') queryParams.append('status', params.status);
        const query = queryParams.toString();
        return apiRequest<{ data: Member[]; count: number; total: number; page: number; pages: number; statusCounts?: { active: number; inactive: number } }>(`/members${query ? `?${query}` : ''}`);
    },

    getById: async (id: string) => {
        return apiRequest<Member>(`/members/${id}`);
    },

    getBalanceReport: async () => {
        return apiRequest<{ data: MemberBalanceReport[]; summary: BalanceReportSummary }>('/members/balance-report');
    },

    create: async (data: {
        name: string;
        mobile: string;
        address?: string;
        ratePerLiter: number;
        dailyAutoEntry?: boolean;
        defaultMorningQuantity?: number;
        defaultEveningQuantity?: number;
        defaultNotes?: string;
    }) => {
        return apiRequest<Member>('/members', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    update: async (id: string, data: {
        name?: string;
        mobile?: string;
        address?: string;
        ratePerLiter?: number;
        dailyAutoEntry?: boolean;
        defaultMorningQuantity?: number;
        defaultEveningQuantity?: number;
        defaultNotes?: string;
    }) => {
        return apiRequest<Member>(`/members/${id}`, {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    },

    delete: async (id: string) => {
        return apiRequest<void>(`/members/${id}`, {
            method: 'DELETE',
        });
    },
    restore: async (id: string) => {
        return apiRequest<Member>(`/members/${id}/restore`, {
            method: 'PUT',
        });
    },
};

// Selling Entries API (for Selling tab)
export type BulkSession = 'morning' | 'evening';

export interface BulkEntryMember {
    memberId: string;
    name: string;
    mobile: string;
    ratePerLiter: number;
    defaultQuantity: number;
    defaultNotes: string;
    alreadyEntered: boolean;
    existingEntryId: string | null;
    existingQuantity: number;
    existingRate: number | null;
}

export interface BulkEntryPayloadItem {
    memberId: string;
    quantity: number;
    rate?: number;
    notes?: string;
}

export interface BulkEntryResult {
    date: string;
    session: BulkSession;
    saved: { memberId: string; name: string; entryId: string; quantity: number; rate: number; amount: number; updated: boolean }[];
    skipped: { memberId: string | null; name: string; reason: string }[];
    savedCount: number;
    skippedCount: number;
}

export const sellingEntriesApi = {
    getAll: async (params?: { memberId?: string; startDate?: string; endDate?: string; limit?: number; page?: number; isPaid?: boolean; summary?: boolean }) => {
        const queryParams = new URLSearchParams();
        if (params?.memberId) queryParams.append('memberId', params.memberId);
        if (params?.startDate) queryParams.append('startDate', params.startDate);
        if (params?.endDate) queryParams.append('endDate', params.endDate);
        if (params?.limit) queryParams.append('limit', params.limit.toString());
        if (params?.page) queryParams.append('page', params.page.toString());
        if (params?.isPaid !== undefined) queryParams.append('isPaid', params.isPaid ? 'true' : 'false');
        if (params?.summary) queryParams.append('summary', 'true');
        const query = queryParams.toString();

        return apiRequest<{
            data: SellingEntry[];
            count: number;
            total: number;
            page: number;
            pages: number;
            summary?: { count: number; liters: number; amount: number } | null;
        }>(
            `/selling-entries${query ? `?${query}` : ''}`
        );
    },

    create: async (data: {
        memberId: string;
        rate: number;
        date?: string;
        notes?: string;
        morningQuantity?: number;
        eveningQuantity?: number;
    }) => {
        return apiRequest<SellingEntry>('/selling-entries', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    delete: async (id: string) => {
        return apiRequest<void>(`/selling-entries/${id}`, {
            method: 'DELETE',
        });
    },

    update: async (
        id: string,
        data: {
            morningQuantity?: number;
            eveningQuantity?: number;
            rate?: number;
            notes?: string;
        }
    ) => {
        return apiRequest<SellingEntry>(`/selling-entries/${id}`, {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    },

    // Bulk/Quick entry: list Daily Auto Entry members for a session
    bulkList: async (params: { date: string; session: BulkSession }) => {
        const queryParams = new URLSearchParams();
        queryParams.append('date', params.date);
        queryParams.append('session', params.session);
        return apiRequest<{ date: string; session: BulkSession; data: BulkEntryMember[]; count: number }>(
            `/selling-entries/bulk-list?${queryParams.toString()}`
        );
    },

    // Bulk/Quick entry: submit a whole session's entries at once
    bulkCreate: async (data: { date: string; session: BulkSession; entries: BulkEntryPayloadItem[] }) => {
        return apiRequest<BulkEntryResult>('/selling-entries/bulk', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
};

// Member Payment Summary interface
export interface MemberPaymentSummary {
    member: { id: string; name: string; mobile: string; currentBalance: number };
    selling: {
        totalLiters: number;
        totalAmount: number;
        unpaidAmount?: number;
        entries?: { _id: string; date: string; amount: number }[];
    };
    advancePending?: number;
    advanceEffect?: 'add';
    netPayable: number;
    closingBalance: number;
}

// Member Payment interface
export interface MemberPayment {
    _id: string;
    member: { _id: string; name: string; mobile: string };
    amount: number;
    date: string;
    paymentMethod: string;
    reference: string;
    totalSellAmount: number;
    advanceApplied?: number;
    advanceEffect?: 'add' | 'subtract';
    totalQuantity?: number;
    milkRate?: number;
    netPayable: number;
    closingBalance?: number;
    previousBalance?: number;
    periodStart?: string;
    periodEnd?: string;
    createdAt?: string;
}

// Member Payments API (for Selling tab)
export const memberPaymentsApi = {
    getAll: async (params?: { memberId?: string; startDate?: string; endDate?: string; limit?: number; page?: number; latestPerMember?: boolean }) => {
        const queryParams = new URLSearchParams();
        if (params?.memberId) queryParams.append('memberId', params.memberId);
        if (params?.startDate) queryParams.append('startDate', params.startDate);
        if (params?.endDate) queryParams.append('endDate', params.endDate);
        if (params?.limit) queryParams.append('limit', params.limit.toString());
        if (params?.page) queryParams.append('page', params.page.toString());
        if (params?.latestPerMember) queryParams.append('latestPerMember', 'true');
        const query = queryParams.toString();

        return apiRequest<{ data: MemberPayment[]; count: number; pagination?: { page: number; limit: number; total: number; pages: number } }>(`/member-payments${query ? `?${query}` : ''}`);
    },

    getMemberSummary: async (memberId: string, params?: { startDate?: string; endDate?: string }) => {
        const queryParams = new URLSearchParams();
        if (params?.startDate) queryParams.append('startDate', params.startDate);
        if (params?.endDate) queryParams.append('endDate', params.endDate);
        const query = queryParams.toString();
        return apiRequest<MemberPaymentSummary>(`/member-payments/member-summary/${memberId}${query ? `?${query}` : ''}`);
    },

    create: async (data: {
        memberId: string;
        amount: number;
        milkAmount?: number;
        paymentMethod?: string;
        reference?: string;
        notes?: string;
        periodStart?: string;
        periodEnd?: string;
        totalQuantity?: number;
        milkRate?: number;
        expectedAdvance?: number;
        expectedBalance?: number;
        advanceEffect?: 'add';
    }) => {
        return apiRequest<MemberPayment>('/member-payments', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    getById: async (id: string) => {
        return apiRequest<MemberPayment>(`/member-payments/${id}`);
    },

    update: async (id: string, data: {
        amount?: number;
        paymentMethod?: string;
        reference?: string;
        notes?: string;
        totalSellAmount?: number;
        periodStart?: string;
        periodEnd?: string;
    }) => {
        return apiRequest<MemberPayment>(`/member-payments/${id}`, {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    },
};

export const healthCheck = async (): Promise<boolean> => {
    try {
        const response = await fetch(`${API_BASE_URL.replace('/api', '')}/health`);
        const data = await response.json();
        return data.success === true;
    } catch {
        return false;
    }
};

// Subscription types
export interface Subscription {
    _id: string;
    name: string;
    amount: number;
    durationMonths: number;
    durationDays?: number;
    durationType?: 'days' | 'months' | 'years';
    durationValue?: number;
    applicableTabs: ('purchase' | 'selling' | 'register' | 'inventory' | 'user_login')[];
    subscriptionType: 'single' | 'combined' | 'free';
    isFree: boolean;
    forNewUsers: boolean;
    description: string;
    isActive: boolean;
    isPurchased?: boolean;
}

// Helper function to format subscription duration
export const formatSubscriptionDuration = (sub: Subscription): string => {
    // Use stored durationType and durationValue if available
    if (sub.durationType && sub.durationValue) {
        const value = sub.durationValue;
        switch (sub.durationType) {
            case 'days':
                return value === 1 ? '1 Day' : `${value} Days`;
            case 'months':
                return value === 1 ? '1 Month' : `${value} Months`;
            case 'years':
                return value === 1 ? '1 Year' : `${value} Years`;
        }
    }

    // Fallback to calculating from durationDays
    const days = sub.durationDays || (sub.durationMonths ? sub.durationMonths * 30 : 30);
    if (days >= 365 && days % 365 === 0) {
        const years = days / 365;
        return years === 1 ? '1 Year' : `${years} Years`;
    }
    if (days >= 30 && days % 30 === 0) {
        const months = days / 30;
        return months === 1 ? '1 Month' : `${months} Months`;
    }
    return days === 1 ? '1 Day' : `${days} Days`;
};

export interface UserSubscription {
    _id: string;
    user: string;
    subscription: Subscription;
    applicableTabs: ('purchase' | 'selling' | 'register' | 'inventory' | 'user_login')[];
    startDate: string;
    endDate: string;
    amount: number;
    baseAmount?: number;
    multiplier?: number;
    lockedDurationDays?: number;
    lockedDurationType?: 'days' | 'months' | 'years';
    lockedDurationValue?: number;
    lockedSubscriptionName?: string;
    isFree: boolean;
    paymentStatus: 'pending' | 'completed' | 'failed';
    paymentMethod: string;
    isActive: boolean;
}

export interface SubscriptionStatus {
    hasAnySubscription: boolean;
    activeCount: number;
    coveredTabs: string[];
    hasPurchase: boolean;
    hasSelling: boolean;
    hasRegister: boolean;
    hasInventory: boolean;
    hasUserLogin: boolean;
    subscriptions: UserSubscription[];
    expiryDate?: string | null;
    daysLeft?: number | null;
    expiresAt?: string | null;
}

export interface TabSubscriptionCheck {
    hasValidSubscription: boolean;
    subscription: UserSubscription | null;
    availableSubscriptions: Subscription[];
    expiresAt: string | null;
}

// User Subscriptions API
export const userSubscriptionsApi = {
    getAvailable: async () => {
        return apiRequest<{
            subscriptions: Subscription[];
            isNewUser: boolean;
            hasActiveSubscription: boolean;
        }>('/user-subscriptions/available');
    },

    getMy: async () => {
        return apiRequest<{
            active: UserSubscription[];
            expired: UserSubscription[];
            all: UserSubscription[];
        }>('/user-subscriptions/my');
    },

    checkTab: async (tab: 'purchase' | 'selling' | 'register' | 'inventory' | 'user_login') => {
        return apiRequest<TabSubscriptionCheck>(`/user-subscriptions/check/${tab}`);
    },

    purchase: async (data: {
        subscriptionId: string;
        paymentMethod?: string;
        transactionId?: string;
        referralCode?: string;
        multiplier?: number;
    }) => {
        return apiRequest<UserSubscription>('/user-subscriptions/purchase', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    getStatus: async () => {
        return apiRequest<SubscriptionStatus>('/user-subscriptions/status');
    },

    // Create a pending subscription before payment (for webhook support)
    createPending: async (data: {
        subscriptionId: string;
        transactionId: string;
        multiplier?: number;
        paymentProvider?: 'razorpay' | 'zapupi';
    }) => {
        return apiRequest<{ pendingSubscriptionId: string; transactionId: string }>('/user-subscriptions/create-pending', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    // Activate a pending subscription after payment confirmation
    activatePending: async (data: {
        transactionId: string;
        referralCode?: string;
    }) => {
        return apiRequest<UserSubscription>('/user-subscriptions/activate-pending', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    // Check and sync pending subscriptions on app startup
    checkPending: async () => {
        return apiRequest<{
            hasPending: boolean;
            pendingCount: number;
            synced: Array<{ id: string; name: string; status: string }>;
        }>('/user-subscriptions/check-pending');
    },
};

// Banner types
export interface Banner {
    _id: string;
    title: string;
    subtitle?: string;
    image: string;
    badge?: string;
    type?: 'event' | 'category';
    linkType?: 'category' | 'product' | 'url' | 'none';
    linkValue?: string;
    order?: number;
    isActive?: boolean;
}

// Banners API
export const bannersApi = {
    getAll: async () => {
        const res = await apiRequest<any>('/products/banners');

        if (!res.success) {
            return res as ApiResponse<Banner[]>;
        }

        const raw = (res as any).response;
        const banners: Banner[] = Array.isArray(raw)
            ? raw
            : Array.isArray(raw?.data)
                ? raw.data
                : [];

        return { ...res, response: banners } as ApiResponse<Banner[]>;
    },
};

// Ads Popup (post-login) API
export interface AdPopup {
    _id: string;
    title: string;
    subtitle?: string;
    image: string;
    linkType?: string;
    linkValue?: string;
    order?: number;
    isActive?: boolean;
}
export const adsApi = {
    getActive: async () => {
        const res = await apiRequest<AdPopup | null>('/ads/active');
        return res;
    },
    getAll: async () => {
        const res = await apiRequest<AdPopup[]>('/ads');
        return res;
    },
};

// Social Links types
export interface SocialLink {
    _id: string;
    title: string;
    image: string;
    link: string;
    order: number;
}

// Social Links API
export const socialLinksApi = {
    getAll: async () => {
        const res = await apiRequest<any>('/products/social-links');
        if (!res.success) return res as ApiResponse<SocialLink[]>;
        const raw = (res as any).response;
        const links: SocialLink[] = Array.isArray(raw) ? raw : [];
        return { ...res, response: links } as ApiResponse<SocialLink[]>;
    },
};

// Notification type
export interface Notification {
    _id: string;
    id?: string;
    title: string;
    message: string;
    type: string;
    read: boolean;
    data?: any;
    createdAt: string;
    timestamp?: string;
}

// Notifications API
export const notificationsApiNew = {
    getAll: async (params?: { page?: number; limit?: number }) => {
        const queryParams = new URLSearchParams();
        if (params?.page) queryParams.append('page', params.page.toString());
        if (params?.limit) queryParams.append('limit', params.limit.toString());
        const query = queryParams.toString();
        return apiRequest<{ data: Notification[]; unreadCount: number; pagination: { page: number; limit: number; total: number; pages: number } }>(
            `/notifications${query ? `?${query}` : ''}`
        );
    },

    getUnreadCount: async () => {
        return apiRequest<{ count: number }>('/notifications/unread-count');
    },

    markAsRead: async (id: string) => {
        return apiRequest<{ message: string }>(`/notifications/${id}/read`, {
            method: 'PUT',
        });
    },

    markAllAsRead: async () => {
        return apiRequest<{ message: string }>('/notifications/read-all', {
            method: 'PUT',
        });
    },

    delete: async (id: string) => {
        return apiRequest<void>(`/notifications/${id}`, {
            method: 'DELETE',
        });
    },

    clearAll: async () => {
        return apiRequest<void>('/notifications/clear-all', {
            method: 'DELETE',
        });
    },
};

// Withdrawal types
export interface Withdrawal {
    _id: string;
    user: string;
    amount: number;
    paymentMethod: 'upi' | 'bank';
    upiId?: string;
    bankDetails?: {
        accountNumber: string;
        ifscCode: string;
        accountHolderName: string;
        bankName?: string;
    };
    status: 'pending' | 'approved' | 'rejected' | 'cancelled';
    adminNote?: string;
    processedAt?: string;
    createdAt: string;
}

export interface WithdrawalData {
    balance: number;
    totalWithdrawn: number;
    pendingWithdrawals: number;
    withdrawals: Withdrawal[];
}

// Withdrawals API
export const withdrawalsApi = {
    getData: async () => {
        return apiRequest<WithdrawalData>('/withdrawals');
    },

    create: async (data: {
        amount: number;
        paymentMethod: 'upi' | 'bank';
        upiId?: string;
        bankDetails?: {
            accountNumber: string;
            ifscCode: string;
            accountHolderName: string;
            bankName?: string;
        };
    }) => {
        return apiRequest<Withdrawal>('/withdrawals', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
};

// ZapUPI Payment API (Legacy - kept for backward compatibility)
export const zapupiApi = {
    createOrder: async (data: {
        amount: number;
        orderId: string;
        customerMobile?: string;
        redirectUrl?: string;
        remark?: string;
    }) => {
        return apiRequest<{
            paymentUrl: string;
            orderId: string;
            paymentData: string;
            autoCheckUrl: string;
            utrCheckUrl: string;
        }>('/zapupi/create-order', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    checkStatus: async (orderId: string) => {
        return apiRequest<{
            orderId: string;
            status: string;
            amount: string;
            utr: string;
            txnId: string;
            customerMobile: string;
            remark: string;
            createdAt: string;
        }>('/zapupi/order-status', {
            method: 'POST',
            body: JSON.stringify({ orderId }),
        });
    },
};

// Razorpay Payment API
export const razorpayApi = {
    syncPending: async () => apiRequest<{ synced: Array<{ id: string; status: string }> }>('/razorpay/sync-pending'),
    createOrder: async (data: {
        amount: number;
        orderId: string;
        description?: string;
        customerName?: string;
        customerEmail?: string;
        customerPhone?: string;
    }) => {
        return apiRequest<{
            razorpayOrderId: string;
            amount: number;
            currency: string;
            receipt: string;
            keyId: string;
            orderId: string;
        }>('/razorpay/create-order', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    verifyPayment: async (data: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
        orderId: string;
    }) => {
        return apiRequest<{
            success: boolean;
            message: string;
            subscription?: any;
        }>('/razorpay/verify-payment', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    // Create Razorpay order for product orders (not subscriptions)
    createOrderPayment: async (data: {
        amount: number;
        orderId: string;
        description?: string;
        customerName?: string;
        customerEmail?: string;
        customerPhone?: string;
    }) => {
        return apiRequest<{
            razorpayOrderId: string;
            amount: number;
            currency: string;
            receipt: string;
            keyId: string;
            orderId: string;
        }>('/razorpay/create-order-payment', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    // Verify Razorpay payment for product orders
    verifyOrderPayment: async (data: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
        orderId: string;
    }) => {
        return apiRequest<{
            success: boolean;
            message: string;
            paymentId: string;
            razorpayOrderId: string;
        }>('/razorpay/verify-order-payment', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },

    getPaymentStatus: async (paymentId: string) => {
        return apiRequest<{
            paymentId: string;
            orderId: string;
            amount: number;
            currency: string;
            status: string;
            method: string;
            email: string;
            contact: string;
            createdAt: number;
        }>('/razorpay/payment-status', {
            method: 'POST',
            body: JSON.stringify({ paymentId }),
        });
    },

    checkPaymentStatus: async (razorpayOrderId: string) => {
        return apiRequest<{
            status: string;
            paymentId?: string;
            orderId: string;
        }>('/razorpay/check-order-status', {
            method: 'POST',
            body: JSON.stringify({ razorpayOrderId }),
        });
    },
};

// Print Settings types
export interface PrintSettings {
    _id?: string;
    dairyName: string;
    ownerName: string;
    mobileNumber: string;
    address: string;
    showMobileOnReceipt: boolean;
    extraInfo: string;
    /** Optional dairy name used only on shared digital (WhatsApp/SMS) slips. */
    digitalSlipName?: string;
}

// Milk Rate Settings API (Collection > Rate settings)
export interface MilkRateSettingsDoc {
  _id?: string;
  owner?: string;
  fatSnfRate: { buffalo: number; cow: number; baseLabel: string };
  fixedRate: { buffalo: number; cow: number };
  fatRate: { buffalo: number; cow: number };
  clrProRata: { clrToSnf: number; proRataEnabled: boolean; proRata: { col1: number; col2: number; col3: number } };
  advanceRate?: { min: number; max: number };
  bonus: { enabled?: boolean; type: 'perLitre' | 'percent'; perLitre: number; percent: number };
  createdAt?: string;
  updatedAt?: string;
}
export const milkRateSettingsApi = {
  get: async () => apiRequest<MilkRateSettingsDoc>('/milk-rate-settings'),
  update: async (data: Partial<MilkRateSettingsDoc>) => apiRequest<MilkRateSettingsDoc>('/milk-rate-settings', { method: 'PUT', body: JSON.stringify(data) }),
};

// Print Settings API
export const printSettingsApi = {
    get: async () => {
        return apiRequest<PrintSettings>('/print-settings');
    },
    update: async (data: Partial<PrintSettings>) => {
        return apiRequest<PrintSettings>('/print-settings', {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    },
};

// App Version Check (public endpoint)
export const checkAppVersion = async () => {
    return apiRequest<{
        latestVersion: string;
        minVersion: string;
        playStoreLink: string;
        appStoreLink: string;
        forceUpdate: boolean;
        updateMessage: string;
        forceUpdateMessage: string;
    }>('/admin/app-version');
};

// Payment Settings (public endpoint)
export const getPaymentSettings = async () => {
    return apiRequest<{ codEnabled: boolean; onlineEnabled: boolean }>('/admin/payment-settings/public');
};