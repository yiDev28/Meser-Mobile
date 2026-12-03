import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const androidDir = path.join(__dirname, '../android');
const tasks = process.argv.slice(2);

if (tasks.length === 0) {
  console.error('Uso: node scripts/run-gradle.mjs <task...>');
  process.exit(1);
}

function findJavaHome() {
  if (process.env.JAVA_HOME && fs.existsSync(path.join(process.env.JAVA_HOME, 'bin', 'java.exe'))) {
    return process.env.JAVA_HOME;
  }

  const candidates = [
    'C:\\Program Files\\Android\\Android Studio\\jbr',
    'C:\\Program Files\\Android\\Android Studio\\jre',
  ];

  for (const base of [
    'C:\\Program Files\\Java',
    'C:\\Program Files\\Eclipse Adoptium',
    'C:\\Program Files\\Microsoft',
  ]) {
    if (!fs.existsSync(base)) continue;
    for (const entry of fs.readdirSync(base)) {
      candidates.push(path.join(base, entry));
    }
  }

  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'bin', 'java.exe'))) {
      return candidate;
    }
  }

  return undefined;
}

const env = { ...process.env };
const detectedJavaHome = findJavaHome();
if (detectedJavaHome) {
  env.JAVA_HOME = detectedJavaHome;
  const pathKey = Object.keys(env).find(k => k.toLowerCase() === 'path') ?? 'PATH';
  env[pathKey] = `${path.join(detectedJavaHome, 'bin')}${path.delimiter}${env[pathKey] ?? ''}`;
}

if (process.platform === 'win32') {
  const comspec = process.env.ComSpec || 'C:\\Windows\\System32\\cmd.exe';
  execFileSync(comspec, ['/d', '/s', '/c', 'gradlew.bat', ...tasks], {
    cwd: androidDir,
    env,
    stdio: 'inherit',
  });
} else {
  execFileSync(path.join(androidDir, 'gradlew'), tasks, {
    cwd: androidDir,
    env,
    stdio: 'inherit',
  });
}
