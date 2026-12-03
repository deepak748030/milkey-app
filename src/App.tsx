/// File: src/App.tsx
import { lazy } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { ProtectedRoute } from './components/ProtectedRoute'
import { LoginPage } from './pages/LoginPage'
import { DashboardLayout } from './components/DashboardLayout'
import { DashboardPage } from './pages/DashboardPage'
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage'
import DeleteAccountPage from './pages/DeleteAccountPage'

// Admin screens are loaded on demand so the first paint only ships the shell and
// the dashboard. Same routes, same components — just split by page.
const UsersPage = lazy(() => import('./pages/UsersPage').then((module) => ({ default: module.UsersPage })))
const Purchase = lazy(() => import('./pages/Purchase').then((module) => ({ default: module.Purchase })))
const BannersPage = lazy(() => import('./pages/BannersPage').then((module) => ({ default: module.BannersPage })))
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((module) => ({ default: module.SettingsPage })))
const ProductsPage = lazy(() => import('./pages/ProductsPage').then((module) => ({ default: module.ProductsPage })))
const AdminOrdersPage = lazy(() => import('./pages/AdminOrdersPage').then((module) => ({ default: module.AdminOrdersPage })))
const SellingMembersPage = lazy(() => import('./pages/SellingMembersPage').then((module) => ({ default: module.SellingMembersPage })))
const SellingEntriesPage = lazy(() => import('./pages/SellingEntriesPage').then((module) => ({ default: module.SellingEntriesPage })))
const SellingPaymentsPage = lazy(() => import('./pages/SellingPaymentsPage').then((module) => ({ default: module.SellingPaymentsPage })))
const SellingReportPage = lazy(() => import('./pages/SellingReportPage').then((module) => ({ default: module.SellingReportPage })))
const RegisterAdvancesPage = lazy(() => import('./pages/RegisterAdvancesPage').then((module) => ({ default: module.RegisterAdvancesPage })))
const RegisterPaymentsPage = lazy(() => import('./pages/RegisterPaymentsPage').then((module) => ({ default: module.RegisterPaymentsPage })))
const ProductManagementPage = lazy(() => import('./pages/ProductManagementPage').then((module) => ({ default: module.ProductManagementPage })))
const SubscriptionsPage = lazy(() => import('./pages/SubscriptionsPage').then((module) => ({ default: module.SubscriptionsPage })))
const CustomFormsPage = lazy(() => import('./pages/CustomFormsPage').then((module) => ({ default: module.CustomFormsPage })))
const ActiveSubscriptionsPage = lazy(() => import('./pages/ActiveSubscriptionsPage').then((module) => ({ default: module.ActiveSubscriptionsPage })))
const WithdrawalsPage = lazy(() => import('./pages/WithdrawalsPage').then((module) => ({ default: module.WithdrawalsPage })))
const SocialLinksPage = lazy(() => import('./pages/SocialLinksPage').then((module) => ({ default: module.SocialLinksPage })))
const CollectionReportPage = lazy(() => import('./pages/CollectionReportPage').then((module) => ({ default: module.CollectionReportPage })))
const FarmersPage = lazy(() => import('./pages/FarmersPage').then((module) => ({ default: module.FarmersPage })))
const FaqsPage = lazy(() => import('./pages/FaqsPage').then((module) => ({ default: module.FaqsPage })))
const VideosPage = lazy(() => import('./pages/VideosPage').then((module) => ({ default: module.VideosPage })))
const AppVersionPage = lazy(() => import('./pages/AppVersionPage').then((module) => ({ default: module.AppVersionPage })))
const PaymentSettingsPage = lazy(() => import('./pages/PaymentSettingsPage').then((module) => ({ default: module.PaymentSettingsPage })))
const WhatsappSettingsPage = lazy(() => import('./pages/WhatsappSettingsPage').then((module) => ({ default: module.WhatsappSettingsPage })))
const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then((module) => ({ default: module.NotificationsPage })))
const MrrPage = lazy(() => import('./pages/MrrPage').then((module) => ({ default: module.MrrPage })))
const DauPage = lazy(() => import('./pages/DauPage').then((module) => ({ default: module.DauPage })))
const AdPopupsPage = lazy(() => import('./pages/AdPopupsPage').then((module) => ({ default: module.AdPopupsPage })))

function App() {
    return (
        <BrowserRouter>
            <AuthProvider>
                <Routes>
                    {/* Public Routes (No Login Required) */}
                    <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
                    <Route path="/delete-account" element={<DeleteAccountPage />} />

                    <Route path="/login" element={<LoginPage />} />
                    <Route
                        path="/"
                        element={
                            <ProtectedRoute>
                                <DashboardLayout />
                            </ProtectedRoute>
                        }
                    >
                        <Route index element={<DashboardPage />} />
                        <Route path="products" element={<ProductsPage />} />
                        <Route path="product-management" element={<ProductManagementPage />} />
                        <Route path="users" element={<UsersPage />} />
                        <Route path="banners" element={<BannersPage />} />
                        <Route path="ads" element={<AdPopupsPage />} />
                        <Route path="admin-orders" element={<AdminOrdersPage />} />
                        <Route path="purchase" element={<Purchase />} />
                        <Route path="collection-data" element={<Purchase />} />
                        <Route path="farmers" element={<FarmersPage />} />
                        <Route path="collection-farmers" element={<Navigate to="/farmers" replace />} />
                        <Route path="register-farmers" element={<Navigate to="/farmers" replace />} />
                        <Route path="collection-report" element={<CollectionReportPage />} />
                        <Route path="selling-members" element={<SellingMembersPage />} />
                        <Route path="selling-entries" element={<SellingEntriesPage />} />
                        <Route path="selling-payments" element={<SellingPaymentsPage />} />
                        <Route path="selling-report" element={<SellingReportPage />} />
                        <Route path="register-advances" element={<RegisterAdvancesPage />} />
                        <Route path="register-payments" element={<RegisterPaymentsPage />} />
                        <Route path="faqs" element={<FaqsPage />} />
                        <Route path="videos" element={<VideosPage />} />
                        <Route path="subscriptions" element={<SubscriptionsPage />} />
                        <Route path="active-subscriptions" element={<ActiveSubscriptionsPage />} />
                        <Route path="withdrawals" element={<WithdrawalsPage />} />
                        <Route path="custom-forms" element={<CustomFormsPage />} />
                        <Route path="settings" element={<SettingsPage />} />
                        <Route path="social-links" element={<SocialLinksPage />} />
                        <Route path="app-version" element={<AppVersionPage />} />
                        <Route path="payment-settings" element={<PaymentSettingsPage />} />
                        <Route path="whatsapp-settings" element={<WhatsappSettingsPage />} />
                        <Route path="notifications" element={<NotificationsPage />} />
                        <Route path="mrr" element={<MrrPage />} />
                        <Route path="dau" element={<DauPage />} />
                    </Route>
                    <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
            </AuthProvider>
        </BrowserRouter>
    )
}

export default App
