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

const storePassword = process.env.STORE_PASSWORD;
const keyAlias = process.env.KEY_ALIAS;
const keyPassword = process.env.KEY_PASSWORD;

const missing = [];
if (!storePassword) missing.push('ANDROID_STORE_PASSWORD');
if (!keyAlias) missing.push('ANDROID_KEY_ALIAS');
if (!keyPassword) missing.push('ANDROID_KEY_PASSWORD');

if (missing.length > 0) {
  console.error('Missing required signing environment values:', missing.join(', '));
  process.exit(1);
}

const outPath = path.resolve(process.cwd(), 'android', 'key.properties');
const lines = [
  'storeFile=bsouhoola-release.jks',
  'storePassword=' + escapeProp(storePassword),
  'keyAlias=' + escapeProp(keyAlias),
  'keyPassword=' + escapeProp(keyPassword),
];

fs.writeFileSync(outPath, lines.join('\n') + '\n', 'utf8');
console.log('Successfully generated android/key.properties');
