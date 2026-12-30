#!/usr/bin/env bash
set -euo pipefail

# B.souHooLA – Automated Verification Test Suite (non-destructive, never modifies user accounts or live Firebase data)
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

PASS=0
FAIL=0

run_test() {
  local label="$1"
  shift
  if "$@"; then
    echo "[PASS] $label"
    PASS=$((PASS + 1))
  else
    echo "[FAIL] $label"
    FAIL=$((FAIL + 1))
  fi
}

echo "=== B.souHooLA Automated Test Suite ==="

run_test "TypeScript type check (npm run lint)" npm run lint
run_test "Firebase Firestore & Storage rules ESLint" npx eslint firestore.rules storage.rules
run_test "Production web bundle exists (dist/index.html)" test -s dist/index.html
run_test "Web export bundle exists (exports/web-build/index.html)" test -s exports/web-build/index.html
run_test "Cloud Functions build artifact exists (functions/lib/index.js)" test -s functions/lib/index.js
run_test "Cloud Functions exports load cleanly" node -e 'const fn = require("./functions/lib/index.js"); if (!fn.onNewOrderNotifyProviders || !fn.onOrderMutualAcceptedRecordFee) process.exit(1);'

run_test "dist/index.html referenced assets all exist" node -e '
  const fs = require("node:fs");
  const path = require("node:path");
  const html = fs.readFileSync("dist/index.html", "utf8");
  const refs = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map(m => m[1]);
  if (!refs.length) process.exit(1);
  for (const r of refs) {
    if (!fs.existsSync(path.join("dist", r.replace(/^\//, "")))) {
      console.error("Missing in dist:", r);
      process.exit(1);
    }
  }
'

run_test "Android Capacitor config & package ID (com.bsouhoola.app)" bash -c 'grep -q "com.bsouhoola.app" capacitor.config.ts && grep -q "com.bsouhoola.app" exports/android-app/android/app/build.gradle'
run_test "No dangerous patterns in src/ (eval/innerHTML/window.alert/window.open)" bash -c '! grep -rnIE "dangerouslySetInnerHTML|innerHTML|eval\(|window\.alert|window\.open" src/'
run_test "No sensitive signing/secret files in workspace root" bash -c 'test -z "$(find . -maxdepth 5 \( -name "*.jks" -o -name "*.keystore" -o -name "*.p12" -o -name "*.pfx" -o -name "key.properties" -o -name "google-services.json" \) -not -path "*/node_modules/*" -not -path "./.git/*")"'
run_test "All shell scripts pass bash -n" bash -c 'bash -n scripts/audit-project.sh && bash -n scripts/repair-and-build.sh && bash -n scripts/test-project.sh && bash -n exports/android-app/scripts/setup-release-signing.sh && bash -n exports/android-app/build-android.sh'
run_test "All JS/Python signing helpers pass syntax check" bash -c 'node --check exports/android-app/scripts/verify-signatures.mjs && node --check exports/android-app/scripts/write-key-properties.mjs && node --check exports/android-app/scripts/validate-google-services.mjs && python3 -m py_compile exports/android-app/scripts/save-github-secrets.py && rm -rf exports/android-app/scripts/__pycache__'

run_test "All GitHub Actions workflows clean (0 tabs, 0 heredocs, valid bash)" python3 -c '
import pathlib, re, subprocess, sys, tempfile
files = sorted(pathlib.Path(".github/workflows").glob("*.yml")) + sorted(pathlib.Path("exports/android-app/.github/workflows").glob("*.yml"))
assert len(files) >= 5, f"Expected >=5 workflows, got {len(files)}"
for f in files:
    text = f.read_text(encoding="utf-8")
    assert "\t" not in text, f"Tab in {f}"
    assert "<<" not in text, f"Heredoc in {f}"
    for ln, line in enumerate(text.splitlines(), 1):
        s = line.strip()
        if s.startswith("echo \"") and re.search(r"(?<!\\)`", s):
            raise AssertionError(f"Unescaped backtick in {f}:{ln}")
    lines = text.splitlines()
    i = 0
    while i < len(lines):
        m = re.match(r"^(\s*)run:\s*\|\s*$", lines[i])
        if m:
            indent = len(m.group(1))
            body = []
            i += 1
            while i < len(lines):
                line = lines[i]
                if line.strip() == "" or (len(line) - len(line.lstrip(" "))) > indent:
                    body.append(line[indent + 2:] if len(line) >= indent + 2 else "")
                    i += 1
                else:
                    break
            with tempfile.NamedTemporaryFile("w", suffix=".sh", delete=False) as tf:
                tf.write("\n".join(body) + "\n")
                p = tf.name
            res = subprocess.run(["bash", "-n", p], capture_output=True, text=True)
            pathlib.Path(p).unlink(missing_ok=True)
            if res.returncode != 0:
                raise AssertionError(f"bash -n failed in {f}: {res.stderr}")
        else:
            i += 1
'

run_test "Signature verifier unit test (3-way match + mismatch rejection)" node -e '
  const { execFileSync } = require("node:child_process");
  const fs = require("node:fs");
  const os = require("node:os");
  const path = require("node:path");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bs-test-"));
  try {
    const bin = path.join(tmp, "bin"); fs.mkdirSync(bin);
    const apk = path.join(tmp, "a.apk"), aab = path.join(tmp, "a.aab"), ks = path.join(tmp, "a.jks"), kp = path.join(tmp, "key.properties");
    fs.writeFileSync(apk, "x"); fs.writeFileSync(aab, "x"); fs.writeFileSync(ks, "x");
    fs.writeFileSync(kp, "storeFile=a.jks\nstorePassword=Pw\\:1\\=2\nkeyAlias=bsouhoola\nkeyPassword=Pw\\:1\\=2\n");
    const fp1 = "AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99";
    const fp2 = "11:22:33:44:55:66:77:88:99:00:11:22:33:44:55:66:77:88:99:00:11:22:33:44:55:66:77:88:99:00:11:22";
    const mk = (n, s) => { const p = path.join(bin, n); fs.writeFileSync(p, "#!/usr/bin/env bash\n" + s + "\n", { mode: 0o755 }); return p; };
    const apksigner = mk("apksigner", "printf \"Signer #1 certificate SHA-256 digest: %s\\n\" \"$MOCK_APK\"");
    mk("jarsigner", "echo \"jar verified.\"");
    mk("keytool", "if [[ \"$*\" == *\"-printcert\"* ]]; then echo \"  SHA256: $MOCK_AAB\"; else echo \"  SHA256: $MOCK_KS\"; fi");
    const envBase = { ...process.env, PATH: bin + ":" + process.env.PATH, KEY_PROPERTIES_PATH: kp, KEYSTORE_PATH: ks, APK_PATH: apk, AAB_PATH: aab, APKSIGNER_PATH: apksigner };
    execFileSync("node", ["exports/android-app/scripts/verify-signatures.mjs"], { env: { ...envBase, MOCK_APK: fp1.replace(/:/g,"").toLowerCase(), MOCK_AAB: fp1, MOCK_KS: fp1 }, stdio: "pipe" });
    let rejected = false;
    try { execFileSync("node", ["exports/android-app/scripts/verify-signatures.mjs"], { env: { ...envBase, MOCK_APK: fp1.replace(/:/g,"").toLowerCase(), MOCK_AAB: fp2, MOCK_KS: fp1 }, stdio: "pipe" }); } catch { rejected = true; }
    if (!rejected) process.exit(1);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
'

run_test "Core role modules exist (Client, Provider, Admin, PartsShop, Auth)" bash -c 'test -f src/components/ClientDashboard.tsx && test -f src/components/ProviderDashboard.tsx && test -f src/components/AdminDashboard.tsx && test -f src/components/PartsShopDashboard.tsx && test -f src/components/ClientAuthView.tsx && test -f src/components/AuthView.tsx'

echo ""
echo "=== Test Summary: PASS=$PASS FAIL=$FAIL ==="
[ "$FAIL" -eq 0 ] || exit 1
