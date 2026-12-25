import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { syncReleaseNotes } from '../../scripts/sync-release-notes.mjs';

/** Automatically syncs "Có gì mới" from feature/UI git commits on dev start and build. */
function syncReleaseNotesPlugin(): Plugin {
  return {
    name: 'sync-release-notes',
    buildStart() {
      syncReleaseNotes({ quiet: true });
    },
  };
}

/** Recomputes SHA-256 CSP script hashes from the emitted HTML so dist/_headers never drifts. */
function syncCspScriptHashes(): Plugin {
  return {
    name: 'sync-csp-script-hashes',
    closeBundle() {
      const distDir = resolve(process.cwd(), 'dist');
      const headersPath = resolve(distDir, '_headers');
      if (!existsSync(headersPath)) return;

      const hashes = new Set<string>();
      for (const file of ['index.html', 'offline.html']) {
        const htmlPath = resolve(distDir, file);
        if (!existsSync(htmlPath)) continue;
        const html = readFileSync(htmlPath, 'utf8');
        for (const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
          const digest = createHash('sha256').update(match[1], 'utf8').digest('base64');
          hashes.add(`'sha256-${digest}'`);
        }
      }
      if (hashes.size === 0) return;

      const headers = readFileSync(headersPath, 'utf8');
      const updated = headers.replace(
        /(script-src\s+'self')(?:\s+'sha256-[^']+')*/,
        `$1 ${Array.from(hashes).join(' ')}`,
      );
      if (updated !== headers) {
        writeFileSync(headersPath, updated, 'utf8');
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiUrl = process.env.VITE_API_URL || env.VITE_API_URL || 'http://localhost:3001/api';
  const googleClientId = process.env.VITE_GOOGLE_CLIENT_ID || env.VITE_GOOGLE_CLIENT_ID || '';

  return {
    plugins: [syncReleaseNotesPlugin(), react(), tailwindcss(), syncCspScriptHashes()],
    server: {
      host: true,
      port: 5173,
    },
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src'),
      },
      extensions: ['.ts', '.tsx', '.mjs', '.js', '.json'],
    },
    optimizeDeps: {
      // Keep MapLibre's module worker beside the package instead of rewriting it
      // into Vite's dependency cache, where WebView cannot resolve the worker URL.
      exclude: ['maplibre-gl'],
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
    },
    define: {
      __API_URL__: JSON.stringify(apiUrl),
      __GOOGLE_CLIENT_ID__: JSON.stringify(googleClientId),
    },
  };
});
