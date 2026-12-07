import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Serves /api/analyze locally during `npm run dev` so full-stack testing works
 * without requiring Vercel CLI login. Never bundled into production `dist/`.
 */
function localApiDevPlugin(): Plugin {
  return {
    name: 'spastata-local-api-dev',
    configureServer(server) {
      const loaded = loadEnv(server.config.mode, process.cwd(), '');
      for (const [key, value] of Object.entries(loaded)) {
        if (process.env[key] === undefined) {
          process.env[key] = value;
        }
      }

      server.middlewares.use('/api/analyze', async (req, res, next) => {
        if (!req.url) return next();

        let rawBody = '';
        req.on('data', (chunk: Buffer) => {
          rawBody += chunk.toString('utf8');
        });
        req.on('end', async () => {
          try {
            const { default: handler } = (await server.ssrLoadModule('/api/analyze.ts')) as {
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
});
