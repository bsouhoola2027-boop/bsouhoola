#!/usr/bin/env bash
set -euo pipefail

# Secure Android Release Signing Setup for B.souHooLA (Linux / macOS)
# - Never overwrites an existing android/bsouhoola-release.jks
# - Never uses hardcoded or demo passwords
# - Never prints passwords to stdout or logs
# - Writes android/key.properties with restrictive permissions (0600)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
KEYSTORE_NAME="bsouhoola-release.jks"
KEYSTORE_PATH="$PROJECT_DIR/android/$KEYSTORE_NAME"

if ! command -v keytool >/dev/null 2>&1; then
  echo "ERROR: keytool not found. Install Java JDK 21 and ensure keytool is in PATH." >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: node not found. Install Node.js 24+ and ensure node is in PATH." >&2
  exit 1
fi

umask 077

if [ -f "$KEYSTORE_PATH" ]; then
  echo "Existing keystore detected at android/$KEYSTORE_NAME (will NOT overwrite or regenerate)."
  KEY_ALIAS="${ANDROID_KEY_ALIAS:-}"
  if [ -z "$KEY_ALIAS" ]; then
    read -r -p "Enter existing key alias: " KEY_ALIAS
  fi
  STORE_PASSWORD="${ANDROID_STORE_PASSWORD:-}"
  if [ -z "$STORE_PASSWORD" ]; then
    read -r -s -p "Enter existing keystore password: " STORE_PASSWORD
    echo ""
  fi
  KEY_PASSWORD="${ANDROID_KEY_PASSWORD:-}"
  if [ -z "$KEY_PASSWORD" ]; then
    read -r -s -p "Enter existing key password (press Enter if same as keystore password): " KEY_PASSWORD
    echo ""
    if [ -z "$KEY_PASSWORD" ]; then
      KEY_PASSWORD="$STORE_PASSWORD"
    fi
  fi

  if [ -z "$KEY_ALIAS" ] || [ -z "$STORE_PASSWORD" ] || [ -z "$KEY_PASSWORD" ]; then
    echo "ERROR: Alias and passwords are required. No files were modified." >&2
    exit 1
  fi

  export STORE_PASSWORD
  if ! keytool -list -keystore "$KEYSTORE_PATH" -storepass:env STORE_PASSWORD -alias "$KEY_ALIAS" >/dev/null 2>&1; then
    echo "ERROR: Failed to verify alias '$KEY_ALIAS' in android/$KEYSTORE_NAME. Check alias/password." >&2
    exit 1
  fi
  if ! keytool -list -v -keystore "$KEYSTORE_PATH" -storepass:env STORE_PASSWORD -alias "$KEY_ALIAS" 2>/dev/null | grep -q "PrivateKeyEntry"; then
    echo "ERROR: Alias '$KEY_ALIAS' does not reference a PrivateKeyEntry." >&2
    exit 1
  fi
else
  echo "No existing android/$KEYSTORE_NAME found. Creating a new release signing keystore (PKCS12 / RSA 2048)..."
  KEY_ALIAS="${ANDROID_KEY_ALIAS:-}"
  if [ -z "$KEY_ALIAS" ]; then
    read -r -p "Enter new key alias (e.g. bsouhoola): " KEY_ALIAS
  fi
  if [ -z "$KEY_ALIAS" ]; then
    echo "ERROR: Key alias cannot be empty." >&2
    exit 1
  fi

  STORE_PASSWORD="${ANDROID_STORE_PASSWORD:-}"
  if [ -z "$STORE_PASSWORD" ]; then
    read -r -s -p "Create strong keystore password (min 6 chars): " STORE_PASSWORD
    echo ""
    read -r -s -p "Confirm keystore password: " STORE_PASSWORD_CONFIRM
    echo ""
    if [ "$STORE_PASSWORD" != "$STORE_PASSWORD_CONFIRM" ]; then
      echo "ERROR: Keystore passwords do not match." >&2
      exit 1
    fi
    unset STORE_PASSWORD_CONFIRM
  fi

  if [ "${#STORE_PASSWORD}" -lt 6 ]; then
    echo "ERROR: Keystore password must be at least 6 characters." >&2
    exit 1
  fi

  KEY_PASSWORD="${ANDROID_KEY_PASSWORD:-}"
  if [ -z "$KEY_PASSWORD" ]; then
    KEY_PASSWORD="$STORE_PASSWORD"
  elif [ "$KEY_PASSWORD" != "$STORE_PASSWORD" ]; then
    echo "Notice: PKCS12 keystores use a single password for keystore and key; using the keystore password for both."
    KEY_PASSWORD="$STORE_PASSWORD"
  fi

  DNAME="${ANDROID_KEY_DNAME:-CN=B.souHooLA, OU=Mobile, O=B.souHooLA, L=Cairo, ST=Cairo, C=EG}"

  export STORE_PASSWORD KEY_PASSWORD
  keytool -genkeypair -v \
    -keystore "$KEYSTORE_PATH" \
    -storetype PKCS12 \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -alias "$KEY_ALIAS" \
    -storepass:env STORE_PASSWORD \
    -keypass:env KEY_PASSWORD \
    -dname "$DNAME"
  chmod 600 "$KEYSTORE_PATH"
  echo "Created android/$KEYSTORE_NAME (mode 0600)."
fi

export STORE_PASSWORD KEY_ALIAS KEY_PASSWORD STORE_FILE_NAME="$KEYSTORE_NAME"
env --chdir="$PROJECT_DIR" node scripts/write-key-properties.mjs

echo ""
echo "=== Public Certificate Fingerprints (for Firebase Console & Google Play) ==="
keytool -list -v -keystore "$KEYSTORE_PATH" -storepass:env STORE_PASSWORD -alias "$KEY_ALIAS" 2>/dev/null | grep -E "Alias name:|Entry type:|Valid from:|SHA1:|SHA256:" || true

echo ""
echo "=== Next Steps ==="
echo "1. Back up android/$KEYSTORE_NAME and your passwords offline in a secure vault."
echo "2. NEVER commit android/$KEYSTORE_NAME or android/key.properties to Git."
echo "3. To encode for GitHub Secret ANDROID_KEYSTORE_BASE64:"
echo "   Linux: base64 -w 0 android/$KEYSTORE_NAME"
echo "   macOS: base64 -i android/$KEYSTORE_NAME | tr -d '\\n'"
echo "4. Run ./build-android.sh to build and verify signed Release APK & AAB."
