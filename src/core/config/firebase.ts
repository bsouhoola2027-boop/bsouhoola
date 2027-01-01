/**
 * B.souHooLA – Core Firebase Entry Point
 * Re-exports the single unified Firebase app, Auth, Firestore (named DB), Storage,
 * and Google provider shared identically across Web & Android Capacitor.
 *
 * Also exposes safe offline/network watchers and optional App Check bootstrap.
 */
export {
  ADMIN_EMAIL,
  ADMIN_PHONE,
  app,
  auth,
  db,
  FIREBASE_CONFIG,
  formatFirestoreErrorAr,
  googleProvider,
  handleFirestoreError,
  isAdminLoginIdentifier,
  OperationType,
  resolveLoginAuthTarget,
  storage,
  testConnection,
  type FirestoreErrorInfo,
  type ResolvedLoginTarget,
} from '../../lib/firebase';

export const FIRESTORE_DATABASE_ID = 'ai-studio-c7a76599-f1c8-4a27-aee4-4c6776eb498f';
export const ANDROID_PACKAGE_ID = 'com.bsouhoola.app';

/**
 * Canonical Firestore collection names (new organized schema).
 * Legacy collections remain active and untouched until Admin verifies migration.
 */
export const COLLECTIONS = {
  // Canonical collections
  users: 'users',
  providers: 'providers',
  customers: 'customers',
  serviceCategories: 'service_categories',
  services: 'services',
  serviceRequests: 'service_requests',
  offers: 'offers',
  notifications: 'notifications',
  ratings: 'ratings',
  badges: 'badges',
  providerVerifications: 'provider_verifications',
  adminSettings: 'admin_settings',
  reports: 'reports',
  auditLogs: 'audit_logs',
  // Legacy / system collections (preserved for zero data loss)
  legacyOrders: 'orders',
  legacyReviews: 'reviews',
  legacyTickets: 'tickets',
  legacySettings: 'settings',
  partsShops: 'partsShops',
  providerFees: 'providerFees',
  advertisements: 'advertisements',
  admins: 'admins',
  meta: 'meta',
  userCodes: 'userCodes',
  phoneIndex: 'phoneIndex',
  emailIndex: 'emailIndex',
  fcmTokens: 'fcmTokens',
} as const;

export function isOnlineNow(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

export function watchNetworkStatus(onChange: (online: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleOnline = () => onChange(true);
  const handleOffline = () => onChange(false);
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  return () => {
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
  };
}
