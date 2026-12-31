import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import pkg from './package.json' with { type: 'json' };
import { words } from './tools/words';

/** One source, three builds: "main" (customer, shop, rider), "admin" (phone and PC), "web" (customer in a browser).
    Test builds add "-test" and talk to the private server in .env.test. */
export default defineConfig(({ mode }) => {
  const app = mode.startsWith('admin') ? 'admin' : mode.startsWith('web') ? 'web' : 'main';
  return {
    base: './',
    plugins: [{
      name: 'sodai-words', enforce: 'pre' as const,
      transform(code: string, id: string) { return /\/src\/(?!lang\/).*\.tsx?$/.test(id) ? words(code, id) : null; },
    }, react(), tailwindcss(), {
      name: 'sodai-admin-page',
      transformIndexHtml: (h: string) => app !== 'admin' ? h : h.replace('<title>Sodai</title>', '<title>Sodai Admin</title>').replaceAll('#059669', '#7c3aed').replaceAll('icon.svg', 'icon-admin.svg').replace(/<link rel="manifest"[^>]*>/, '').replace("localStorage.getItem('sodai-role')||'customer'", "'admin'").replace(/content="Sodai:[^"]*"/, 'content="Sodai Admin"'),
    }],
    define: { __VERSION__: JSON.stringify(pkg.version), __CODE__: String(pkg.code), __APP__: JSON.stringify(app) },
    build: { target: 'chrome87', chunkSizeWarningLimit: 900 },
  };
});
