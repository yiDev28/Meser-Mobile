import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const androidDir = path.join(__dirname, '../android');
const keystoreFileName = 'meser-mobile-release.jks';
const keystorePath = path.join(androidDir, keystoreFileName);
const propsPath = path.join(androidDir, 'keystore.properties');

if (fs.existsSync(keystorePath) || fs.existsSync(propsPath)) {
  console.error('Error: Ya existe un keystore o keystore.properties en android/.');
  console.error('No se sobrescribirá para evitar perder la firma de producción.');
  console.error(`  - ${keystorePath}`);
  console.error(`  - ${propsPath}`);
  process.exit(1);
}

function findKeytool() {
  const candidates = [];
  if (process.env.JAVA_HOME) {
    candidates.push(path.join(process.env.JAVA_HOME, 'bin', 'keytool.exe'));
    candidates.push(path.join(process.env.JAVA_HOME, 'bin', 'keytool'));
  }

  candidates.push(
    'C:\\Program Files\\Android\\Android Studio\\jbr\\bin\\keytool.exe',
    'C:\\Program Files\\Android\\Android Studio\\jre\\bin\\keytool.exe'
  );

  for (const base of [
    'C:\\Program Files\\Java',
    'C:\\Program Files\\Eclipse Adoptium',
    'C:\\Program Files\\Microsoft',
  ]) {
    if (!fs.existsSync(base)) continue;
    for (const entry of fs.readdirSync(base)) {
      candidates.push(path.join(base, entry, 'bin', 'keytool.exe'));
    }
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  return process.platform === 'win32' ? 'keytool.exe' : 'keytool';
}

const keytool = findKeytool();
const storePassword = crypto.randomBytes(24).toString('base64url');
const keyPassword = storePassword;
const keyAlias = 'meser-mobile';

console.log(`Generando keystore release en ${keystorePath}...`);

try {
  execFileSync(
    keytool,
    [
      '-genkeypair',
      '-v',
      '-storetype', 'PKCS12',
      '-keystore', keystorePath,
      '-alias', keyAlias,
      '-keyalg', 'RSA',
      '-keysize', '2048',
      '-validity', '10000',
      '-storepass', storePassword,
      '-keypass', keyPassword,
      '-dname', 'CN=Meser Mobile, OU=POS, O=Meser, L=Colombia, C=CO',
    ],
    { stdio: 'inherit' }
  );
} catch (err) {
  console.error('\nError al ejecutar keytool. Verifica que tengas JDK o Android Studio instalado.');
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}

const propsContent = [
  `storeFile=${keystoreFileName}`,
  `keyAlias=${keyAlias}`,
  `storePassword=${storePassword}`,
  `keyPassword=${keyPassword}`,
  '',
].join('\n');

fs.writeFileSync(propsPath, propsContent, { encoding: 'utf8', mode: 0o600 });

console.log('\nKeystore release creado exitosamente:');
console.log(`  - Keystore:   ${keystorePath}`);
console.log(`  - Properties: ${propsPath}`);
console.log('\nIMPORTANTE: Ambos archivos están ignorados en Git.');
console.log('Guarda una copia de respaldo segura (nube privada / gestor de contraseñas).');
console.log('Si pierdes este keystore, no podrás actualizar encima de los celulares ya instalados.');
