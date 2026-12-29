# مجلد الإصدار النهائي – `exports/android-app/release/`

هذا المجلد مخصص لحفظ ملفات الإصدار النهائية بعد تشغيل البناء الفعلي عبر **GitHub Actions** أو **Android Studio** أو `build-android.sh` / `build-android.ps1`:
- `bsouhoola-release.apk` — ملف APK موقّع وجاهز للتثبيت على هواتف Android.
- `bsouhoola-release.aab` — ملف AAB موقّع وجاهز للرفع على Google Play Console.
- *(في حال عدم توفر مفتاح التوقيع بعد)*: `bsouhoola-debug.apk` للتثبيت والتجربة المباشرة + نسخ Release موسومة بـ `-unsigned`.

> **حالة البحث عن مفتاح التوقيع الأصلي:** تم فحص المشروع بالكامل ولم يُعثر على أي ملف `.jks` أو `.keystore` أو `key.properties` أو `google-services.json` سابق، ولم يتم إنشاء أي مفتاح جديد أو وهمي حفاظاً على هوية وتحديثات التطبيق المستقبلية.
