// 零依赖构建脚本：把 src/ 里的模板、样式、脚本内联成一个可离线双击打开的单文件。
// 用法：node build.mjs
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const read = (name) => readFileSync(join(root, 'src', name), 'utf8');

const template = read('template.html');
const style = read('style.css');
const audio = read('audio.js');
let game = read('game.js');

// 用户提供的头像、贱笑 MP3 与彩蛋音效在构建时内嵌成 data URI，运行时不发任何网络请求。
const assetUri = (file, mime) => 'data:' + mime + ';base64,' + readFileSync(join(root, 'src', 'assets', file)).toString('base64');
const headUri = assetUri('head-cutout.webp', 'image/webp');
const laughUri = assetUri('laugh-original.mp3', 'audio/mpeg');
const eggUri = assetUri('throw-egg.mp3', 'audio/mpeg');
game = game
  .replace('/* @@HEAD_DATA_URI@@ */', () => headUri)
  .replace('/* @@LAUGH_DATA_URI@@ */', () => laughUri)
  .replace('/* @@EGG_DATA_URI@@ */', () => eggUri);

for (const [name, source] of [['audio.js', audio], ['game.js', game]]) {
  if (/<\/script/i.test(source)) throw new Error(name + ' contains a closing script tag');
}
if (/<\/style/i.test(style)) throw new Error('style.css contains a closing style tag');

let html = template
  .replace('/* @@STYLE@@ */', () => style)
  .replace('/* @@AUDIO@@ */', () => audio)
  .replace('/* @@GAME@@ */', () => game);

if (html.includes('@@STYLE@@') || html.includes('@@AUDIO@@') || html.includes('@@GAME@@')) {
  throw new Error('Not all build markers were replaced');
}
if (html.includes('@@HEAD_DATA_URI@@') || html.includes('@@LAUGH_DATA_URI@@') || html.includes('@@EGG_DATA_URI@@')) {
  throw new Error('Asset data URI marker was not replaced');
}

const outDir = join(root, 'dist');
mkdirSync(outDir, { recursive: true });
const outFile = join(outDir, 'index.html');
writeFileSync(outFile, html, 'utf8');
// GitHub Pages 不需要 Jekyll 处理这个纯静态单文件站点，也避免额外构建步骤。
writeFileSync(join(outDir, '.nojekyll'), '', 'utf8');

const size = statSync(outFile).size;
const external = [...html.matchAll(/(?:src|href)\s*=\s*["'](https?:|\/\/)/gi)];
console.log('built ' + outFile);
console.log('size  ' + (size / 1024).toFixed(1) + ' KB');
console.log('external dependencies: ' + external.length);
console.log('embedded assets: head ' + (headUri.length / 1024).toFixed(1) + ' KB, laugh ' + (laughUri.length / 1024).toFixed(1) + ' KB, egg ' + (eggUri.length / 1024).toFixed(1) + ' KB');
