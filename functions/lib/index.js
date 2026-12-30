"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.onOrderMutualAcceptedRecordFee = exports.onNewOrderNotifyProviders = void 0;
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-functions/v2/firestore");
admin.initializeApp();
const DATABASE_ID = 'ai-studio-c7a76599-f1c8-4a27-aee4-4c6776eb498f';
const db = admin.firestore();
db.settings({ databaseId: DATABASE_ID });
const ORDER_DISPATCH_RADIUS_KM = 40;
const EGYPT_BOUNDS = {
    minLat: 21.8,
    maxLat: 31.85,
    minLng: 24.6,
    maxLng: 37.1,
};
function isValidCoords(lat, lng) {
    return (typeof lat === 'number' &&
        typeof lng === 'number' &&
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180 &&
        !(lat === 0 && lng === 0));
}
function isInsideEgypt(lat, lng) {
    if (typeof lat !== 'number' || typeof lng !== 'number')
        return false;
    if (!isValidCoords(lat, lng))
        return false;
    return (lat >= EGYPT_BOUNDS.minLat &&
        lat <= EGYPT_BOUNDS.maxLat &&
        lng >= EGYPT_BOUNDS.minLng &&
        lng <= EGYPT_BOUNDS.maxLng);
}
function toRad(deg) {
    return (deg * Math.PI) / 180;
}
function calculateDistanceKm(lat1, lng1, lat2, lng2) {
    const R = 6371.0088;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) *
            Math.cos(toRad(lat2)) *
            Math.sin(dLng / 2) *
            Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
/**
 * Triggered when a new order is created.
 * - Matches ONLY approved, available providers in the EXACT same specialtyId.
 * - Enforces exact 40 km Haversine distance from the client's coordinates.
 * - Uses deterministic doc ID `order_{orderId}_{providerId}` to prevent duplicate notifications.
 * - Sends real Firebase Cloud Messaging (FCM) push notifications ONLY to matched recipients.
 */
exports.onNewOrderNotifyProviders = (0, firestore_1.onDocumentCreated)({
    document: 'orders/{orderId}',
    database: DATABASE_ID,
}, async (event) => {
    const order = event.data?.data();
    const orderId = event.params.orderId;
    if (!order || order.status !== 'new' || !order.serviceId)
        return;
    // Resolve client's exact coordinates from isolated private contact doc, fallback to rounded order coords
    let clientLat = order.orderLat;
    let clientLng = order.orderLng;
    try {
        const contactSnap = await db
            .collection('orders')
            .doc(orderId)
            .collection('private')
            .doc('contact')
            .get();
        if (contactSnap.exists) {
            const contact = contactSnap.data();
            if (isValidCoords(contact?.latitude, contact?.longitude)) {
                clientLat = contact?.latitude;
                clientLng = contact?.longitude;
            }
        }
    }
    catch {
        // Fallback to rounded order coordinates if contact subdoc is unavailable
    }
    const hasClientCoords = isValidCoords(clientLat, clientLng);
    if (hasClientCoords && !isInsideEgypt(clientLat, clientLng)) {
        return;
    }
    // Query strictly approved, available providers in the exact matching specialty
    const providersSnap = await db
        .collection('providers')
        .where('specialtyId', '==', order.serviceId)
        .where('isAvailable', '==', true)
        .where('status', '==', 'approved')
        .limit(200)
        .get();
    const matchedProviderIds = [];
    for (const docSnap of providersSnap.docs) {
        if (docSnap.id === order.clientId)
            continue;
        const p = docSnap.data();
        // Double-check approval & specialty & availability server-side
        if (p.status !== 'approved' || p.isAvailable !== true || p.specialtyId !== order.serviceId) {
            continue;
        }
        if (isValidCoords(p.latitude, p.longitude) && !isInsideEgypt(p.latitude, p.longitude)) {
            continue;
        }
        if (hasClientCoords) {
            if (!isInsideEgypt(p.latitude, p.longitude))
                continue;
            const distKm = calculateDistanceKm(clientLat, clientLng, p.latitude, p.longitude);
            if (distKm > ORDER_DISPATCH_RADIUS_KM)
                continue;
        }
        else if (p.governorate !== order.governorate) {
            continue;
        }
        matchedProviderIds.push(docSnap.id);
    }
    const title = `طلب ${order.serviceName} جديد #${order.orderNumber}`;
    const body = `منطقة ${order.city} – ${order.district}. افتح الطلب للقبول أو الرفض.`;
    // Deduplicated notification writes (deterministic doc ID: order_{orderId}_{providerId})
    const newlyNotifiedIds = [];
    for (const providerId of matchedProviderIds) {
        const notifId = `order_${orderId}_${providerId}`;
        const notifRef = db.collection('notifications').doc(notifId);
        try {
            await notifRef.create({
                recipientId: providerId,
                title,
                body,
                orderId,
                isRead: false,
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
            });
            newlyNotifiedIds.push(providerId);
        }
        catch (err) {
            const code = err?.code;
            // ALREADY_EXISTS (6) means this provider was already notified for this exact order
            if (code !== 6 && code !== 'already-exists') {
                console.error('Failed to create notification:', notifId, err);
            }
        }
    }
    // Update notifiedProviderCount on order header (server-side authoritative count)
    try {
        await db.collection('orders').doc(orderId).update({
            notifiedProviderCount: matchedProviderIds.length,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
    }
    catch {
        // Non-blocking if order already transitioned
    }
    // Send real FCM push notifications strictly to matched newly-notified providers
    const targetIds = newlyNotifiedIds.length > 0 ? newlyNotifiedIds : [];
    if (targetIds.length === 0)
        return;
    const tokenRecords = [];
    const tokenSnaps = await Promise.all(targetIds.map((uid) => db.collection('fcmTokens').doc(uid).get()));
    tokenSnaps.forEach((snap) => {
        if (!snap.exists)
            return;
        const tokens = snap.data()?.tokens || [];
        tokens.forEach((token) => {
            if (typeof token === 'string' && token.length > 10) {
                tokenRecords.push({ uid: snap.id, token });
            }
        });
    });
    if (tokenRecords.length === 0)
        return;
    // FCM sendEachForMulticast accepts up to 500 tokens per batch
    for (let i = 0; i < tokenRecords.length; i += 500) {
        const slice = tokenRecords.slice(i, i + 500);
        try {
            const response = await admin.messaging().sendEachForMulticast({
                tokens: slice.map((r) => r.token),
                notification: {
                    title,
                    body,
                },
                data: {
                    orderId,
                    serviceId: String(order.serviceId),
                    type: 'new_order',
                },
            });
            // Clean up unregistered/invalid tokens
            const staleByUid = new Map();
            response.responses.forEach((res, idx) => {
                if (res.success)
                    return;
                const errCode = res.error?.code || '';
                if (errCode === 'messaging/registration-token-not-registered' ||
                    errCode === 'messaging/invalid-registration-token') {
                    const rec = slice[idx];
                    const list = staleByUid.get(rec.uid) || [];
                    list.push(rec.token);
                    staleByUid.set(rec.uid, list);
                }
            });
            for (const [uid, staleTokens] of staleByUid.entries()) {
                await db.collection('fcmTokens').doc(uid).update({
                    tokens: admin.firestore.FieldValue.arrayRemove(...staleTokens),
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                }).catch(() => { });
            }
        }
        catch (err) {
            console.error('FCM multicast send error:', err);
        }
    }
});
/**
 * Triggered when an order transitions to mutualAccepted == true.
 * Records the provider fee from /settings/platform server-side (never visible to clients).
 */
exports.onOrderMutualAcceptedRecordFee = (0, firestore_1.onDocumentUpdated)({
    document: 'orders/{orderId}',
    database: DATABASE_ID,
}, async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after)
        return;
    if (!before.mutualAccepted && after.mutualAccepted && after.acceptedProviderId) {
        const feeRef = db.collection('providerFees').doc(event.params.orderId);
        const existingFee = await feeRef.get();
        if (existingFee.exists)
            return;
        const settingsSnap = await db.collection('settings').doc('platform').get();
        const amountEgp = settingsSnap.exists
            ? Number(settingsSnap.data()?.providerFeeEgp ?? 10)
            : 10;
        await feeRef.set({
            orderId: event.params.orderId,
            orderNumber: after.orderNumber,
            providerId: after.acceptedProviderId,
            providerName: after.acceptedProviderName || '',
            providerCode: after.acceptedProviderCode || 0,
            amountEgp,
            status: 'due',
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
    }
});
//# sourceMappingURL=index.js.map