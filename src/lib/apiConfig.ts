// Admin API base. Environment settings can override the default backend;
// values may include or omit the trailing /api path. Use /api explicitly to
// opt into a same-origin proxy (such as the Vite dev proxy or Vercel rewrite).
const DEFAULT_ADMIN_API_URL = 'https://milkey-app-server-clone.vercel.app/api';
const configuredBase = [
    __MILKEY_API_URL__,
    import.meta.env.VITE_API_URL,
    import.meta.env.EXPO_PUBLIC_API_URL,
].find((value) => typeof value === 'string' && value.trim())?.trim() || DEFAULT_ADMIN_API_URL;
const baseWithoutTrailingSlashes = configuredBase.replace(/\/+$/, '');

export const API_BASE_URL = /\/api$/i.test(baseWithoutTrailingSlashes)
    ? baseWithoutTrailingSlashes
    : `${baseWithoutTrailingSlashes}/api`;
