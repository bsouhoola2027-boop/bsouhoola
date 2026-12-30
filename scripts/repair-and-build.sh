#!/usr/bin/env bash
set -euo pipefail

# B.souHooLA – Safe Repair & Build Script (Linux / GitHub Actions compatible)
# Preserves all screens, design, Firebase data, and existing signing keys.
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "=== B.souHooLA Repair & Build ==="

echo "1) Environment Check"
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "[FAIL] Node.js and npm are required." >&2
  exit 1
fi
echo "  Node: $(node -v) | npm: $(npm -v)"

HAS_JAVA=false
if command -v java >/dev/null 2>&1; then
  HAS_JAVA=true
  echo "  Java: $(java -version 2>&1 | head -n1)"
else
  echo "  [INFO] Java/JDK not installed here; Android APK/AAB binary compilation will be skipped (run on GitHub Actions or JDK 21 host)."
fi

SDK_DIR="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [ -n "$SDK_DIR" ] && [ -d "$SDK_DIR" ]; then
  echo "  Android SDK: $SDK_DIR"
else
  SDK_DIR=""
  echo "  [INFO] Android SDK not configured here; Android binary build will be skipped."
fi

echo ""
echo "2) Install Web Dependencies (if missing)"
if [ ! -d node_modules ]; then
  npm install --legacy-peer-deps --no-audit --no-fund
else
  echo "  node_modules already present (skipping reinstall)."
fi

echo ""
echo "3) Ensure Root <-> exports/web Safe Sync & Build Website"
npm run lint
npm run build
test -s dist/index.html

rm -rf exports/web-build exports/web/dist exports/android-app/www
cp -r dist exports/web-build
cp -r dist exports/web/dist
cp -r dist exports/android-app/www
echo "  Web bundle ready in: dist/, exports/web-build/, exports/web/dist/, exports/android-app/www/"

echo ""
echo "4) Build & Verify Cloud Functions"
if [ -f functions/package.json ]; then
  if [ ! -d functions/node_modules ]; then
    env -C functions npm install --no-audit --no-fund
  fi
  env -C functions npm run build
  test -s functions/lib/index.js
  node -e 'const fn = require("./functions/lib/index.js"); const names = Object.keys(fn); console.log("  Functions exports:", names.join(", ")); if (!names.length) process.exit(1);'
fi

echo ""
echo "5) Sync Capacitor Android Wrapper"
if [ -f exports/android-app/package.json ]; then
  if [ ! -d exports/android-app/node_modules ]; then
    env -C exports/android-app npm install --no-audit --no-fund
  fi
  env -C exports/android-app ./node_modules/.bin/cap sync android
  env -C exports/android-app ./node_modules/.bin/cap doctor
fi

echo ""
echo "6) Build Signed Android Release APK & AAB (only when JDK 21, SDK & existing signing config are present)"
if [ "$HAS_JAVA" = "true" ] && [ -n "$SDK_DIR" ]; then
  if [ -f exports/android-app/android/key.properties ] && [ -f exports/android-app/android/bsouhoola-release.jks ]; then
    chmod +x exports/android-app/android/gradlew
    rm -rf exports/android-app/android/app/build/outputs/apk/release exports/android-app/android/app/build/outputs/bundle/release
    env -C exports/android-app/android ./gradlew assembleRelease bundleRelease --no-daemon --stacktrace

    APK_SRC="exports/android-app/android/app/build/outputs/apk/release/app-release.apk"
    AAB_SRC="exports/android-app/android/app/build/outputs/bundle/release/app-release.aab"
    test -s "$APK_SRC"
    test -s "$AAB_SRC"

    mkdir -p exports/android-app/release
    cp "$APK_SRC" exports/android-app/release/app-release.apk
    cp "$AAB_SRC" exports/android-app/release/app-release.aab
    cp "$APK_SRC" exports/android-app/release/bsouhoola-release.apk
    cp "$AAB_SRC" exports/android-app/release/bsouhoola-release.aab

    APKSIGNER="$(find "$SDK_DIR/build-tools" -maxdepth 2 -type f -name apksigner 2>/dev/null | sort -V | tail -n1 || true)"
    if [ -n "$APKSIGNER" ] && [ -x "$APKSIGNER" ]; then
      env -C exports/android-app \
        KEY_PROPERTIES_PATH="android/key.properties" \
        KEYSTORE_PATH="android/bsouhoola-release.jks" \
        APK_PATH="release/app-release.apk" \
        AAB_PATH="release/app-release.aab" \
        APKSIGNER_PATH="$APKSIGNER" \
        node scripts/verify-signatures.mjs
    fi
    ls -lh exports/android-app/release/app-release.apk exports/android-app/release/app-release.aab
  else
    echo "  [INFO] No local android/key.properties or android/bsouhoola-release.jks found. Refusing to overwrite or mint a fake key. Use GitHub Actions Release workflow or scripts/setup-release-signing.sh."
  fi
else
  echo "  [INFO] Android binary compilation skipped (JDK/SDK absent in this environment)."
fi

echo ""
echo "=== Repair & Build Complete ==="
