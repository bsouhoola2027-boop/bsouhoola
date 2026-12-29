import fs from 'node:fs';
import path from 'node:path';

const filePath = path.resolve(process.cwd(), 'android', 'app', 'google-services.json');
const gs = JSON.parse(fs.readFileSync(filePath, 'utf8'));
const pkgs = (gs.client || [])
  .map((c) => c.client_info?.android_client_info?.package_name)
  .filter(Boolean);

if (!pkgs.includes('com.bsouhoola.app')) {
  console.error('google-services.json missing com.bsouhoola.app. Found:', pkgs);
  process.exit(1);
}

console.log('Validated google-services.json for com.bsouhoola.app');
