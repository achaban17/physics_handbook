// Збирає веб-частину застосунку в www/ (усе локально, без інтернету)
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('..');
const www = path.resolve('www');
fs.rmSync(www, {recursive: true, force: true});
fs.mkdirSync(path.join(www, 'models'), {recursive: true});

// Описи деталей моделей беремо з онлайн-посібника, щоб тексти були однакові
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const a = html.indexOf('const MODELS={'), b = html.indexOf('\n};', a);
if (a < 0 || b < 0) throw new Error('MODELS not found in index.html');
fs.writeFileSync('src/models.gen.js', 'export ' + html.slice(a, b + 3) + '\n');

await esbuild.build({
  entryPoints: ['src/main.js'], bundle: true, format: 'esm', minify: true,
  target: ['chrome87'], outfile: path.join(www, 'app.js'),
  loader: {'.woff2': 'file', '.woff': 'file'}, assetNames: 'fonts/[name]-[hash]',
  logLevel: 'warning', legalComments: 'none',
  plugins: [{name: 'no-fs', setup(b) { b.onResolve({filter: /^fs$/}, () => ({path: 'fs', namespace: 'stub'})); b.onLoad({filter: /.*/, namespace: 'stub'}, () => ({contents: 'module.exports={}', loader: 'js'})); }}],
  define: {'process.env.NODE_ENV': '"production"', global: 'globalThis'},
});
fs.copyFileSync('src/index.html', path.join(www, 'index.html'));
fs.copyFileSync(path.join(root, 'logo.webp'), path.join(www, 'logo.webp'));
fs.copyFileSync('targets.mind', path.join(www, 'targets.mind'));
for (const f of fs.readdirSync(path.join(root, 'models'))) if (f.endsWith('.glb'))
  fs.copyFileSync(path.join(root, 'models', f), path.join(www, 'models', f));
console.log('www ready:', fs.readdirSync(www).join(', '));
