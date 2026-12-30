import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.resolve(import.meta.dirname, '..');
const distDir = path.join(rootDir, 'dist');
const htmlPath = path.join(distDir, 'index.html');

let html = fs.readFileSync(htmlPath, 'utf8');

// Inline CSS links
html = html.replace(
  /<link\s+rel="stylesheet"[^>]*href="(\.\/assets\/[^"]+\.css)"[^>]*>/g,
  (_m, relPath) => {
    const css = fs.readFileSync(path.join(distDir, relPath), 'utf8');
    return `<style>\n${css}\n</style>`;
  }
);

// Inline module JS scripts as classic deferred/DOM-ready inline script (safe in file://, data:, and sandboxed artifact webviews!)
html = html.replace(
  /<script\s+type="module"[^>]*src="(\.\/assets\/[^"]+\.js)"[^>]*><\/script>/g,
  (_m, relPath) => {
    const js = fs.readFileSync(path.join(distDir, relPath), 'utf8');
    // Escape </script> defensively if ever present
    const safeJs = js.replace(/<\/script>/gi, '<\\/script>');
    return `<script type="module">\n${safeJs}\n</script>`;
  }
);

const outPath = path.join(distDir, 'barber-panic-standalone.html');
fs.writeFileSync(outPath, html, 'utf8');
console.log(`Built standalone single-file HTML: ${outPath} (${(html.length / 1024).toFixed(1)} kB)`);
