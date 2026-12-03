import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8'));
const version = pkg.version;

const semverParts = version.split('-')[0].split('.').map(n => Number.parseInt(n, 10) || 0);
const versionCode = (semverParts[0] * 10000) + ((semverParts[1] ?? 0) * 100) + (semverParts[2] ?? 0);

const releaseDir = path.join(__dirname, '../android/app/build/outputs/apk/release');
const sourceApkPath = path.join(releaseDir, 'app-release.apk');

if (!fs.existsSync(sourceApkPath)) {
  console.error(`Error: APK firmado no encontrado en ${sourceApkPath}`);
  console.error('Ejecuta primero: npm run android:release');
  process.exit(1);
}

const apkFileName = `Meser-Mobile-${version}.apk`;
const versionedApkPath = path.join(releaseDir, apkFileName);
fs.copyFileSync(sourceApkPath, versionedApkPath);

const apkBuffer = fs.readFileSync(versionedApkPath);
const size = apkBuffer.length;
const sha256 = crypto.createHash('sha256').update(apkBuffer).digest('hex');

const manifest = {
  version,
  versionCode,
  apkFile: apkFileName,
  downloadUrl: 'https://meser-updates.yiduard.dev/meser-mobile/Meser-Mobile.apk',
  size,
  sha256,
  releasedAt: new Date().toISOString(),
};

const manifestPath = path.join(releaseDir, 'latest.json');
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

const targetHost = 'yidev@192.168.1.50';
const targetMobileDir = '~/meser/meser-updates/meser-mobile/';
const targetRootDir = '~/meser/meser-updates/';

const portalHtmlPath = path.resolve(__dirname, '../../MeserDesktop/scripts/downloads-index.html');
const hasPortalHtml = fs.existsSync(portalHtmlPath);

console.log(`Publicando Meser Mobile v${version} (code ${versionCode}) al servidor ASUS (${targetHost})...`);

// 1. Asegurar directorio remoto
execSync(`ssh ${targetHost} "mkdir -p ${targetMobileDir}"`, { stdio: 'inherit' });

// 2. Subir primero el APK completo (y portal HTML si existe)
// (NO subir latest.json hasta que el APK y su symlink estén listos para evitar descargas a medias)
const binaryUploads = [`"${versionedApkPath}"`];
if (hasPortalHtml) {
  binaryUploads.push(`"${portalHtmlPath}"`);
}

console.log(`Subiendo ${apkFileName} (${(size / (1024 * 1024)).toFixed(1)} MB)...`);
execSync(`scp ${binaryUploads.join(' ')} ${targetHost}:${targetMobileDir}`, { stdio: 'inherit' });

// 3. Actualizar symlink fijo Meser-Mobile.apk y mover portal HTML a la raíz
const remoteCommands = [
  `ln -sfn '${apkFileName}' ${targetMobileDir}Meser-Mobile.apk`,
];
if (hasPortalHtml) {
  remoteCommands.push(`mv -f ${targetMobileDir}downloads-index.html ${targetRootDir}index.html`);
}

console.log('Actualizando enlace fijo y página de descargas en el servidor...');
execSync(`ssh ${targetHost} "${remoteCommands.join(' && ')}"`, { stdio: 'inherit' });

// 4. Subir latest.json AL FINAL (publicación atómica)
console.log('Publicando latest.json...');
execSync(`scp "${manifestPath}" ${targetHost}:${targetMobileDir}`, { stdio: 'inherit' });

console.log('\nPublicación completada exitosamente.');
console.log('Portal de descargas: https://meser-updates.yiduard.dev/');
console.log('Enlace directo Android: https://meser-updates.yiduard.dev/meser-mobile/Meser-Mobile.apk');
console.log('Manifiesto de versión: https://meser-updates.yiduard.dev/meser-mobile/latest.json\n');
