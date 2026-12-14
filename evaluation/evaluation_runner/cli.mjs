import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..', '..');

async function main() {
  const liveAi = process.argv.includes('--live-ai') || process.env.RUN_LIVE_AI_EVAL === '1';
  const server = await createServer({
    root: rootDir,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent',
  });

  try {
    const mod = await server.ssrLoadModule('/evaluation/evaluation_runner/runEvaluation.ts');
    await mod.runAndPublishEvaluation({ rootDir, liveAi });
    console.log(
      `Published evaluation artifacts to evaluation/results/ and evaluation/trust_report.md (liveAi=${liveAi}).`,
    );
  } finally {
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
