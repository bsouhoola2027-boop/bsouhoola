#!/usr/bin/env bash
set -euo pipefail

echo "=== B.souHooLA – بناء تطبيق Android APK & AAB ==="
echo "1) التحقق من JDK 21..."
java -version

echo "2) تثبيت حزم Capacitor 7.6.11 ومزامنة Android..."
npm install --no-audit --no-fund
npx cap sync android
npx cap doctor

echo "3) تشغيل Gradle Wrapper (8.11.1)..."
chmod +x ./android/gradlew
mkdir -p release

if [ -f "android/key.properties" ]; then
  echo "4) بناء Release APK + Release AAB الموقّعين..."
  env --chdir=android ./gradlew assembleRelease bundleRelease --no-daemon
  cp android/app/build/outputs/apk/release/app-release.apk release/bsouhoola-release.apk
  cp android/app/build/outputs/bundle/release/app-release.aab release/bsouhoola-release.aab
  echo "تم حفظ الملفات النهائية الموقّعة داخل exports/android-app/release/:"
  ls -lh release/bsouhoola-release.apk release/bsouhoola-release.aab
else
  echo "4) تنبيه: android/key.properties غير موجود — جاري بناء Debug APK القابل للتثبيت + Release غير موقّع..."
  env --chdir=android ./gradlew assembleDebug assembleRelease bundleRelease --no-daemon
  cp android/app/build/outputs/apk/debug/app-debug.apk release/bsouhoola-debug.apk
  cp android/app/build/outputs/apk/release/app-release-unsigned.apk release/bsouhoola-release-unsigned.apk
  cp android/app/build/outputs/bundle/release/app-release.aab release/bsouhoola-release-unsigned.aab
  ls -lh release/
fi
