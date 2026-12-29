import fs from 'node:fs';
import path from 'node:path';

const escapeProp = (value) =>
  String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/:/g, '\\:')
    .replace(/=/g, '\\=')
    .replace(/#/g, '\\#')
    .replace(/!/g, '\\!');

const storePassword = process.env.STORE_PASSWORD ?? '';
const keyAlias = process.env.KEY_ALIAS ?? '';
const keyPassword = process.env.KEY_PASSWORD ?? '';
const storeFileName = process.env.STORE_FILE_NAME?.trim() || 'bsouhoola-release.jks';

const missing = [];
if (!storePassword) missing.push('ANDROID_STORE_PASSWORD');
if (!keyAlias.trim()) missing.push('ANDROID_KEY_ALIAS');
if (!keyPassword) missing.push('ANDROID_KEY_PASSWORD');

if (missing.length > 0) {
  console.error('Missing required signing secret(s):', missing.join(', '));
  process.exit(1);
}

if (storePassword.includes('\0') || keyAlias.includes('\0') || keyPassword.includes('\0')) {
  console.error('Signing credentials contain invalid null bytes.');
  process.exit(1);
}

const keystorePath = path.resolve(process.cwd(), 'android', storeFileName);
if (!fs.existsSync(keystorePath) || fs.statSync(keystorePath).size === 0) {
  console.error(`Keystore file missing or empty at android/${storeFileName}.`);
  process.exit(1);
}

const outPath = path.resolve(process.cwd(), 'android', 'key.properties');
const lines = [
  'storeFile=' + escapeProp(storeFileName),
  'storePassword=' + escapeProp(storePassword),
  'keyAlias=' + escapeProp(keyAlias.trim()),
  'keyPassword=' + escapeProp(keyPassword),
];

fs.writeFileSync(outPath, lines.join('\n') + '\n', { encoding: 'utf8', mode: 0o600 });
console.log('Successfully generated android/key.properties (values redacted).');
