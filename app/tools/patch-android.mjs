// Доповнює згенерований Android-проєкт: дозвіл камери, іконка, підпис
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const man = 'android/app/src/main/AndroidManifest.xml';
let m = fs.readFileSync(man, 'utf8');
if (!m.includes('android.permission.CAMERA')) {
  m = m.replace('<application', '<uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n\n    <application');
}
fs.writeFileSync(man, m);
const res = 'android/app/src/main/res';
fs.rmSync(path.join(res, 'mipmap-anydpi-v26'), {recursive: true, force: true});
for (const d of fs.readdirSync('android-res')) for (const f of fs.readdirSync(path.join('android-res', d)))
  fs.copyFileSync(path.join('android-res', d, f), path.join(res, d, f));
// однаковий ключ підпису, щоб нові версії встановлювались поверх старих
const dir = path.join(os.homedir(), '.android');
fs.mkdirSync(dir, {recursive: true});
fs.copyFileSync('debug.keystore', path.join(dir, 'debug.keystore'));
console.log('android patched');
