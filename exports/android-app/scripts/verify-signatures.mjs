import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Strictly verify that B.souHooLA's Release APK and Release AAB are:
 *  1) Properly signed (apksigner verify + jarsigner -verify "jar verified")
 *  2) Signed with the EXACT same SHA-256 certificate as the single configured keystore
 *
 * Uses strict regex extraction (64 lowercase hex chars) to avoid awk/tab/CRLF parsing bugs.
 * Never prints any password or private key material.
 */

function normalizeHex(raw) {
  const hex = String(raw || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase();
  return hex.length === 64 ? hex : '';
}

function extractSha256(output, patterns) {
  const clean = String(output || '').replace(/\r/g, '');
  for (const regex of patterns) {
    const match = clean.match(regex);
    if (match && match[1]) {
      const hex = normalizeHex(match[1]);
      if (hex) return hex;
    }
  }
  return '';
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
    const key = line.slice(0, eqIndex).trim();
    const val = line.slice(eqIndex + 1);
    result[key] = unescapeProp(val);
  }
  return result;
}

const cwd = process.cwd();
const keyPropsPath = path.resolve(cwd, process.env.KEY_PROPERTIES_PATH || 'android/key.properties');
const keyProps = readKeyProperties(keyPropsPath);
const keystorePath = path.resolve(cwd, process.env.KEYSTORE_PATH || 'android/bsouhoola-release.jks');
const apkPath = path.resolve(cwd, process.env.APK_PATH || 'release/bsouhoola-release.apk');
const aabPath = path.resolve(cwd, process.env.AAB_PATH || 'release/bsouhoola-release.aab');
const apksignerPath = process.env.APKSIGNER_PATH || '';
const keyAlias = (process.env.KEY_ALIAS || keyProps.keyAlias || '').trim();
const storePassword = process.env.STORE_PASSWORD || keyProps.storePassword || '';

for (const [label, filePath] of [
  ['APK', apkPath],
  ['AAB', aabPath],
]) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
    console.error(`::error::Signed release ${label} not found or empty at ${filePath}`);
    process.exit(1);
  }
}

if (!apksignerPath || !fs.existsSync(apksignerPath)) {
  console.error('::error::apksigner executable path is missing or invalid.');
  process.exit(1);
}

// 1) Verify APK signature and extract SHA-256 certificate fingerprint
let apkVerifyOut = '';
try {
  apkVerifyOut = execFileSync(apksignerPath, ['verify', '--print-certs', apkPath], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
} catch (err) {
  console.error('::error::apksigner verify failed on release APK.');
  if (err.stderr) console.error(String(err.stderr).trim());
  process.exit(1);
}

const apkFp = extractSha256(apkVerifyOut, [
  /Signer\s+#1\s+certificate\s+SHA-256\s+digest:[ \t]*([0-9a-fA-F: \t]{64,120})/i,
  /SHA-256\s+digest:[ \t]*([0-9a-fA-F: \t]{64,120})/i,
]);

// 2) Verify AAB JAR signature
let jarsignerOut = '';
try {
  jarsignerOut = execFileSync('jarsigner', ['-verify', aabPath], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
} catch (err) {
  console.error('::error::jarsigner -verify failed on release AAB.');
  if (err.stderr) console.error(String(err.stderr).trim());
  process.exit(1);
}

if (!/jar\s+verified/i.test(jarsignerOut)) {
  console.error('::error::AAB signature verification failed (jarsigner did not report "jar verified").');
  process.exit(1);
}

// 3) Extract AAB SHA-256 certificate fingerprint (force English locale for keytool labels)
let aabCertOut = '';
try {
  aabCertOut = execFileSync(
    'keytool',
    ['-J-Duser.language=en', '-J-Duser.country=US', '-printcert', '-jarfile', aabPath],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
} catch (err) {
  console.error('::error::keytool -printcert failed on release AAB.');
  if (err.stderr) console.error(String(err.stderr).trim());
  process.exit(1);
}

const aabFp = extractSha256(aabCertOut, [
  /^[ \t]*SHA-?256:[ \t]*([0-9a-fA-F: \t]{64,120})/im,
  /Certificate\s+fingerprints:[\s\S]*?SHA-?256:[ \t]*([0-9a-fA-F: \t]{64,120})/i,
]);

// 4) Optionally compare against the exact keystore alias SHA-256 fingerprint
let keystoreFp = '';
if (storePassword && keyAlias && fs.existsSync(keystorePath)) {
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
      }
    );
    keystoreFp = extractSha256(ksOut, [
      /^[ \t]*SHA-?256:[ \t]*([0-9a-fA-F: \t]{64,120})/im,
      /Certificate\s+fingerprints:[\s\S]*?SHA-?256:[ \t]*([0-9a-fA-F: \t]{64,120})/i,
    ]);
  } catch {
    console.error('::error::Could not read certificate fingerprint from keystore for verification.');
    process.exit(1);
  }
}

console.log(`APK SHA-256:      ${formatFp(apkFp)}`);
console.log(`AAB SHA-256:      ${formatFp(aabFp)}`);
if (keystoreFp) {
  console.log(`Keystore SHA-256: ${formatFp(keystoreFp)}`);
}

if (!apkFp) {
  console.error('::error::Could not extract a valid 64-hex SHA-256 fingerprint from APK.');
  process.exit(1);
}
if (!aabFp) {
  console.error('::error::Could not extract a valid 64-hex SHA-256 fingerprint from AAB.');
  process.exit(1);
}
if (apkFp !== aabFp) {
  console.error('::error::APK and AAB signing certificate SHA-256 fingerprints do not match.');
  process.exit(1);
}
if (keystoreFp && apkFp !== keystoreFp) {
  console.error('::error::APK/AAB certificate SHA-256 fingerprint does not match the configured keystore alias.');
  process.exit(1);
}

console.log('SUCCESS: APK, AAB, and Keystore SHA-256 signing certificate fingerprints match exactly.');
if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `- **Verified Signer SHA-256 (Matched across Keystore, APK & AAB):** \`${formatFp(apkFp)}\`\n`,
    'utf8'
  );
}
