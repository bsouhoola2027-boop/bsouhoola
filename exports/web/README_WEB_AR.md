# نسخة الويب المستقلة – B.souHoolA (بسهولة)

هذا المجلد يحتوي على **موقع الويب الكامل الجاهز للنشر** بنفس شاشات ووظائف وتصميم المشروع الأصلي (العميل، مقدم الخدمة، محلات قطع الغيار، ولوحة الإدارة)، ومتصلاً بنفس قاعدة بيانات Firebase:
- **Project ID:** `gen-lang-client-0081759132`
- **Firestore Database ID:** `ai-studio-c7a76599-f1c8-4a27-aee4-4c6776eb498f`
- **Storage Bucket:** `gen-lang-client-0081759132.firebasestorage.app`

## محتويات المجلد
- `dist/` — نسخة الإنتاج المبنية فعلياً وجاهزة للرفع الفوري على أي استضافة.
- `src/` و `public/` — الشيفرة المصدرية الكاملة وجميع الصور والأيقونات (50 خدمة + أيقونات العلامة التجارية).
- `functions/` — الوظائف السحابية لإرسال الإشعارات المستهدفة وحساب رسوم مقدم الخدمة.
- `firestore.rules` و `firestore.indexes.json` و `storage.rules` و `firebase-blueprint.json` — قواعد الأمان ومخطط قاعدة البيانات.
- `firebase.json` و `vercel.json` و `netlify.toml` — إعدادات النشر الجاهزة.
- `hosting-configs/` — ملفات `.htaccess` (cPanel/Apache)، `nginx-bsouhoola.conf` (VPS)، ودليل ربط النطاق `bsouhoola.com`.

## التشغيل والتعديل محلياً
```bash
npm install
npm run dev      # يعمل على http://localhost:3000
npm run lint     # فحص TypeScript
npm run build    # إعادة بناء مجلد dist/
```

## النشر السريع
### 1. عبر Firebase Hosting
```bash
npm install -g firebase-tools
firebase login
firebase deploy --only hosting
```
(ولنشر القواعد والوظائف السحابية: `firebase deploy --only firestore:rules,firestore:indexes,storage,functions` بعد بناء `functions/` via `cd functions && npm install && npm run build`).

### 2. عبر Vercel أو Netlify
- ارفع محتويات مجلد `exports/web/` إلى مستودع Git أو اربطه مباشرةً بـ Vercel/Netlify.
- الإعدادات جاهزة تلقائياً في `vercel.json` و `netlify.toml`.

### 3. عبر cPanel أو VPS
- ارفع **محتويات** مجلد `dist/` (بما في ذلك `hosting-configs/.htaccess`) إلى `public_html/`.
- لمزيد من التفاصيل حول ربط النطاق `bsouhoola.com`، راجع `hosting-configs/DNS_BSOUHOOLA_COM_AR.md`.

## ملاحظات أمان وتشغيل مهمة
- لم يتم وضع أي كلمات مرور أو مفاتيح سرية خاصة في هذا المجلد.
- ملف `firebase-applet-config.json` يحتوي على إعدادات Firebase العمومية المخصصة للمتصفح فقط، والحماية الفعلية تعتمد على `firestore.rules` و `storage.rules`.
- لا تنسَ إضافة `bsouhoola.com` و `www.bsouhoola.com` داخل **Firebase Console → Authentication → Settings → Authorized domains**.
- لتفعيل إشعارات الدفع للويب (FCM)، أضف متغير البيئة `VITE_FIREBASE_VAPID_KEY` قبل إعادة البناء.
