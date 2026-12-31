// Builds the Android app: first the web app, then the package around it. android/README.md says what this needs.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const android = join(root, 'android');
const windows = process.platform === 'win32';

const stop = (message) => {
  console.error(message);
  process.exit(1);
};
const run = (command, args, cwd) => {
  // On Windows both commands are batch files, which only a shell can start.
  const { status } = spawnSync(command, args, { cwd, stdio: 'inherit', shell: windows });
  if (status !== 0) stop(`${command} ${args.join(' ')} failed.`);
};

if (!process.env.ANDROID_HOME && !existsSync(join(android, 'local.properties'))) stop('The Android SDK was not found. Set ANDROID_HOME to its folder.');
if (!existsSync(join(android, 'key.properties'))) stop('android/key.properties is missing. Without the key that signed the last version, a phone does not accept the new one. See android/README.md.');

run('npm', ['run', 'build'], root);
run(windows ? 'gradlew.bat' : './gradlew', ['assembleRelease', 'lintRelease'], android);

const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const target = join(android, `ChessReview-${version}.apk`);
copyFileSync(join(android, 'app/build/outputs/apk/release/app-release.apk'), target);
console.log(`\n${target}, ${Math.round(statSync(target).size / 1e6)} MB`);
