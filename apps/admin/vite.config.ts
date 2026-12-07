import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';

function syncCspScriptHashes(): Plugin {
  return {
    name: 'sync-csp-script-hashes',
    closeBundle() {
      const distDir = resolve(process.cwd(), 'dist');
      const headersPath = resolve(distDir, '_headers');
      const htmlPath = resolve(distDir, 'index.html');
      if (!existsSync(headersPath) || !existsSync(htmlPath)) return;

      const html = readFileSync(htmlPath, 'utf8');
      const hashes = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g)).map(
        (m) => `'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`,
      );
      if (hashes.length === 0) return;

      const headers = readFileSync(headersPath, 'utf8');
      const updated = headers.replace(
        /(script-src\s+'self')(?:\s+'sha256-[^']+')*/,
        `$1 ${hashes.join(' ')}`,
      );
      if (updated !== headers) writeFileSync(headersPath, updated, 'utf8');
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiUrl = process.env.VITE_API_URL || env.VITE_API_URL || 'http://localhost:3001/api';

  return {
    plugins: [syncCspScriptHashes()],
    build: {
      outDir: 'dist',
      sourcemap: false,
    },
    define: {
      __API_URL__: JSON.stringify(apiUrl),
    },
  };
});
