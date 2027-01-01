import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Validates android/app/google-services.json against B.souHooLA's Firebase project,
 * Android package ID (com.bsouhoola.app), Web OAuth Client ID, strings.xml fallback,
 * and (when the release keystore is available) cross-checks the REAL keystore SHA-1
 * against registered oauth_client[client_type=1].android_info.certificate_hash entries.
 *
 * Never logs passwords, private keys, or API keys.
 */

const expectedPackage = 'com.bsouhoola.app';
const strictMode =
  process.argv.includes('--strict') ||
  String(process.env.STRICT_GOOGLE_SERVICES || '').toLowerCase() === 'true';

function normalizeHex(raw, expectedLen) {
  const hex = String(raw || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase();
  return hex.length === expectedLen ? hex : '';
}

function formatFp(hex) {
  return hex ? hex.toUpperCase().match(/.{1,2}/g).join(':') : 'MISSING';
}

function unescapeProp(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === '\\' && i + 1 < raw.length) {
      i += 1;
      const next = raw[i];
      if (next === 'n') out += '\n';
      else if (next === 'r') out += '\r';
      else if (next === 't') out += '\t';
      else out += next;
    } else {
      out += ch;
    }
  }
  return out;
}

function readKeyProperties(propFilePath) {
  const result = {};
  if (!propFilePath || !fs.existsSync(propFilePath)) return result;
  const content = fs.readFileSync(propFilePath, 'utf8').replace(/\r/g, '');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    result[line.slice(0, eqIndex).trim()] = unescapeProp(line.slice(eqIndex + 1));
  }
  return result;
}

function readKeystoreFingerprints(keystorePath, storePassword, keyAlias) {
  if (!keystorePath || !storePassword || !keyAlias || !fs.existsSync(keystorePath)) {
    return null;
  }
  try {
    const ksOut = execFileSync(
      'keytool',
      [
        '-J-Duser.language=en',
        '-J-Duser.country=US',
        '-list',
        '-v',
        '-keystore',
        keystorePath,
        '-storepass:env',
        'STORE_PASSWORD',
        '-alias',
        keyAlias,
      ],
      {
        encoding: 'utf8',
        env: { ...process.env, STORE_PASSWORD: storePassword },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    const clean = ksOut.replace(/\r/g, '');
    const sha1Match = clean.match(/^[ \t]*SHA-?1:[ \t]*([0-9a-fA-F: \t]{40,80})/im);
    const sha256Match = clean.match(/^[ \t]*SHA-?256:[ \t]*([0-9a-fA-F: \t]{64,120})/im);
    const sha1 = sha1Match ? normalizeHex(sha1Match[1], 40) : '';
    const sha256 = sha256Match ? normalizeHex(sha256Match[1], 64) : '';
    return sha1 || sha256 ? { sha1, sha256 } : null;
  } catch {
    return null;
  }
}

function appendSummary(lines) {
  if (!process.env.GITHUB_STEP_SUMMARY) return;
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`, 'utf8');
}

const filePath = path.resolve(
  process.cwd(),
  process.env.GOOGLE_SERVICES_PATH || path.join('android', 'app', 'google-services.json'),
);

if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
  console.error('google-services.json is missing or empty.');
  process.exit(1);
}

let gs;
try {
  gs = JSON.parse(fs.readFileSync(filePath, 'utf8'));
} catch {
  console.error(
    'google-services.json is not valid JSON. Re-export the file from Firebase Console and encode it as Base64.',
  );
  process.exit(1);
}

const configCandidates = [
  path.resolve(process.cwd(), 'firebase-applet-config.json'),
  path.resolve(process.cwd(), '..', '..', 'firebase-applet-config.json'),
];
let expectedProjectId = 'gen-lang-client-0081759132';
let expectedProjectNumber = '318965491483';
let expectedWebClientId = '';
for (const candidate of configCandidates) {
  if (!fs.existsSync(candidate)) continue;
  try {
    const cfg = JSON.parse(fs.readFileSync(candidate, 'utf8'));
    if (cfg.projectId) expectedProjectId = String(cfg.projectId).trim();
    if (cfg.messagingSenderId) expectedProjectNumber = String(cfg.messagingSenderId).trim();
    if (cfg.oAuthClientId) expectedWebClientId = String(cfg.oAuthClientId).trim();
    break;
  } catch {
    // Ignore unreadable candidate and continue
  }
}

const actualProjectId = gs?.project_info?.project_id;
if (!actualProjectId || actualProjectId !== expectedProjectId) {
  console.error(
    `google-services.json project_id mismatch. Expected "${expectedProjectId}", found "${actualProjectId || 'missing'}".`,
  );
  process.exit(1);
}

const actualProjectNumber = String(gs?.project_info?.project_number || '').trim();
if (expectedProjectNumber && actualProjectNumber && actualProjectNumber !== expectedProjectNumber) {
  console.error(
    `google-services.json project_number mismatch. Expected "${expectedProjectNumber}", found "${actualProjectNumber}".`,
  );
  process.exit(1);
}

const clients = Array.isArray(gs?.client) ? gs.client : [];
const matchedClient = clients.find(
  (c) => c?.client_info?.android_client_info?.package_name === expectedPackage,
);

if (!matchedClient) {
  const pkgs = clients
    .map((c) => c?.client_info?.android_client_info?.package_name)
    .filter(Boolean);
  console.error(
    `google-services.json missing Android package "${expectedPackage}". Found: ${pkgs.join(', ') || 'none'}`,
  );
  process.exit(1);
}

const hasApiKey =
  Array.isArray(matchedClient.api_key) && matchedClient.api_key.some((k) => Boolean(k?.current_key));
if (!hasApiKey) {
  console.error(`google-services.json entry for "${expectedPackage}" is missing an api_key.`);
  process.exit(1);
}

// Check strings.xml fallback client ID consistency
const stringsXmlPath = path.resolve(
  process.cwd(),
  'android',
  'app',
  'src',
  'main',
  'res',
  'values',
  'strings.xml',
);
let fallbackStringsClientId = '';
if (fs.existsSync(stringsXmlPath)) {
  const xml = fs.readFileSync(stringsXmlPath, 'utf8');
  const m = xml.match(/name="bsouhoola_web_client_id"[^>]*>([^<]+)</);
  if (m && m[1]) fallbackStringsClientId = m[1].trim();
}

const oauthClients = Array.isArray(matchedClient.oauth_client) ? matchedClient.oauth_client : [];
const androidOAuthClients = oauthClients.filter((o) => Number(o?.client_type) === 1);
const mismatchedAndroidClients = androidOAuthClients.filter(
  (o) =>
    o?.android_info?.package_name &&
    String(o.android_info.package_name).trim() !== expectedPackage,
);
const validAndroidOAuthClients = androidOAuthClients.filter(
  (o) =>
    !o?.android_info?.package_name ||
    String(o.android_info.package_name).trim() === expectedPackage,
);
const webOAuthClients = oauthClients.filter((o) => Number(o?.client_type) === 3);
const registeredSha1s = validAndroidOAuthClients
  .map((o) => normalizeHex(o?.android_info?.certificate_hash, 40))
  .filter(Boolean);

const issues = [];
const summaryLines = [
  '',
  '### Firebase `google-services.json` & Google Sign-In Verification',
  `- **Project ID:** \`${actualProjectId}\` (Number: \`${actualProjectNumber || 'n/a'}\`)`,
  `- **Package Name:** \`${expectedPackage}\``,
];

if (mismatchedAndroidClients.length > 0) {
  const badPkgs = mismatchedAndroidClients
    .map((o) => String(o?.android_info?.package_name || 'unknown'))
    .join(', ');
  issues.push(
    `google-services.json contains Android OAuth client(s) with mismatched package_name (${badPkgs}); expected "${expectedPackage}".`,
  );
}

if (validAndroidOAuthClients.length === 0 || registeredSha1s.length === 0) {
  issues.push(
    `google-services.json has NO Android OAuth client (client_type=1) with SHA-1 for "${expectedPackage}". ` +
      'Add your release SHA-1 and SHA-256 fingerprints in Firebase Console and re-download google-services.json (avoids NATIVE_GOOGLE_10).',
  );
  summaryLines.push('- **Android OAuth SHA-1s in file:** `NONE (will cause Google Sign-In error 10)`');
} else {
  console.log(`OAuth Android clients (SHA-1 registered): ${registeredSha1s.length}`);
  summaryLines.push(
    `- **Android OAuth SHA-1s in file:** ${registeredSha1s.map((h) => `\`${formatFp(h)}\``).join(', ')}`,
  );
}

if (webOAuthClients.length === 0) {
  issues.push(
    'google-services.json has NO Web OAuth client (client_type=3). ' +
      'Enable Google Sign-in Provider in Firebase Console -> Authentication -> Sign-in method and re-download google-services.json.',
  );
  summaryLines.push('- **Web OAuth Client (type 3):** `MISSING`');
} else {
  const badWebIds = webOAuthClients.filter((o) => {
    const cid = String(o?.client_id || '').trim();
    return (
      !cid.endsWith('.apps.googleusercontent.com') ||
      (expectedProjectNumber && !cid.startsWith(`${expectedProjectNumber}-`))
    );
  });
  if (badWebIds.length > 0) {
    issues.push(
      `google-services.json Web OAuth client (client_type=3) does not match project number "${expectedProjectNumber}".`,
    );
  }
  if (expectedWebClientId && !webOAuthClients.some((o) => o?.client_id === expectedWebClientId)) {
    issues.push(
      'google-services.json Web OAuth client (client_type=3) does not match firebase-applet-config.json oAuthClientId. ' +
        'NativeGoogleAuthPlugin will prefer default_web_client_id from google-services.json, so verify both point to the same Firebase project.',
    );
    summaryLines.push('- **Web OAuth Client (type 3):** `MISMATCH with firebase-applet-config.json`');
  } else {
    console.log('OAuth Web client (client_type=3): verified.');
    summaryLines.push('- **Web OAuth Client (type 3):** `MATCHED`');
  }
}

if (expectedWebClientId && fallbackStringsClientId && expectedWebClientId !== fallbackStringsClientId) {
  issues.push(
    'strings.xml bsouhoola_web_client_id does not match firebase-applet-config.json oAuthClientId.',
  );
}

// Optional real-keystore SHA-1 cross-check
const keyPropsPath = path.resolve(process.cwd(), process.env.KEY_PROPERTIES_PATH || 'android/key.properties');
const keyProps = readKeyProperties(keyPropsPath);
const keystorePath = path.resolve(process.cwd(), process.env.KEYSTORE_PATH || 'android/bsouhoola-release.jks');
const storePassword = process.env.STORE_PASSWORD || keyProps.storePassword || '';
const keyAlias = (process.env.KEY_ALIAS || keyProps.keyAlias || '').trim();
const ksFp = readKeystoreFingerprints(keystorePath, storePassword, keyAlias);

if (ksFp && ksFp.sha1) {
  const matchedSha1 = registeredSha1s.includes(ksFp.sha1);
  console.log(`Actual Keystore SHA-1:   ${formatFp(ksFp.sha1)}`);
  if (ksFp.sha256) console.log(`Actual Keystore SHA-256: ${formatFp(ksFp.sha256)}`);
  summaryLines.push(`- **Release Keystore SHA-1:** \`${formatFp(ksFp.sha1)}\``);
  if (ksFp.sha256) {
    summaryLines.push(`- **Release Keystore SHA-256:** \`${formatFp(ksFp.sha256)}\``);
  }
  if (matchedSha1) {
    console.log('Direct APK / Upload Keystore SHA-1 match in google-services.json: MATCHED.');
    summaryLines.push('- **Direct APK / Upload Key SHA-1 ↔ `google-services.json`:** `MATCHED`');
  } else {
    issues.push(
      `Release/Upload keystore SHA-1 (${formatFp(ksFp.sha1)}) is NOT present in google-services.json! ` +
        'Add BOTH SHA-1 and SHA-256 above to Firebase Console -> Project settings -> Android app (com.bsouhoola.app), ' +
        're-download google-services.json, and update the GOOGLE_SERVICES_JSON GitHub secret.',
    );
    summaryLines.push('- **Direct APK / Upload Key SHA-1 ↔ `google-services.json`:** `MISMATCH — Google Sign-In will fail with error 10`');
  }
} else {
  summaryLines.push('- **Direct APK / Upload Key SHA-1 ↔ `google-services.json`:** `NOT CHECKED (keystore unavailable)`');
}

// Separate check for Google Play App Signing SHA-1 (distinct from the upload/direct-APK key)
const rawPlaySha1 = String(process.env.PLAY_APP_SIGNING_SHA1 || '').trim();
if (rawPlaySha1) {
  const playSha1 = normalizeHex(rawPlaySha1, 40);
  if (!playSha1) {
    issues.push('PLAY_APP_SIGNING_SHA1 is set but is not a valid 40-hex-character SHA-1 fingerprint.');
    summaryLines.push('- **Google Play App Signing SHA-1 ↔ `google-services.json`:** `INVALID FORMAT`');
  } else if (registeredSha1s.includes(playSha1)) {
    console.log(`Google Play App Signing SHA-1 (${formatFp(playSha1)}): MATCHED in google-services.json.`);
    summaryLines.push(`- **Google Play App Signing SHA-1 (\`${formatFp(playSha1)}\`) ↔ \`google-services.json\`:** \`MATCHED\``);
  } else {
    issues.push(
      `Google Play App Signing SHA-1 (${formatFp(playSha1)}) is NOT present in google-services.json! ` +
        'Add Google Play App Signing SHA-1 (from Play Console -> App Integrity) to Firebase Console alongside your upload key SHA-1 and re-download google-services.json.',
    );
    summaryLines.push(`- **Google Play App Signing SHA-1 (\`${formatFp(playSha1)}\`) ↔ \`google-services.json\`:** \`MISMATCH — Play installs will fail with error 10\``);
  }
} else {
  summaryLines.push('- **Google Play App Signing SHA-1 ↔ `google-services.json`:** `PENDING (set GitHub Variable PLAY_APP_SIGNING_SHA1 from Play Console -> App Integrity to verify separately)`');
}

const rawPlaySha256 = String(process.env.PLAY_APP_SIGNING_SHA256 || '').trim();
if (rawPlaySha256) {
  const playSha256 = normalizeHex(rawPlaySha256, 64);
  if (!playSha256) {
    issues.push('PLAY_APP_SIGNING_SHA256 is set but is not a valid 64-hex-character SHA-256 fingerprint.');
  } else {
    console.log(`Google Play App Signing SHA-256 (add in Firebase Console): ${formatFp(playSha256)}`);
    summaryLines.push(`- **Google Play App Signing SHA-256 (for Firebase Console):** \`${formatFp(playSha256)}\``);
  }
}

appendSummary(summaryLines);

if (process.env.GITHUB_ENV) {
  const statusVal = issues.length === 0 ? 'VERIFIED' : 'NEEDS_FIREBASE_SHA1_UPDATE';
  fs.appendFileSync(process.env.GITHUB_ENV, `GOOGLE_SIGNIN_STATUS=${statusVal}\n`, 'utf8');
}

if (issues.length > 0) {
  for (const msg of issues) {
    console.warn(`::warning::${msg}`);
  }
  if (strictMode) {
    console.error(`Strict google-services.json validation failed with ${issues.length} issue(s).`);
    process.exit(1);
  }
}

console.log(`Validated google-services.json for project "${actualProjectId}" and package "${expectedPackage}".`);
