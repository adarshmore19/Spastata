import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Serves /api/* locally during `npm run dev` so full-stack testing works
 * without requiring Vercel CLI login. Never bundled into production `dist/`.
 */
function localApiDevPlugin(): Plugin {
  const ALLOWED_ROUTES = new Set([
    'analyze',
    'auth',
    'projects',
    'analyses',
    'versions',
    'share',
    'portal',
    'activity',
    'scope',
    'specs',
    'documents',
    'integrations',
  ]);

  return {
    name: 'spastata-local-api-dev',
    configureServer(server) {
      const loaded = loadEnv(server.config.mode, process.cwd(), '');
      for (const [key, value] of Object.entries(loaded)) {
        if (process.env[key] === undefined) {
          process.env[key] = value;
        }
      }

      server.middlewares.use('/api', async (req, res, next) => {
        if (!req.url) return next();

        const urlObj = new URL(req.url, 'http://localhost');
        const routeName = urlObj.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
        if (!ALLOWED_ROUTES.has(routeName)) {
          return next();
        }

        const query: Record<string, string> = {};
        for (const [k, v] of urlObj.searchParams.entries()) {
          query[k] = v;
        }

        let rawBody = '';
        req.on('data', (chunk: Buffer) => {
          rawBody += chunk.toString('utf8');
        });
        req.on('end', async () => {
          try {
            const { default: handler } = (await server.ssrLoadModule(`/api/${routeName}.ts`)) as {
              default: (vReq: unknown, vRes: unknown) => Promise<void>;
            };

            let parsedBody: unknown = undefined;
            if (rawBody.trim()) {
              try {
                parsedBody = JSON.parse(rawBody);
              } catch {
                parsedBody = rawBody;
              }
            }

            const vercelReq = {
              method: req.method,
              headers: req.headers,
              query,
              body: parsedBody,
            };

            const vercelRes = {
              setHeader(name: string, value: string) {
                res.setHeader(name, value);
                return vercelRes;
              },
              status(code: number) {
                res.statusCode = code;
                return vercelRes;
              },
              json(payload: unknown) {
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify(payload));
                return vercelRes;
              },
              end() {
                res.end();
                return vercelRes;
              },
            };

            await handler(vercelReq, vercelRes);
          } catch (err) {
            next(err);
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localApiDevPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@rules': path.resolve(__dirname, './rules'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          'supabase-vendor': ['@supabase/supabase-js'],
          'validation-vendor': ['zod'],
        },
      },
    },
  },
});
