#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'web-dist');
const ASSETS_DIR = path.join(DIST_DIR, 'assets');
const NODE_MODULES_ASSETS = path.join(ASSETS_DIR, 'node_modules');
const VENDOR_MODULES_ASSETS = path.join(ASSETS_DIR, 'vendor_modules');
const JS_DIR = path.join(DIST_DIR, '_expo', 'static', 'js', 'web');

// Cloudflare Pages skips uploading directories named `node_modules`.
// Rename `web-dist/assets/node_modules` -> `web-dist/assets/vendor_modules`
// and rewrite all bundle references accordingly.
if (fs.existsSync(NODE_MODULES_ASSETS)) {
  if (fs.existsSync(VENDOR_MODULES_ASSETS)) {
    fs.rmSync(VENDOR_MODULES_ASSETS, { recursive: true, force: true });
  }
  fs.renameSync(NODE_MODULES_ASSETS, VENDOR_MODULES_ASSETS);
  console.log('[post-web-build] Renamed assets/node_modules -> assets/vendor_modules');
}

if (fs.existsSync(JS_DIR)) {
  const files = fs.readdirSync(JS_DIR).filter((f) => f.endsWith('.js'));
  for (const file of files) {
    const filePath = path.join(JS_DIR, file);
    const content = fs.readFileSync(filePath, 'utf8');
    if (content.includes('assets/node_modules/')) {
      const updated = content.replaceAll('assets/node_modules/', 'assets/vendor_modules/');
      fs.writeFileSync(filePath, updated, 'utf8');
      console.log(`[post-web-build] Rewrote asset paths in ${file}`);
    }
  }
}

// Export public catalog & directory JSON files for OTA catalog sync (/catalogShows.json, /episodes/*.json)
const STATIC_JSON_EXPORTS = [
  ['src/data/catalogShows.json', 'catalogShows.json'],
  ['src/data/channelFeeds.json', 'channelFeeds.json'],
];

if (fs.existsSync(DIST_DIR)) {
  for (const [srcRel, destName] of STATIC_JSON_EXPORTS) {
    const srcPath = path.join(ROOT_DIR, srcRel);
    const destPath = path.join(DIST_DIR, destName);
    if (fs.existsSync(srcPath)) {
      fs.copyFileSync(srcPath, destPath);
      console.log(`[post-web-build] Exported public JSON -> web-dist/${destName}`);
    }
  }
  const srcEpisodesDir = path.join(ROOT_DIR, 'src/data/episodes');
  const destEpisodesDir = path.join(DIST_DIR, 'episodes');
  if (fs.existsSync(srcEpisodesDir)) {
    fs.mkdirSync(destEpisodesDir, { recursive: true });
    for (const file of fs.readdirSync(srcEpisodesDir)) {
      if (!file.endsWith('.json')) continue;
      fs.copyFileSync(path.join(srcEpisodesDir, file), path.join(destEpisodesDir, file));
      console.log(`[post-web-build] Exported episode shard -> web-dist/episodes/${file}`);
    }
  }

  const headersPath = path.join(DIST_DIR, '_headers');
  const headersContent = [
    '/_expo/static/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    '/assets/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    '/vendor/*.wasm',
    '  Content-Type: application/wasm',
    '  Cache-Control: public, max-age=604800',
    '',
    '/index.html',
    '  Cache-Control: no-cache',
    '',
    '/catalogShows.json',
    '  Access-Control-Allow-Origin: *',
    '  Cache-Control: public, max-age=300',
    '',
    '/episodes/*',
    '  Access-Control-Allow-Origin: *',
    '  Cache-Control: public, max-age=3600',
    '',
    '/curatedCatalog.json',
    '  Access-Control-Allow-Origin: *',
    '  Cache-Control: public, max-age=300',
    '',
    '/channelFeeds.json',
    '  Access-Control-Allow-Origin: *',
    '  Cache-Control: public, max-age=300',
    '',
  ].join('\n');
  fs.writeFileSync(headersPath, headersContent, 'utf8');
  console.log('[post-web-build] Wrote web-dist/_headers');

  const indexHtmlPath = path.join(DIST_DIR, 'index.html');
  const compatSnippet = `<script>
(function(){
  try {
    new Function('var o={a:1};return (o?.a??0)===1;')();
  } catch (e) {
    location.replace('/lite.html');
  }
})();
</script>`;
  if (fs.existsSync(indexHtmlPath)) {
    let html = fs.readFileSync(indexHtmlPath, 'utf-8');
    if (!html.includes('/lite.html')) {
      html = html.replace('<head>', `<head>\n    ${compatSnippet}`);
      fs.writeFileSync(indexHtmlPath, html, 'utf-8');
      console.log('[post-web-build] Injected legacy Safari -> /lite.html fallback redirect.');
    }
  }
}
