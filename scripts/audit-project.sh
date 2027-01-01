#!/usr/bin/env bash
set -euo pipefail

# B.souHooLA – Safe Project Audit Script (read-only, never modifies or deletes files)
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

FAIL=0
WARN=0

ok()   { echo "[OK]   $1"; }
warn() { echo "[WARN] $1"; WARN=$((WARN + 1)); }
fail() { echo "[FAIL] $1"; FAIL=$((FAIL + 1)); }

echo "=== B.souHooLA Project Audit ==="
echo "Root: $ROOT_DIR"

echo ""
echo "1) Detected Tech Stack"
if [ -f package.json ]; then
  node -e '
    const p = require("./package.json");
    const d = { ...(p.dependencies || {}), ...(p.devDependencies || {}) };
    console.log("  Web: React", d.react || "n/a", "| Vite", d.vite || "n/a", "| TS", d.typescript || "n/a", "| Firebase", d.firebase || "n/a");
  '
fi
if [ -f exports/android-app/package.json ]; then
  node -e '
    const p = require("./exports/android-app/package.json");
    const d = { ...(p.dependencies || {}), ...(p.devDependencies || {}) };
    console.log("  Android: Capacitor core", d["@capacitor/core"] || "n/a", "| android", d["@capacitor/android"] || "n/a", "| cli", d["@capacitor/cli"] || "n/a");
  '
fi
if [ -f functions/package.json ]; then
  node -e '
    const p = require("./functions/package.json");
    console.log("  Functions: Node", (p.engines && p.engines.node) || "n/a", "| firebase-admin", p.dependencies["firebase-admin"], "| firebase-functions", p.dependencies["firebase-functions"]);
  '
fi

echo ""
echo "2) Required Files Check"
REQUIRED_FILES=(
  "package.json"
  "tsconfig.json"
  "vite.config.ts"
  "index.html"
  "capacitor.config.ts"
  "firebase.json"
  "firebase-applet-config.json"
  "firebase-blueprint.json"
  "firestore.rules"
  "firestore.indexes.json"
  "storage.rules"
  "eslint.config.js"
  "public/manifest.json"
  "src/App.tsx"
  "src/main.tsx"
  "src/lib/firebase.ts"
  "src/lib/googleAuth.ts"
  "src/lib/fcm.ts"
  "functions/package.json"
  "functions/tsconfig.json"
  "functions/src/index.ts"
  "exports/android-app/package.json"
  "exports/android-app/capacitor.config.ts"
  "exports/android-app/android/build.gradle"
  "exports/android-app/android/app/build.gradle"
  "exports/android-app/android/variables.gradle"
  "exports/android-app/android/gradlew"
  "exports/android-app/android/gradle/wrapper/gradle-wrapper.jar"
  "exports/android-app/android/app/src/main/AndroidManifest.xml"
  "exports/android-app/android/app/src/main/java/com/bsouhoola/app/NativeGoogleAuthPlugin.java"
  "exports/android-app/scripts/verify-signatures.mjs"
  "exports/android-app/scripts/write-key-properties.mjs"
  "exports/android-app/scripts/validate-google-services.mjs"
  "exports/android-app/scripts/save-github-secrets.py"
  ".github/workflows/build-android.yml"
  ".github/workflows/ci-web-and-firebase.yml"
  ".github/workflows/deploy-firebase.yml"
  ".github/workflows/deploy-web.yml"
)
for f in "${REQUIRED_FILES[@]}"; do
  if [ -e "$f" ]; then
    ok "$f"
  else
    fail "Missing required file: $f"
  fi
done

echo ""
echo "3) Package ID & App Identity Check"
if grep -q "com.bsouhoola.app" exports/android-app/android/app/build.gradle && grep -q "com.bsouhoola.app" capacitor.config.ts; then
  ok "Package ID preserved as com.bsouhoola.app"
else
  fail "Package ID mismatch (expected com.bsouhoola.app)"
fi

echo ""
echo "4) JSON Configuration Validity"
JSON_FILES=(
  "package.json"
  "tsconfig.json"
  "firebase.json"
  "firebase-applet-config.json"
  "firebase-blueprint.json"
  "firestore.indexes.json"
  "public/manifest.json"
  "exports/web/package.json"
  "exports/web/vercel.json"
  "exports/android-app/package.json"
  "functions/package.json"
  "functions/tsconfig.json"
)
for jf in "${JSON_FILES[@]}"; do
  if [ -f "$jf" ] && node -e "JSON.parse(require('node:fs').readFileSync('$jf','utf8'))" >/dev/null 2>&1; then
    ok "Valid JSON: $jf"
  else
    fail "Invalid or missing JSON: $jf"
  fi
done

echo ""
echo "5) Public Assets Existence Check"
MISSING_ASSETS=0
while IFS= read -r p; do
  [ -z "$p" ] && continue
  CLEAN="${p%%[\`\'\"\)\]\}]*}"
  if [ ! -e "public${CLEAN}" ]; then
    fail "Missing public asset: public${CLEAN}"
    MISSING_ASSETS=$((MISSING_ASSETS + 1))
  fi
done < <(grep -rnEo '/assets/[A-Za-z0-9_./-]+' src/ index.html public/manifest.json 2>/dev/null | cut -d: -f3- | sort -u)
[ "$MISSING_ASSETS" -eq 0 ] && ok "All referenced /assets/ files exist in public/"

echo ""
echo "6) Secret & Signing Key Leak Guard"
LEAKED="$(find . -maxdepth 5 \( -name '*.jks' -o -name '*.keystore' -o -name '*.p12' -o -name '*.pfx' -o -name 'key.properties' -o -name 'google-services.json' \) -not -path '*/node_modules/*' -not -path './.git/*' || true)"
if [ -n "$LEAKED" ]; then
  warn "Sensitive local file(s) present (must stay gitignored, never commit): $LEAKED"
else
  ok "Zero committed keystore/secret files detected"
fi

echo ""
echo "7) Toolchain Availability"
for tool in node npm java keytool gradle sdkmanager; do
  if command -v "$tool" >/dev/null 2>&1; then
    ok "Tool available: $tool"
  else
    warn "Tool unavailable in this environment: $tool"
  fi
done

echo ""
echo "8) Root vs exports/web Drift Check"
for p in src public index.html vite.config.ts package.json firebase.json firebase-applet-config.json firestore.rules firestore.indexes.json storage.rules functions/src functions/package.json functions/tsconfig.json; do
  if [ -e "$p" ] && [ -e "exports/web/$p" ]; then
    if diff -rq "$p" "exports/web/$p" >/dev/null 2>&1; then
      ok "In sync: $p"
    else
      warn "Drift detected between $p and exports/web/$p"
    fi
  fi
done

echo ""
echo "=== Audit Complete: FAIL=$FAIL WARN=$WARN ==="
[ "$FAIL" -eq 0 ] || exit 1
