import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  COLLECTIONS,
  db,
  handleFirestoreError,
  OperationType,
} from '../core/config/firebase';
import type { ServiceOffer } from '../domain/models';

export interface SubmitOfferInput {
  requestId: string;
  requestNumber: number;
  clientId: string;
  providerName: string;
  providerCode: number;
  serviceId: string;
  etaMinutes: number;
  estimatedPriceEgp?: number;
  note?: string;
}

/**
 * Creates or updates a provider's single offer for a given service request.
 * Deterministic doc ID `{requestId}_{providerId}` prevents duplicate offers per provider.
 */
export async function submitServiceOffer(input: SubmitOfferInput): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('يجب تسجيل الدخول كمقدم خدمة معتمد أولاً.');

  const eta = Math.max(5, Math.min(1440, Math.round(input.etaMinutes)));
  const offerId = `${input.requestId}_${user.uid}`;
  const offerRef = doc(db, COLLECTIONS.offers, offerId);

  const optionalFields: Record<string, unknown> = {};
  if (typeof input.estimatedPriceEgp === 'number' && Number.isFinite(input.estimatedPriceEgp)) {
    optionalFields.estimatedPriceEgp = Math.max(0, Math.min(100000, Math.round(input.estimatedPriceEgp)));
  }
  if (input.note?.trim()) {
    optionalFields.note = input.note.trim().slice(0, 400);
  }

  try {
    const existingSnap = await getDoc(offerRef);
    if (existingSnap.exists()) {
      await updateDoc(offerRef, {
        etaMinutes: eta,
        status: 'pending',
        ...optionalFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(offerRef, {
        requestId: input.requestId,
        requestNumber: input.requestNumber,
        clientId: input.clientId,
        providerId: user.uid,
        providerName: input.providerName.trim().slice(0, 100),
        providerCode: input.providerCode,
        serviceId: input.serviceId.slice(0, 80),
        etaMinutes: eta,
        ...optionalFields,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.offers}/${offerId}`);
  }
  return offerId;
}

/**
 * Atomically selects a winning offer for a service request, unlocking mutual acceptance
 * while rejecting competing pending offers in the same request.
 */
export async function acceptServiceOffer(params: {
  requestId: string;
  offerId: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');

  const requestRef = doc(db, COLLECTIONS.serviceRequests, params.requestId);
  const selectedOfferRef = doc(db, COLLECTIONS.offers, params.offerId);

  try {
    await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(requestRef);
      const offerSnap = await tx.get(selectedOfferRef);
      if (!reqSnap.exists()) throw new Error('الطلب غير موجود.');
      if (!offerSnap.exists()) throw new Error('العرض غير موجود.');

      const reqData = reqSnap.data();
      const offerData = offerSnap.data() as ServiceOffer;
      if (reqData.clientId !== user.uid) {
        throw new Error('لا تملك صلاحية اختيار العرض لهذا الطلب.');
      }

      tx.update(selectedOfferRef, {
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });
      tx.update(requestRef, {
        status: 'assigned',
        mutualAccepted: true,
        selectedOfferId: params.offerId,
        selectedProviderId: offerData.providerId,
        selectedProviderName: offerData.providerName,
        estimatedArrivalMin: offerData.etaMinutes,
        updatedAt: serverTimestamp(),
      });
    });

    // Reject other pending offers outside the core transaction (non-blocking cleanup)
    const othersSnap = await getDocs(
      query(
        collection(db, COLLECTIONS.offers),
        where('requestId', '==', params.requestId),
        where('status', '==', 'pending'),
        limit(50),
      ),
    );
    if (!othersSnap.empty) {
      const batch = writeBatch(db);
      othersSnap.docs.forEach((d) => {
        if (d.id !== params.offerId) {
          batch.update(d.ref, { status: 'rejected', updatedAt: serverTimestamp() });
        }
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.offers}/${params.offerId}`);
  }
}

export function subscribeRequestOffers(
  requestId: string,
  onData: (offers: ServiceOffer[]) => void,
  onError?: (err: Error) => void,
): () => void {
  const q = query(
    collection(db, COLLECTIONS.offers),
    where('requestId', '==', requestId),
    orderBy('createdAt', 'desc'),
    limit(50),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ServiceOffer, 'id'>) })));
    },
    (err) => {
      onError?.(err);
    },
  );
}
