import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.resolve(import.meta.dirname, '..');
const distDir = path.join(rootDir, 'dist');
const htmlPath = path.join(distDir, 'index.html');

let html = fs.readFileSync(htmlPath, 'utf8');
let bundledJs = '';

// Inline CSS links
html = html.replace(
  /<link\s+rel="stylesheet"[^>]*href="(\.\/assets\/[^"]+\.css)"[^>]*>/g,
  (_m, relPath) => {
    const css = fs.readFileSync(path.join(distDir, relPath), 'utf8');
    return `<style>\n${css}\n</style>`;
  }
);

// Extract module script from <head> and re-inject as a classic IIFE <script> right before </body>
html = html.replace(
  /<script\s+type="module"[^>]*src="(\.\/assets\/[^"]+\.js)"[^>]*><\/script>/g,
  (_m, relPath) => {
    const js = fs.readFileSync(path.join(distDir, relPath), 'utf8');
    bundledJs += js.replace(/<\/script>/gi, '<\\/script>') + '\n';
    return '';
  }
);

if (!bundledJs.trim()) {
  throw new Error('Could not find built JS bundle to inline');
}

html = html.replace(
  /<\/body>/i,
  `<script>\n(function(){"use strict";\n${bundledJs}\n})();\n</script>\n</body>`
);

const outPath = path.join(distDir, 'barber-panic-standalone.html');
fs.writeFileSync(outPath, html, 'utf8');
console.log(`Built standalone single-file HTML: ${outPath} (${(html.length / 1024).toFixed(1)} kB)`);
