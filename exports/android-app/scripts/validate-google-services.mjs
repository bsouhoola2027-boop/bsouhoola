import fs from 'node:fs';
import path from 'node:path';

const expectedPackage = 'com.bsouhoola.app';
const filePath = path.resolve(process.cwd(), 'android', 'app', 'google-services.json');

if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
  console.error('google-services.json is missing or empty.');
  process.exit(1);
}

let gs;
try {
  gs = JSON.parse(fs.readFileSync(filePath, 'utf8'));
} catch {
  console.error('google-services.json is not valid JSON. Re-export the file from Firebase Console and encode it as Base64.');
  process.exit(1);
}

const configCandidates = [
  path.resolve(process.cwd(), 'firebase-applet-config.json'),
  path.resolve(process.cwd(), '..', '..', 'firebase-applet-config.json'),
];
let expectedProjectId = 'gen-lang-client-0081759132';
for (const candidate of configCandidates) {
  if (fs.existsSync(candidate)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (cfg.projectId) {
        expectedProjectId = String(cfg.projectId);
        break;
      }
    } catch {
      // Ignore unreadable candidate and keep default expected project ID
    }
  }
}

const actualProjectId = gs?.project_info?.project_id;
if (!actualProjectId || actualProjectId !== expectedProjectId) {
  console.error(
    `google-services.json project_id mismatch. Expected "${expectedProjectId}", found "${actualProjectId || 'missing'}".`
  );
  process.exit(1);
}

const clients = Array.isArray(gs?.client) ? gs.client : [];
const matchedClient = clients.find(
  (c) => c?.client_info?.android_client_info?.package_name === expectedPackage
);

if (!matchedClient) {
  const pkgs = clients
    .map((c) => c?.client_info?.android_client_info?.package_name)
    .filter(Boolean);
  console.error(`google-services.json missing Android package "${expectedPackage}". Found: ${pkgs.join(', ') || 'none'}`);
  process.exit(1);
}

const hasApiKey = Array.isArray(matchedClient.api_key) && matchedClient.api_key.some((k) => Boolean(k?.current_key));
if (!hasApiKey) {
  console.error(`google-services.json entry for "${expectedPackage}" is missing an api_key.`);
  process.exit(1);
}

// Read expected Web OAuth Client ID if available
let expectedWebClientId = '';
for (const candidate of configCandidates) {
  if (fs.existsSync(candidate)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (cfg.oAuthClientId) {
        expectedWebClientId = String(cfg.oAuthClientId).trim();
        break;
      }
    } catch {
      // Ignore unreadable candidate
    }
  }
}

const oauthClients = Array.isArray(matchedClient.oauth_client) ? matchedClient.oauth_client : [];
const androidOAuthClients = oauthClients.filter((o) => Number(o?.client_type) === 1);
const webOAuthClients = oauthClients.filter((o) => Number(o?.client_type) === 3);

if (androidOAuthClients.length === 0) {
  console.warn(
    `::warning::google-services.json has NO Android OAuth client (client_type=1) for "${expectedPackage}". ` +
    'Add your release SHA-1 and SHA-256 fingerprints in Firebase Console and re-download google-services.json for Google Sign-In to work on Android (avoids error code 10).'
  );
} else {
  const withHash = androidOAuthClients.filter((o) => Boolean(o?.android_info?.certificate_hash));
  console.log(`OAuth Android clients (SHA-1 registered): ${withHash.length}`);
}

if (webOAuthClients.length === 0) {
  console.warn(
    '::warning::google-services.json has NO Web OAuth client (client_type=3). ' +
    'Enable Google Sign-in Provider in Firebase Console -> Authentication -> Sign-in method and re-download google-services.json.'
  );
} else if (expectedWebClientId && !webOAuthClients.some((o) => o?.client_id === expectedWebClientId)) {
  console.warn(
    '::warning::google-services.json Web OAuth client (client_type=3) does not match firebase-applet-config.json oAuthClientId. ' +
    'Ensure Android and Web point to the same Firebase project.'
  );
} else {
  console.log('OAuth Web client (client_type=3): verified.');
}

console.log(`Validated google-services.json for project "${actualProjectId}" and package "${expectedPackage}".`);

