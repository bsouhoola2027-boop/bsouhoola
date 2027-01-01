# الدليل المعماري لمنصة B.souHooLA (بسهولة) – الإصدار الموحّد (Dual-Schema v2)

هذا المستند يوضح البنية البرمجية المحدثة لمنصة **B.souHooLA (بسهولة)** على نفس مشروع Firebase الحالي (`gen-lang-client-0081759132`) ونفس معرّف حزمة Android (`com.bsouhoola.app`) **دون إنشاء مشروع جديد ودون حذف أي بيانات أو شاشات أو تصميمات قائمة**.

---

## 1. ثوابت المشروع (غير قابلة للتغيير)
- **اسم المشروع:** `B.souHooLA – الصعب بقى بسهولة`
- **Firebase Project ID:** `gen-lang-client-0081759132`
- **Firestore Database ID:** `ai-studio-c7a76599-f1c8-4a27-aee4-4c6776eb498f`
- **Storage Bucket:** `gen-lang-client-0081759132.firebasestorage.app`
- **Android Package Name:** `com.bsouhoola.app`
- **Web Auth Domain:** `gen-lang-client-0081759132.firebaseapp.com`

---

## 2. الطبقات البرمجية الجديدة (Clean Layered Architecture)

تم الفصل بين الإعدادات ونماذج البيانات ومنطق الأعمال دون كسر أي مكوّن واجهة قائم:

- `src/core/config/firebase.ts`: واجهة موحّدة لتهيئة Firebase، وخريطة المجموعات (`COLLECTIONS`) بنظام المخطط المزدوج، ومراقبة حالة الشبكة.
- `src/lib/firebase.ts`: تهيئة Firebase App / Auth / Firestore / Storage بالإضافة إلى دعم اختياري آمن لـ **Firebase App Check** (لا يعمل إلا عند ضبط `VITE_FIREBASE_APP_CHECK_SITE_KEY`).
- `src/domain/models.ts`: جميع نماذج البيانات المعيارية الجديدة (`CustomerRecord`, `ServiceRequest`, `ServiceOffer`, `RatingRecord`, `ProviderBadge`, `ProviderVerificationRecord`, `AdminSettingsRecord`, `ReportRecord`, `AuditLogRecord`) مع الحفاظ على إعادة تصدير `src/types.ts`.
- `src/domain/serviceClassifier.ts`: مصنّف خدمات ذكي محلي (Offline) يفهم الوصف باللغة العربية واللهجة المصرية دون استدعاء أي API مدفوع.
- `src/services/offers.service.ts`: إدارة العروض (`submitServiceOffer`, `acceptServiceOffer`, `subscribeRequestOffers`) بمعرّف حتمي `{requestId}_{providerId}` واختيار ذرّي (Atomic Transaction) يمنع تضارب قبول عرضين.
- `src/services/platform.service.ts`: الشارات (`badges`)، البلاغات (`reports`)، وسجل التدقيق غير القابل للتعديل (`audit_logs`).
- `src/services/migration.service.ts`: محرك ترحيل غير هدّام (Non-Destructive Mirror) متاح للمدير فقط عبر قواعد الأمان، يتيح تشغيل `dryRun: true` أولاً ثم نسخ المجموعات القديمة إلى المجموعات المعيارية دون حذف أو تعديل أي مستند قديم.
- `src/services/index.ts`: نقطة تصدير موحّدة (`barrel`) لجميع الخدمات.

---

## 3. نظام المخطط المزدوج (Zero Data Loss Dual-Schema)

| المجموعة القديمة (محفوظة 100%) | المجموعة المعيارية الجديدة | ملاحظات الأمان |
|---|---|---|
| `users` | `customers` | بدون نسخ الهاتف أو البريد داخل `customers` (يبقيان معزولَين في `users`). |
| `orders` + `orders/{id}/private` | `service_requests` + `service_requests/{id}/private` | بيانات العميل الحساسة مغلقة حتى يتم الاتفاق المتبادل (`mutualAccepted == true`). |
| `orders/{id}/responses` | `offers` | معرّف حتمي `{requestId}_{providerId}` مع `etaMinutes` وسعر تقديري اختياري. |
| `reviews` | `ratings` | تقييم واحد لكل طلب مكتمل ومُثبت. |
| `tickets` | `reports` | متاح للمُبلّغ والإدارة فقط. |
| `providers` | `provider_verifications` | عزل صارم لملفات التحقق (للمالك والإدارة فقط). |
| `settings/platform` | `admin_settings/platform` | مخفي عن العملاء؛ قراءة للإدارة ومقدمي الخدمة المعتمدين فقط. |
| `services` | `service_categories` | إدارة كاملة من الأدمن، قراءة للمفعّل فقط. |
| — | `badges` | تصدر من Cloud Functions أو الإدارة فقط. |
| — | `audit_logs` | **Append-Only**: يمنع التعديل أو الحذف نهائياً من جهة العميل. |

---

## 4. Cloud Functions (`functions/src/index.ts`)

تمت المحافظة على الدوال الحالية دون مساس:
- `onNewOrderNotifyProviders`
- `onOrderMutualAcceptedRecordFee`

وتمت إضافة الدوال الجديدة:
- `onNewServiceRequestNotifyProviders`: توزيع إشعارات `service_requests` لمقدمي الخدمة المعتمدين والمتاحين في نفس التخصص ضمن نطاق 40 كم، مع تنظيف توكنات FCM غير الصالحة.
- `onOfferCreatedNotifyClient`: تحديث `offersCount` وحالة الطلب (`open -> offers_received`) وإشعار العميل فوراً.
- `onRatingCreatedUpdateBadges`: تجميع التقييم بشكل ذرّي (مع منع التكرار عبر سجل `audit_logs`) ومنح شارات `verified_pro` و`trusted_5` و`trusted_25` و`top_rated`.
- `onVerificationUpdatedSyncProvider`: عند مراجعة الإدارة لحالة التوثيق (`approved` / `needs_info` / `rejected`) يتم تحديث `providers/{uid}` ومنح شارة التوثيق وتسجيل الحدث وإشعار الفني.

---

## 5. حدود بيئة التطوير الحالية وما يتطلب خطوة خارجية

1. **بناء Android (`.apk` / `.aab`):** بيئة التنفيذ الحالية لا تحتوي على `JDK` أو `Gradle` أو `Android SDK` أو مفتاح التوقيع (`.jks`) أو `google-services.json`، لذا لا يمكن إنتاج ملف `.apk`/`.aab` أو إعادة بناء مشروع Kotlin/Compose أصلي داخل هذه البيئة. تم الإبقاء على غلاف Capacitor 7 + الإضافة الأصلية `NativeGoogleAuthPlugin.java` في `exports/android-app/` لضمان التوافق مع التحديثات على نفس الحزمة `com.bsouhoola.app`.
2. **نشر الموارد السحابية:**
   - قواعد `firestore.rules` قابلة للنشر المباشر عبر أداة التكامل.
   - نشر `storage.rules` و`functions/` و`Firebase Hosting` يحتاج إلى `FIREBASE_SERVICE_ACCOUNT` (عبر GitHub Actions أو `firebase-tools` محلياً).
3. **إعدادات اختيارية موصى بها في Firebase / Google Cloud Console:**
   - ضبط `VITE_FIREBASE_APP_CHECK_SITE_KEY` لتفعيل App Check على الويب.
   - ضبط `VITE_FIREBASE_VAPID_KEY` لتفعيل Web Push Notifications.
   - التأكد من تسجيل بصمات **SHA-1** و**SHA-256** لشهادة التوقيع الفعلية (ومفتاح Play App Signing إن وُجد) في Firebase Console ثم تحديث `google-services.json` و`GOOGLE_SERVICES_JSON` في GitHub Secrets.
   - إضافة `https://gen-lang-client-0081759132.web.app/__/auth/handler` إلى Authorized redirect URIs لـ OAuth Client عند تفعيل الاستضافة على نطاق `.web.app`.
