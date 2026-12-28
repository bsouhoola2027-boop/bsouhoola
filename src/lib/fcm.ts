import { arrayUnion, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import { app, db } from './firebase';

/**
 * Registers the current browser device's Firebase Cloud Messaging (FCM) token
 * into /fcmTokens/{uid} so Cloud Functions can push real targeted order alerts.
 * Silently no-ops if push notifications or VITE_FIREBASE_VAPID_KEY are unavailable.
 */
export async function registerFcmTokenIfSupported(uid: string): Promise<string | null> {
  if (!uid || typeof window === 'undefined') return null;
  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined;
  if (!vapidKey) return null;
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return null;

  try {
    const supported = await isSupported();
    if (!supported) return null;

    if (Notification.permission === 'denied') return null;
    if (Notification.permission !== 'granted') return null;

    const messaging = getMessaging(app);
    const token = await getToken(messaging, { vapidKey });
    if (!token) return null;

    const tokenRef = doc(db, 'fcmTokens', uid);
    const existing = await getDoc(tokenRef);
    if (existing.exists()) {
      const current = (existing.data()?.tokens as string[] | undefined) || [];
      if (!current.includes(token) && current.length < 10) {
        await updateDoc(tokenRef, {
          tokens: arrayUnion(token),
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      await setDoc(tokenRef, {
        uid,
        tokens: [token],
        updatedAt: serverTimestamp(),
      });
    }
    return token;
  } catch {
    return null;
  }
}
