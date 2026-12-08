import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import type { Handlers } from '@lumenair/server/handler';
import type { handleApiRequest } from '@lumenair/server/http';

interface ApiModules {
  handler: { getHandlers: () => Handlers };
  http: { handleApiRequest: typeof handleApiRequest };
}

/** Serves /api/* from the same framework-agnostic handlers during `vite dev`. */
function localApiPlugin(): Plugin {
  return {
    name: 'lumenair-local-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/') && !req.url?.startsWith('/healthz')) {
          next();
          return;
        }
        void (async () => {
          const modules: ApiModules = {
            handler: (await server.ssrLoadModule(
              '/../server/src/presentation/handler.ts',
            )) as ApiModules['handler'],
            http: (await server.ssrLoadModule(
              '/../server/src/presentation/http.ts',
            )) as ApiModules['http'],
          };
          const handled = await modules.http.handleApiRequest(
            req,
            res,
            modules.handler.getHandlers(),
          );
          if (!handled) next();
        })().catch(next);
      });
    },
  };
}

/**
 * Copies server-only GEMINI_* settings from .env / .env.local into process.env for the
 * dev API. They are never exposed to the client bundle (no VITE_ prefix, no `define`).
 * Values already set in the real environment win.
 */
function loadServerEnv(mode: string): void {
  const fileEnv = loadEnv(mode, '../..', 'GEMINI_');
  for (const [key, value] of Object.entries(fileEnv)) {
    process.env[key] ??= value;
  }
}

export default defineConfig(({ mode }) => {
  loadServerEnv(mode);
  return {
    envDir: '../..',
    plugins: [react(), tailwindcss(), localApiPlugin()],
    server: { port: 5173 },
    build: { target: 'es2022', sourcemap: false, outDir: '../../dist', emptyOutDir: true },
  };
});
