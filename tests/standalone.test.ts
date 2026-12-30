import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const standalonePath = path.resolve(import.meta.dirname, '../dist/barber-panic-standalone.html');

describe('standalone single-file mobile HTML artifact', () => {
  it('exists and uses a classic bottom-of-body script (no type="module") for mobile WebView compatibility', () => {
    const html = fs.readFileSync(standalonePath, 'utf8');
    expect(html).not.toMatch(/<script[^>]*type\s*=\s*["']module["']/i);
    expect(html).toMatch(/<script>[\s\S]+<\/script>\s*<\/body>/i);
  });

  it('has zero external stylesheet or script requests that could block rendering in sandboxed mobile viewers', () => {
    const html = fs.readFileSync(standalonePath, 'utf8');
    expect(html).not.toMatch(/<link[^>]*href=["']https?:\/\//i);
    expect(html).not.toMatch(/<script[^>]*src=/i);
  });

  it('provides non-zero fallback heights alongside 100dvh so auto-height iframes and older mobile browsers never collapse blank', () => {
    const html = fs.readFileSync(standalonePath, 'utf8');
    expect(html).toMatch(/min-height:\s*640px/);
    expect(html).toMatch(/height:\s*100vh/);
  });

  it('includes a CanvasRenderingContext2D.roundRect polyfill for older mobile WebViews', () => {
    const html = fs.readFileSync(standalonePath, 'utf8');
    expect(html).toMatch(/roundRect/);
    expect(html).toMatch(/CanvasRenderingContext2D/);
  });
});
