import type { ElementType } from 'react'
import {
  RiAdvertisementLine,
  RiBarChartBoxLine,
  RiBankCardLine,
  RiBox3Line,
  RiCheckboxCircleLine,
  RiDashboardLine,
  RiDropLine,
  RiExchangeDollarLine,
  RiFileChartLine,
  RiFileList3Line,
  RiFileTextLine,
  RiGalleryLine,
  RiGroupLine,
  RiHandCoinLine,
  RiLineChartLine,
  RiMoneyRupeeCircleLine,
  RiNotification3Line,
  RiPlantLine,
  RiQuestionLine,
  RiSettings3Line,
  RiShareForwardLine,
  RiSmartphoneLine,
  RiStackLine,
  RiStore2Line,
  RiUserStarLine,
  RiVideoLine,
  RiVipCrownLine,
  RiWallet3Line,
  RiWhatsappLine,
} from '@remixicon/react'

export type NavItem = {
  to: string
  label: string
  icon: ElementType
  /** Extra words the command palette should match. */
  keywords?: string
}

export type NavGroup = {
  id: string
  label: string
  /** Group icon, shown when the rail is collapsed. */
  icon: ElementType
  items: NavItem[]
  /** Overview stays open at all times. */
  alwaysOpen?: boolean
}

/** Single source of truth for the sidebar, breadcrumbs and command palette. */
export const navGroups: NavGroup[] = [
  {
    id: 'overview',
    label: 'Overview',
    icon: RiDashboardLine,
    alwaysOpen: true,
    items: [
      { to: '/', label: 'Dashboard', icon: RiDashboardLine, keywords: 'home overview analytics summary' },
      { to: '/dau', label: 'Analytics', icon: RiLineChartLine, keywords: 'daily active users engagement ' },
      { to: '/mrr', label: 'Revenue', icon: RiMoneyRupeeCircleLine, keywords: 'mrr yrr subscription revenue' },
    ],
  },
  {
    id: 'collection',
    label: 'Farmers & Collection',
    icon: RiPlantLine,
    items: [
      { to: '/farmers', label: 'Farmers', icon: RiPlantLine, keywords: 'farmer supplier milk collection' },
      { to: '/collection-data', label: 'Collections', icon: RiDropLine, keywords: 'milk entries litre quantity purchase' },
      { to: '/collection-report', label: 'Collection report', icon: RiBarChartBoxLine, keywords: 'report payout summary' },
      { to: '/register-advances', label: 'Advances', icon: RiHandCoinLine, keywords: 'advance loan credit' },
      { to: '/register-payments', label: 'Payments', icon: RiExchangeDollarLine, keywords: 'farmer payment settlement' },
    ],
  },
  {
    id: 'selling',
    label: 'Milk Selling',
    icon: RiStore2Line,
    items: [
      { to: '/selling-members', label: 'Customers', icon: RiUserStarLine, keywords: 'member buyer customer selling' },
      { to: '/selling-entries', label: 'Entries', icon: RiFileTextLine, keywords: 'selling entry litre rate' },
      { to: '/selling-payments', label: 'Payments', icon: RiBankCardLine, keywords: 'collection from customers dues' },
      { to: '/selling-report', label: 'Report', icon: RiFileChartLine, keywords: 'selling report total' },
    ],
  },
  {
    id: 'business',
    label: 'Business',
    icon: RiStackLine,
    items: [
      { to: '/users', label: 'Users', icon: RiGroupLine, keywords: 'accounts block verify export' },
      { to: '/admin-orders', label: 'Orders', icon: RiFileList3Line, keywords: 'store orders' },
      { to: '/products', label: 'Products', icon: RiBox3Line, keywords: 'catalog items' },
      { to: '/product-management', label: 'Product management', icon: RiStackLine, keywords: 'catalog stock categories' },
      { to: '/banners', label: 'Banners', icon: RiGalleryLine, keywords: 'home banner images' },
      { to: '/ads', label: 'Login ads', icon: RiAdvertisementLine, keywords: 'advertisement popup login' },
      { to: '/faqs', label: 'FAQs', icon: RiQuestionLine, keywords: 'help questions content' },
      { to: '/videos', label: 'Videos', icon: RiVideoLine, keywords: 'tutorials youtube content' },
    ],
  },
  {
    id: 'monetization',
    label: 'Monetization',
    icon: RiVipCrownLine,
    items: [
      { to: '/subscriptions', label: 'Plans', icon: RiVipCrownLine, keywords: 'subscription plans pricing' },
      { to: '/active-subscriptions', label: 'Active subscriptions', icon: RiCheckboxCircleLine, keywords: 'subscribers expiry renewal' },
      { to: '/withdrawals', label: 'Withdrawals', icon: RiWallet3Line, keywords: 'payout withdrawal money' },
    ],
  },
  {
    id: 'system',
    label: 'System',
    icon: RiSettings3Line,
    items: [
      { to: '/settings', label: 'Settings', icon: RiSettings3Line, keywords: 'profile preferences' },
      { to: '/payment-settings', label: 'Payment settings', icon: RiBankCardLine, keywords: 'razorpay gateway keys' },
      { to: '/whatsapp-settings', label: 'WhatsApp', icon: RiWhatsappLine, keywords: 'automation messages template' },
      { to: '/notifications', label: 'Notifications', icon: RiNotification3Line, keywords: 'push broadcast send' },
      { to: '/custom-forms', label: 'Custom forms', icon: RiFileTextLine, keywords: 'forms fields' },
      { to: '/social-links', label: 'Social links', icon: RiShareForwardLine, keywords: 'instagram facebook website' },
      { to: '/app-version', label: 'App version', icon: RiSmartphoneLine, keywords: 'release update build' },
    ],
  },
]

export type FlatNavItem = NavItem & { groupLabel: string; groupId: string }

export const flatNavItems: FlatNavItem[] = navGroups.flatMap((group) =>
  group.items.map((item) => ({ ...item, groupLabel: group.label, groupId: group.id }))
)

/** Extra admin routes that exist without their own sidebar entry. */
const aliasRoutes: Record<string, string> = {
  '/purchase': 'Collections',
  '/notifications': 'Notifications',
}

export function findNavItem(pathname: string): FlatNavItem | undefined {
  const direct = flatNavItems.find((item) => item.to === pathname)
  if (direct) return direct
  const aliasLabel = aliasRoutes[pathname]
  return aliasLabel ? flatNavItems.find((item) => item.label === aliasLabel) : undefined
}

export function findNavGroup(pathname: string): NavGroup | undefined {
  return navGroups.find((group) => group.id === findNavItem(pathname)?.groupId)
}

function titleCase(value: string) {
  return value
    .replace(/^\//, '')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase())
}

export function getPageMeta(pathname: string): { title: string; group?: string } {
  const item = findNavItem(pathname)
  if (item) return { title: item.label, group: item.groupLabel }
  if (pathname === '/') return { title: 'Dashboard', group: 'Overview' }
  return { title: titleCase(pathname) || 'Dashboard' }
}
