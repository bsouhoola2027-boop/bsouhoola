# ربط النطاق `bsouhoola.com` بموقع بسهولة B.souHoolA

## 1. إعدادات DNS لدى مسجل النطاق
اختر الإعدادات المناسبة حسب الاستضافة التي ستعتمدها:

### الخيار أ: Firebase Hosting (موصى به — متوافق مباشرة مع قاعدة البيانات الحالية)
1. افتح Firebase Console ← مشروع `gen-lang-client-0081759132` ← **Hosting** ← **Add custom domain**.
2. أدخل `bsouhoola.com` وأضف السجلات التي يعرضها لك Firebase:
   - **A Record**: `@` ← عنوان IP الخاص بـ Firebase Hosting.
   - **TXT Record**: `@` ← سجل التحقق (`hosting-site=...`).
3. أضف أيضاً `www.bsouhoola.com` مع تحويله إلى `bsouhoola.com`.

### الخيار ب: Vercel
- **A Record**: `@` ← `76.76.21.21`
- **CNAME**: `www` ← `cname.vercel-dns.com`

### الخيار ج: Netlify
- **A Record**: `@` ← `75.2.60.5`
- **CNAME**: `www` ← `<your-site>.netlify.app`

### الخيار د: استضافة cPanel أو VPS (Nginx)
- وجّه سجل **A** للنطاق `@` و `www` إلى عنوان IP الخاص بالسيرفر.
- ارفع محتويات مجلد `dist/` داخل `public_html/` (مع ملف `.htaccess` الموجود في `hosting-configs/.htaccess`).

## 2. خطوة إلزامية بعد ربط النطاق (Firebase Authentication)
حتى يعمل تسجيل الدخول بـ Google والهاتف على النطاق الجديد:
1. افتح Firebase Console ← **Authentication** ← **Settings** ← **Authorized domains**.
2. اضغط **Add domain** وأضف:
   - `bsouhoola.com`
   - `www.bsouhoola.com`
3. تأكد من تفعيل HTTPS/SSL لأن خدمات تحديد الموقع (GPS) وتسجيل الدخول تتطلب HTTPS.
