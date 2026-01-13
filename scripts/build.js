import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from 'fs';
import { spawn } from 'child_process';

const DEBUG = process.env.DEBUG;
const FAST = process.env.FAST;

function logPublicContent() {
  try {
    const entries = readdirSync('public');
    const table = entries.reduce((table, entry) => {
      const stats = statSync('public/' + entry);

      table[entry] = {
        size: stats.size,
        modified: new Date(stats.mtime).toLocaleTimeString('en-GB', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hourCycle: 'h23',
        }),
      };

      return table;
    }, {});
    console.table(table);
  } catch (e) {
    console.log('Public directory not found or empty');
  }
}

async function emit(src, out) {
  const result = await build({
    entryPoints: [src],
    bundle: true,
    format: 'esm',
    target: 'esnext',
    platform: 'node',
    write: false,
    minify: !DEBUG,
    external: ['webview-bun'], // Keep webview-bun as external (FFI)
  });

  if (result.outputFiles && result.outputFiles.length > 0) {
    writeFileSync(out, result.outputFiles[0].text);
  }
}

async function download(src, out, transform = (uint8array) => uint8array) {
  // Create directory if it doesn't exist
  const dir = out.split('/').slice(0, -1).join('/');
  if (dir && !existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  const res = await fetch(src);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${src}. ${res.status} ${res.statusText}`);
  }
  writeFileSync(out, transform(new Uint8Array(await res.arrayBuffer())));
}

if (DEBUG) {
  logPublicContent();
  spawn('git', ['branch', '--all'], { stdio: 'inherit' });
}

// Skip downloads if FAST mode and files already exist
const shouldDownload = (path) => !FAST || !existsSync(path);

const result = await Promise.allSettled([
  // Bundle main app
  emit('app/src/main.ts', 'public/main.bundle.js'),

  // Bundle webview runner
  emit('app/src/webview.ts', 'public/webview.bundle.js'),

  // Bundle client script
  emit('client/src/script.ts', 'public/script.bundle.js'),

  // Download GitHub markdown CSS (updated to v5.8.1 from sazk07)
  shouldDownload('public/github-markdown.min.css') &&
    download(
      'https://cdnjs.cloudflare.com/ajax/libs/github-markdown-css/5.8.1/github-markdown.min.css',
      'public/github-markdown.min.css',
      (uint8array) => {
        return new TextEncoder().encode(
          new TextDecoder()
            .decode(uint8array)
            .replace('@media (prefers-color-scheme:dark)', '[data-theme=dark]')
            .replace('@media (prefers-color-scheme:light)', '[data-theme=light]'),
        );
      },
    ),

  // Download Mermaid (updated to v11 from sazk07)
  shouldDownload('public/mermaid.min.js') &&
    download(
      'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js',
      'public/mermaid.min.js',
    ),

  // Download KaTeX CSS (updated to v0.16.21)
  shouldDownload('public/katex.min.css') &&
    download(
      'https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/katex.min.css',
      'public/katex.min.css',
    ),

  // Download KaTeX fonts
  ...[
    'KaTeX_AMS-Regular.woff2',
    'KaTeX_Caligraphic-Bold.woff2',
    'KaTeX_Caligraphic-Regular.woff2',
    'KaTeX_Fraktur-Bold.woff2',
    'KaTeX_Fraktur-Regular.woff2',
    'KaTeX_Main-Bold.woff2',
    'KaTeX_Main-BoldItalic.woff2',
    'KaTeX_Main-Italic.woff2',
    'KaTeX_Main-Regular.woff2',
    'KaTeX_Math-BoldItalic.woff2',
    'KaTeX_Math-Italic.woff2',
    'KaTeX_SansSerif-Bold.woff2',
    'KaTeX_SansSerif-Italic.woff2',
    'KaTeX_SansSerif-Regular.woff2',
    'KaTeX_Script-Regular.woff2',
    'KaTeX_Size1-Regular.woff2',
    'KaTeX_Size2-Regular.woff2',
    'KaTeX_Size3-Regular.woff2',
    'KaTeX_Size4-Regular.woff2',
    'KaTeX_Typewriter-Regular.woff2',
  ].map((font) =>
    shouldDownload(`public/fonts/${font}`) &&
    download(
      `https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/fonts/${font}`,
      `public/fonts/${font}`,
    ),
  ),
]);

result.forEach((res) => {
  if (res.status === 'rejected') console.error(res.reason);
});

if (DEBUG) {
  logPublicContent();
}

console.log('Build complete!');
