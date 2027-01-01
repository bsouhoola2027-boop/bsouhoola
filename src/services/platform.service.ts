import {
  addDoc,
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import {
  auth,
  COLLECTIONS,
  db,
  handleFirestoreError,
  OperationType,
} from '../core/config/firebase';
import type { AuditLogRecord, BadgeType, ProviderBadge, ReportRecord } from '../domain/models';
import { BADGE_LABELS_AR } from '../domain/models';

export function computeEarnedBadgeTypes(stats: {
  isApproved: boolean;
  completedOrders: number;
  ratingSum: number;
  ratingCount: number;
}): BadgeType[] {
  const earned: BadgeType[] = [];
  if (stats.isApproved) earned.push('verified_pro');
  if (stats.completedOrders >= 5) earned.push('trusted_5');
  if (stats.completedOrders >= 25) earned.push('trusted_25');
  if (stats.ratingCount >= 3 && stats.ratingSum / stats.ratingCount >= 4.5) {
    earned.push('top_rated');
  }
  return earned;
}

export function describeBadge(type: BadgeType) {
  return BADGE_LABELS_AR[type];
}

export async function fetchProviderBadges(providerId: string): Promise<ProviderBadge[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, COLLECTIONS.badges),
        where('providerId', '==', providerId),
        limit(20),
      ),
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProviderBadge, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTIONS.badges);
  }
}

export async function submitReport(input: {
  reporterName: string;
  reporterCode: number;
  targetType: ReportRecord['targetType'];
  targetId?: string;
  subject: string;
  description: string;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('يجب تسجيل الدخول لإرسال بلاغ.');

  const payload: Record<string, unknown> = {
    reporterId: user.uid,
    reporterName: input.reporterName.trim().slice(0, 100),
    reporterCode: input.reporterCode,
    targetType: input.targetType,
    subject: input.subject.trim().slice(0, 140),
    description: input.description.trim().slice(0, 1500),
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.targetId?.trim()) payload.targetId = input.targetId.trim().slice(0, 128);

  try {
    const ref = await addDoc(collection(db, COLLECTIONS.reports), payload);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, COLLECTIONS.reports);
  }
}

export async function recordAuditLog(params: {
  actorRole: AuditLogRecord['actorRole'];
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await addDoc(collection(db, COLLECTIONS.auditLogs), {
      actorUid: user.uid,
      actorRole: params.actorRole,
      action: params.action.slice(0, 80),
      targetCollection: params.targetCollection.slice(0, 80),
      targetId: params.targetId.slice(0, 128),
      summary: params.summary.slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Audit log failures must never crash user operations
  }
}

export async function fetchRecentAuditLogs(maxCount = 50): Promise<AuditLogRecord[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, COLLECTIONS.auditLogs),
        orderBy('createdAt', 'desc'),
        limit(Math.min(100, Math.max(1, maxCount))),
      ),
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTIONS.auditLogs);
  }
}
