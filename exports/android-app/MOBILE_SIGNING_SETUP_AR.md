# تجهيز توقيع تطبيق B.souHooLA من الهاتف فقط (بدون كمبيوتر)

هذه الطريقة تعمل **بالكامل من متصفح الهاتف** عبر GitHub بدون تثبيت Java أو OpenSSL أو Termux، وبدون رفع أي مفتاح أو كلمة مرور إلى المستودع العام.

> **مهم جداً:** لا تُفعّل إنشاء مفتاح جديد إذا كان التطبيق قد رُفع بالفعل على **Google Play** بمفتاح سابق؛ في تلك الحالة أضف أسرار المفتاح الأصلي الأربعة مباشرة في GitHub Secrets.

---

## الخطوة 1: إنشاء Token مؤقت من الهاتف
1. افتح متصفح الهاتف على GitHub وسجّل الدخول.
2. ادخل إلى: **صورة حسابك → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
3. اختر:
   - **Expiration:** 7 أيام (أو أقل).
   - **Repository access:** **Only select repositories** → اختر مستودع مشروع **B.souHooLA**.
   - **Repository permissions → Secrets:** اختر **Read and write**.
4. اضغط **Generate token** وانسخ الـ Token مباشرة.

## الخطوة 2: إضافته كـ Secret مؤقت داخل المستودع
1. افتح مستودع المشروع → **Settings → Secrets and variables → Actions → New repository secret**.
2. الاسم: `KEYSTORE_ADMIN_TOKEN`
3. القيمة: الصق الـ Token الذي نسخته، ثم اضغط **Add secret**.

## الخطوة 3: تشغيل التوليد والتوقيع وبناء APK وAAB تلقائياً
1. افتح تبويب **Actions** داخل المستودع.
2. اختر **Setup Signing & Build B.souHooLA Android Release APK & AAB**.
3. اضغط **Run workflow** وفعّل:
   - ✅ `generate_keystore_if_missing` = **true**
   - `preferred_key_alias` = `bsouhoola`
4. انتظر حتى ينجح التشغيل (عادة 4–8 دقائق).

**ماذا سيفعل GitHub تلقائياً؟**
- ينشئ ملف `bsouhoola-release.jks` (`PKCS12 / RSA 2048`) وكلمة مرور عشوائية قوية جداً (لا تُطبع في السجلات).
- يشفّر ويحفظ تلقائياً متغيرات GitHub Secrets الأربعة داخل مستودعك:
  - `ANDROID_KEYSTORE_BASE64`
  - `ANDROID_STORE_PASSWORD`
  - `ANDROID_KEY_ALIAS`
  - `ANDROID_KEY_PASSWORD`
- يربط المفتاح بـ Gradle ويبني **Signed Release APK** و**Signed Release AAB** ويتحقق من التوقيع وتطابق بصمة `SHA-256`.
- يرفع الملفين للتحميل المباشر من قسم **Summary / Artifacts** باسم `bsouhoola-release-apk` و`bsouhoola-release-aab`.
- يحذف جميع الملفات المؤقتة من السيرفر فوراً.

## الخطوة 4: خطوة الأمان الأخيرة (مهمة)
بعد نجاح التشغيل وحفظ الأسرار الأربعة:
1. احذف السر المؤقت `KEYSTORE_ADMIN_TOKEN` من **Settings → Secrets and variables → Actions**.
2. ألغِ (Delete/Revoke) الـ Token المؤقت من **Developer settings → Fine-grained tokens**.
3. من الآن فصاعداً، استخدم Workflow **Build B.souHooLA Android Release APK & AAB** في أي وقت لبناء وتحديث إصدارات موقعة بنفس المفتاح تلقائياً.

*(اختياري لإشعارات FCM الأصلية: أضف أيضاً ملف `google-services.json` لحزمة `com.bsouhoola.app` محوّلاً إلى Base64 داخل Secret باسم `GOOGLE_SERVICES_JSON`).*
