import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

interface TauriConfSnippet {
  productName?: string;
  version?: string;
}

function readAppMeta(): { name: string; version: string } {
  const confPath = resolve(import.meta.dirname, 'src-tauri/tauri.conf.json');
  const raw = readFileSync(confPath, 'utf-8');
  const parsed = JSON.parse(raw) as TauriConfSnippet;
  return {
    name: parsed.productName || 'MDView',
    version: parsed.version || '0.2.0',
  };
}

const appMeta = readAppMeta();

export default defineConfig({
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
  define: {
    __APP_NAME__: JSON.stringify(appMeta.name),
    __APP_VERSION__: JSON.stringify(appMeta.version),
  },
  plugins: [
    {
      name: 'inject-app-title',
      transformIndexHtml(html) {
        return html.replace(/__APP_NAME__/g, appMeta.name);
      },
    },
  ],
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
