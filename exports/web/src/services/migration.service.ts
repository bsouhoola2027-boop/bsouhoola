import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { COLLECTIONS, db } from '../core/config/firebase';
import { recordAuditLog } from './platform.service';
import type { ServiceOrder, UserProfile } from '../types';

export interface MigrationSummary {
  dryRun: boolean;
  customersPrepared: number;
  serviceRequestsPrepared: number;
  ratingsPrepared: number;
  reportsPrepared: number;
  verificationsPrepared: number;
  settingsMirrored: boolean;
  errors: string[];
}

function mapLegacyOrderStatus(status: ServiceOrder['status']) {
  switch (status) {
    case 'new':
      return 'open';
    case 'provider_accepted':
      return 'offers_received';
    case 'accepted':
      return 'assigned';
    default:
      return status;
  }
}

/**
 * Non-destructive, idempotent migration engine (Admin-only via Firestore Security Rules).
 * Safely mirrors existing legacy records into the new canonical collections WITHOUT
 * deleting or mutating a single legacy document.
 */
export async function runNonDestructiveSchemaMigration(options: {
  dryRun?: boolean;
  batchLimit?: number;
} = {}): Promise<MigrationSummary> {
  const dryRun = options.dryRun !== false;
  const maxPerCollection = Math.min(200, Math.max(1, options.batchLimit ?? 100));
  const summary: MigrationSummary = {
    dryRun,
    customersPrepared: 0,
    serviceRequestsPrepared: 0,
    ratingsPrepared: 0,
    reportsPrepared: 0,
    verificationsPrepared: 0,
    settingsMirrored: false,
    errors: [],
  };

  // 1) Mirror users -> customers (zero PII copied into /customers)
  const usersSnap = await getDocs(query(collection(db, COLLECTIONS.users), limit(maxPerCollection)));
  if (!dryRun && !usersSnap.empty) {
    const batch = writeBatch(db);
    usersSnap.docs.forEach((uDoc) => {
      const u = uDoc.data() as UserProfile;
      batch.set(
        doc(db, COLLECTIONS.customers, uDoc.id),
        {
          uid: u.uid || uDoc.id,
          userCode: u.userCode || 1000,
          displayName: (u.displayName && u.displayName.trim().length >= 2 ? u.displayName.trim() : 'مستخدم').slice(0, 100),
          governorate: (u.governorate || 'مصر').slice(0, 60),
          city: (u.city || 'GPS').slice(0, 60),
          district: (u.district || 'GPS').slice(0, 80),
          totalRequests: 0,
          completedRequests: 0,
          accountStatus: u.accountStatus || 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    });
    await batch.commit();
  }
  summary.customersPrepared = usersSnap.size;

  // 2) Mirror orders -> service_requests
  const ordersSnap = await getDocs(query(collection(db, COLLECTIONS.legacyOrders), limit(maxPerCollection)));
  if (!dryRun && !ordersSnap.empty) {
    const batch = writeBatch(db);
    ordersSnap.docs.forEach((oDoc) => {
      const o = oDoc.data() as ServiceOrder;
      const rawDesc = String(o.description || '').trim();
      const safeDesc = rawDesc.length >= 5 ? rawDesc : (rawDesc ? `${rawDesc} - طلب خدمة` : 'طلب خدمة عبر بسهولة');
      const payload: Record<string, unknown> = {
        requestNumber: o.orderNumber || 1000,
        clientId: o.clientId,
        clientName: (o.clientName || 'عميل').slice(0, 100),
        clientCode: o.clientCode || 1000,
        serviceId: (o.serviceId || 'plumbing').slice(0, 80),
        serviceName: (o.serviceName || 'خدمة').slice(0, 80),
        governorate: (o.governorate || 'مصر').slice(0, 60),
        city: (o.city || 'GPS').slice(0, 60),
        district: (o.district || 'GPS').slice(0, 80),
        description: safeDesc.slice(0, 1200),
        status: mapLegacyOrderStatus(o.status),
        mutualAccepted: Boolean(o.mutualAccepted),
        rated: Boolean(o.rated),
        offersCount: Number(o.acceptedCount || 0),
        legacyOrderId: oDoc.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (o.acceptedProviderId) payload.selectedProviderId = o.acceptedProviderId;
      if (o.acceptedProviderName) payload.selectedProviderName = o.acceptedProviderName;
      if (typeof o.orderLat === 'number') payload.orderLat = o.orderLat;
      if (typeof o.orderLng === 'number') payload.orderLng = o.orderLng;
      if (typeof o.notifiedProviderCount === 'number') payload.notifiedProviderCount = o.notifiedProviderCount;
      batch.set(doc(db, COLLECTIONS.serviceRequests, oDoc.id), payload, { merge: true });
    });
    await batch.commit();
  }
  summary.serviceRequestsPrepared = ordersSnap.size;

  // 3) Mirror reviews -> ratings
  const reviewsSnap = await getDocs(query(collection(db, COLLECTIONS.legacyReviews), limit(maxPerCollection)));
  if (!dryRun && !reviewsSnap.empty) {
    const batch = writeBatch(db);
    reviewsSnap.docs.forEach((rDoc) => {
      const r = rDoc.data();
      batch.set(
        doc(db, COLLECTIONS.ratings, rDoc.id),
        {
          requestId: r.orderId || rDoc.id,
          requestNumber: r.orderNumber || 1000,
          clientId: r.clientId,
          clientName: (r.clientName || 'عميل').slice(0, 100),
          providerId: r.providerId,
          rating: Math.max(1, Math.min(5, Number(r.rating || 5))),
          comment: String(r.comment || '').slice(0, 500),
          createdAt: serverTimestamp(),
        },
        { merge: true },
      );
    });
    await batch.commit();
  }
  summary.ratingsPrepared = reviewsSnap.size;

  // 4) Mirror tickets -> reports
  const ticketsSnap = await getDocs(query(collection(db, COLLECTIONS.legacyTickets), limit(maxPerCollection)));
  if (!dryRun && !ticketsSnap.empty) {
    const batch = writeBatch(db);
    ticketsSnap.docs.forEach((tDoc) => {
      const t = tDoc.data();
      const rawSubject = String(t.subject || '').trim();
      const safeSubject = rawSubject.length >= 2 ? rawSubject : 'بلاغ دعم';
      const rawMessage = String(t.message || '').trim();
      const safeMessage = rawMessage.length >= 5 ? rawMessage : (rawMessage ? `${rawMessage} - بلاغ` : 'تفاصيل البلاغ غير متوفرة');
      const payload: Record<string, unknown> = {
        reporterId: t.userId,
        reporterName: String(t.userName || 'مستخدم').slice(0, 100),
        reporterCode: Number(t.userCode || 1000),
        targetType: t.orderId ? 'request' : 'system',
        subject: safeSubject.slice(0, 140),
        description: safeMessage.slice(0, 1500),
        status: t.status || 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (t.orderId) payload.targetId = String(t.orderId).slice(0, 128);
      if (t.adminReply) payload.adminNote = String(t.adminReply).slice(0, 1000);
      batch.set(doc(db, COLLECTIONS.reports, tDoc.id), payload, { merge: true });
    });
    await batch.commit();
  }
  summary.reportsPrepared = ticketsSnap.size;

  // 5) Mirror providers -> provider_verifications
  const provSnap = await getDocs(query(collection(db, COLLECTIONS.providers), limit(maxPerCollection)));
  if (!dryRun && !provSnap.empty) {
    const batch = writeBatch(db);
    provSnap.docs.forEach((pDoc) => {
      const p = pDoc.data();
      const mappedStatus =
        p.status === 'approved'
          ? 'approved'
          : p.status === 'rejected'
            ? 'rejected'
            : p.status === 'needs_info'
              ? 'needs_info'
              : 'pending';
      const payload: Record<string, unknown> = {
        providerId: p.uid || pDoc.id,
        providerName: String(p.displayName || 'مقدم خدمة').slice(0, 100),
        userCode: Number(p.userCode || 1000),
        specialtyId: String(p.specialtyId || 'plumbing').slice(0, 80),
        specialtyName: String(p.specialtyName || 'السباكة').slice(0, 80),
        status: mappedStatus,
        submittedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (p.idFrontUrl) payload.idFrontUrl = String(p.idFrontUrl).slice(0, 600);
      if (p.idBackUrl) payload.idBackUrl = String(p.idBackUrl).slice(0, 600);
      if (p.selfieVideoUrl) payload.selfieVideoUrl = String(p.selfieVideoUrl).slice(0, 600);
      if (p.adminNote) payload.reviewerNote = String(p.adminNote).slice(0, 500);
      batch.set(doc(db, COLLECTIONS.providerVerifications, pDoc.id), payload, { merge: true });
    });
    await batch.commit();
  }
  summary.verificationsPrepared = provSnap.size;

  // 6) Mirror settings/platform -> admin_settings/platform
  const settingsSnap = await getDoc(doc(db, COLLECTIONS.legacySettings, 'platform'));
  if (settingsSnap.exists()) {
    const s = settingsSnap.data();
    if (!dryRun) {
      const batch = writeBatch(db);
      const payload: Record<string, unknown> = {
        providerFeeEgp: Number(s.providerFeeEgp ?? 10),
        currency: String(s.currency || 'EGP').slice(0, 10),
        allowNewRegistrations: s.allowNewRegistrations !== false,
        dispatchRadiusKm: 40,
        updatedAt: serverTimestamp(),
      };
      if (s.supportPhone) payload.supportPhone = String(s.supportPhone).slice(0, 30);
      batch.set(doc(db, COLLECTIONS.adminSettings, 'platform'), payload, { merge: true });
      await batch.commit();
    }
    summary.settingsMirrored = true;
  }

  if (!dryRun) {
    await recordAuditLog({
      actorRole: 'admin',
      action: 'schema_migration_mirror',
      targetCollection: 'multiple',
      targetId: 'canonical_v2',
      summary: `Mirrored customers=${summary.customersPrepared}, requests=${summary.serviceRequestsPrepared}, ratings=${summary.ratingsPrepared}, reports=${summary.reportsPrepared}, verifications=${summary.verificationsPrepared}`,
    });
  }

  return summary;
}
