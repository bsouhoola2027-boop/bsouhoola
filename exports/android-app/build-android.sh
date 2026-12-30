#!/usr/bin/env bash
set -euo pipefail

MODE="${1:-release}"

echo "=== B.souHooLA – بناء تطبيق Android APK & AAB ==="
echo "1) التحقق من JDK 21..."
java -version

echo "2) تثبيت حزم Capacitor 7.6.11 ومزامنة Android..."
npm install --no-audit --no-fund
npx cap sync android
npx cap doctor

echo "3) التحقق من Gradle Wrapper (8.11.1)..."
chmod +x ./android/gradlew
mkdir -p release

if [ "$MODE" = "--debug-only" ]; then
  echo "4) بناء Debug APK للتجربة المحلية فقط..."
  env --chdir=android ./gradlew assembleDebug --no-daemon
  cp android/app/build/outputs/apk/debug/app-debug.apk release/bsouhoola-debug.apk
  ls -lh release/bsouhoola-debug.apk
  exit 0
fi

if [ ! -f "android/key.properties" ] || [ ! -f "android/bsouhoola-release.jks" ]; then
  echo "خطأ: ملف android/key.properties أو android/bsouhoola-release.jks غير موجود — تم إيقاف بناء Release الموقّع."
  echo "شغّل أولاً: bash scripts/setup-release-signing.sh (أو مرّر --debug-only لبناء Debug تجريبي)."
  exit 1
fi

echo "4) بناء Release APK + Release AAB الموقّعين..."
rm -rf android/app/build/outputs/apk/release android/app/build/outputs/bundle/release
env --chdir=android ./gradlew assembleRelease bundleRelease --no-daemon

APK_SRC="android/app/build/outputs/apk/release/app-release.apk"
AAB_SRC="android/app/build/outputs/bundle/release/app-release.aab"

if [ ! -s "$APK_SRC" ] || [ ! -s "$AAB_SRC" ]; then
  echo "خطأ: لم يتم إنتاج ملفات Release الموقّعة. تأكد من صحة بيانات التوقيع داخل android/key.properties."
  exit 1
fi

rm -f release/bsouhoola-release.apk release/bsouhoola-release.aab
cp "$APK_SRC" release/bsouhoola-release.apk
cp "$AAB_SRC" release/bsouhoola-release.aab

if [ -n "${ANDROID_HOME:-}" ]; then
  APKSIGNER="$(find "$ANDROID_HOME/build-tools" -maxdepth 2 -type f -name apksigner | sort -V | tail -n1)"
  if [ -n "$APKSIGNER" ] && [ -x "$APKSIGNER" ]; then
    KEY_PROPERTIES_PATH="android/key.properties" \
    KEYSTORE_PATH="android/bsouhoola-release.jks" \
    APK_PATH="release/bsouhoola-release.apk" \
    AAB_PATH="release/bsouhoola-release.aab" \
    APKSIGNER_PATH="$APKSIGNER" \
    node scripts/verify-signatures.mjs
  fi
fi

jarsigner -verify release/bsouhoola-release.aab | grep -q "jar verified" || {
  echo "خطأ: فشل التحقق من توقيع ملف AAB!"
  exit 1
}

echo "تم حفظ والتحقق من توقيع الملفات النهائية داخل release/:"
ls -lh release/bsouhoola-release.apk release/bsouhoola-release.aab
