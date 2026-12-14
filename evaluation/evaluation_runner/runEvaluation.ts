import fs from 'node:fs/promises';
import path from 'node:path';
import { DEVELOPMENT_DATASET } from '../datasets/development';
import { HELD_OUT_DATASET } from '../datasets/heldOut';
import { REGRESSION_DATASET } from '../datasets/regression';
import { assertDatasetsSeparated } from '../metrics';
import { formatEvaluationReportMarkdown } from '../report';
import { runEvaluationSuite } from '../runner';
import { EXTRACTION_PROMPT_VERSION } from '../../src/services/ai/prompts/extractionPrompt';
import { AIService } from '../../src/services/ai/AIService';
import { GeminiProvider } from '../../src/services/ai/providers/GeminiProvider';
import { OpenAIProvider } from '../../src/services/ai/providers/OpenAIProvider';
import { getServerEnv } from '../../api/_env';

export interface PublishedModeArtifact {
  generatedAt: string;
  mode: 'rules_only' | 'ai_only' | 'combined';
  status: 'completed' | 'skipped_offline' | 'failed';
  note?: string;
  softwareVersion: string;
  realClientRequestsCollected: number;
  realClientRequestsTarget: number;
  syntheticSplits: {
    regression: ReturnType<typeof formatEvaluationSummaryForJson> | null;
    development: ReturnType<typeof formatEvaluationSummaryForJson> | null;
    held_out: ReturnType<typeof formatEvaluationSummaryForJson> | null;
  };
}

function formatEvaluationSummaryForJson(report: Awaited<ReturnType<typeof runEvaluationSuite>>) {
  return {
    split: report.split,
    status: report.status,
    datasetSize: report.datasetSize,
    datasetComposition: report.datasetComposition,
    evaluatedAt: report.evaluatedAt,
    modelConfig: report.modelConfig,
    modes: report.modes,
    knownLimitations: report.knownLimitations,
  };
}

export async function runAndPublishEvaluation(
  options: {
    rootDir?: string;
    liveAi?: boolean;
  } = {},
): Promise<void> {
  const rootDir = options.rootDir ?? process.cwd();
  const resultsDir = path.join(rootDir, 'evaluation', 'results');
  await fs.mkdir(resultsDir, { recursive: true });

  const sepCheck = assertDatasetsSeparated([
    REGRESSION_DATASET,
    DEVELOPMENT_DATASET,
    HELD_OUT_DATASET,
  ]);
  if (!sepCheck.valid) {
    throw new Error(`Dataset separation violated: ${sepCheck.conflicts.join('; ')}`);
  }

  const pkgRaw = await fs.readFile(path.join(rootDir, 'package.json'), 'utf8');
  const pkg = JSON.parse(pkgRaw) as { version?: string };
  const softwareVersion = pkg.version ?? '0.1.0';

  const [rulesReg, rulesDev, rulesHeldOut] = await Promise.all([
    runEvaluationSuite(REGRESSION_DATASET, { split: 'regression', modes: ['rules_only'] }),
    runEvaluationSuite(DEVELOPMENT_DATASET, { split: 'development', modes: ['rules_only'] }),
    runEvaluationSuite(HELD_OUT_DATASET, { split: 'held_out', modes: ['rules_only'] }),
  ]);

  const now = new Date().toISOString();
  const rulesArtifact: PublishedModeArtifact = {
    generatedAt: now,
    mode: 'rules_only',
    status: 'completed',
    softwareVersion,
    realClientRequestsCollected: 0,
    realClientRequestsTarget: 20,
    syntheticSplits: {
      regression: formatEvaluationSummaryForJson(rulesReg),
      development: formatEvaluationSummaryForJson(rulesDev),
      held_out: formatEvaluationSummaryForJson(rulesHeldOut),
    },
  };

  await fs.writeFile(
    path.join(resultsDir, 'rules_only.json'),
    JSON.stringify(rulesArtifact, null, 2) + '\n',
    'utf8',
  );

  let aiOnlyArtifact: PublishedModeArtifact = {
    generatedAt: now,
    mode: 'ai_only',
    status: 'skipped_offline',
    note: 'Live AI-only evaluation was not executed in offline/sandbox mode. Run with RUN_LIVE_AI_EVAL=1 and configured server-side AI credentials to benchmark live AI extraction without fabricating scores.',
    softwareVersion,
    realClientRequestsCollected: 0,
    realClientRequestsTarget: 20,
    syntheticSplits: { regression: null, development: null, held_out: null },
  };

  let combinedArtifact: PublishedModeArtifact = {
    generatedAt: now,
    mode: 'combined',
    status: 'skipped_offline',
    note: 'Live combined (AI + deterministic rules) evaluation was not executed in offline/sandbox mode. Run with RUN_LIVE_AI_EVAL=1 and configured server-side AI credentials to record live provider results.',
    softwareVersion,
    realClientRequestsCollected: 0,
    realClientRequestsTarget: 20,
    syntheticSplits: { regression: null, development: null, held_out: null },
  };

  if (options.liveAi) {
    const env = getServerEnv();
    const aiService = env.AI_API_KEY
      ? new AIService(
          env.AI_PROVIDER === 'gemini'
            ? new GeminiProvider({
                apiKey: env.AI_API_KEY,
                model: env.AI_MODEL,
                baseUrl: env.AI_BASE_URL,
                timeoutMs: env.AI_TIMEOUT_MS,
              })
            : new OpenAIProvider({
                apiKey: env.AI_API_KEY,
                model: env.AI_MODEL,
                baseUrl: env.AI_BASE_URL,
                timeoutMs: env.AI_TIMEOUT_MS,
                providerName: env.AI_PROVIDER,
              }),
        )
      : null;

    if (aiService) {
      const [liveReg, liveDev, liveHeldOut] = await Promise.all([
        runEvaluationSuite(REGRESSION_DATASET, {
          split: 'regression',
          modes: ['ai_only', 'combined'],
          aiService,
          providerName: env.AI_PROVIDER,
          modelName: env.AI_MODEL,
        }),
        runEvaluationSuite(DEVELOPMENT_DATASET, {
          split: 'development',
          modes: ['ai_only', 'combined'],
          aiService,
          providerName: env.AI_PROVIDER,
          modelName: env.AI_MODEL,
        }),
        runEvaluationSuite(HELD_OUT_DATASET, {
          split: 'held_out',
          modes: ['ai_only', 'combined'],
          aiService,
          providerName: env.AI_PROVIDER,
          modelName: env.AI_MODEL,
        }),
      ]);

      aiOnlyArtifact = {
        ...aiOnlyArtifact,
        status: 'completed',
        note: `Executed against live ${env.AI_PROVIDER} (${env.AI_MODEL}).`,
        syntheticSplits: {
          regression: formatEvaluationSummaryForJson({
            ...liveReg,
            modes: { ai_only: liveReg.modes.ai_only },
          }),
          development: formatEvaluationSummaryForJson({
            ...liveDev,
            modes: { ai_only: liveDev.modes.ai_only },
          }),
          held_out: formatEvaluationSummaryForJson({
            ...liveHeldOut,
            modes: { ai_only: liveHeldOut.modes.ai_only },
          }),
        },
      };

      combinedArtifact = {
        ...combinedArtifact,
        status: 'completed',
        note: `Executed against live ${env.AI_PROVIDER} (${env.AI_MODEL}) + deterministic verification.`,
        syntheticSplits: {
          regression: formatEvaluationSummaryForJson({
            ...liveReg,
            modes: { combined: liveReg.modes.combined },
          }),
          development: formatEvaluationSummaryForJson({
            ...liveDev,
            modes: { combined: liveDev.modes.combined },
          }),
          held_out: formatEvaluationSummaryForJson({
            ...liveHeldOut,
            modes: { combined: liveHeldOut.modes.combined },
          }),
        },
      };
    } else {
      const missingNote =
        'RUN_LIVE_AI_EVAL=1 was set, but AI_API_KEY / provider env vars were not available.';
      aiOnlyArtifact = { ...aiOnlyArtifact, status: 'failed', note: missingNote };
      combinedArtifact = { ...combinedArtifact, status: 'failed', note: missingNote };
    }
  }

  await fs.writeFile(
    path.join(resultsDir, 'ai_only.json'),
    JSON.stringify(aiOnlyArtifact, null, 2) + '\n',
    'utf8',
  );
  await fs.writeFile(
    path.join(resultsDir, 'combined.json'),
    JSON.stringify(combinedArtifact, null, 2) + '\n',
    'utf8',
  );

  const reportSections = [
    '# Spastata Independent Evaluation & Trust Report',
    '',
    `- **Generated At:** ${now}`,
    `- **Software Version:** spastata@${softwareVersion}`,
    `- **Extraction Prompt Version:** ${EXTRACTION_PROMPT_VERSION}`,
    `- **Evaluation Settings:** Deterministic \`rules_only\` executed cleanly offline; \`ai_only\` and \`combined\` require \`RUN_LIVE_AI_EVAL=1\` with server-side provider credentials (current status: \`${combinedArtifact.status}\`).`,
    '',
    '## Dataset Provenance & Collection Disclosure (Honest Audit)',
    '',
    '- **Real-world anonymized external client requests collected:** **0 / 20** (shortfall: **20**). No external third-party client project requests with publication permission exist in this repository yet. Synthetic benchmark cases are **not** presented as real external client submissions.',
    `- **Synthetic Benchmark Splits Evaluated:** ${REGRESSION_DATASET.length} regression cases (co-developed with Phase 2 rules), ${DEVELOPMENT_DATASET.length} development cases (used for failure-register fixes), and **${HELD_OUT_DATASET.length} fresh unseen synthetic held-out cases** (\`held_out\`, authored after rule freeze and never used for tuning).`,
    '- **Dataset Separation Check:** `assertDatasetsSeparated(...)` verified zero ID collisions and zero normalized text overlaps across all 64 cases.',
    '',
    '---',
    '',
    formatEvaluationReportMarkdown(rulesHeldOut),
    '---',
    '',
    formatEvaluationReportMarkdown(rulesDev),
    '---',
    '',
    '## Live AI-Only & Combined Mode Status',
    '',
    `- **ai_only:** \`${aiOnlyArtifact.status}\` — ${aiOnlyArtifact.note}`,
    `- **combined:** \`${combinedArtifact.status}\` — ${combinedArtifact.note}`,
    '- Exact structural behavior of `ai_only` and `combined` verification/demotion/rejection paths is additionally verified in Vitest (`tests/unit/evaluation.test.ts` and `tests/unit/analysisPipeline.test.ts`) using deterministic mock AI outputs.',
    '',
    '## Summary of Corrections & Limitations',
    '',
    '- High-impact failure fixes implemented prior to held-out run are logged in `evaluation/failure_register.md` (`FC-01`, `FC-02`, `FC-03`).',
    '- Remaining generalization limits: held-out metrics measure unseen **synthetic** requests rather than 20 real freelancer-contributed client requests; deterministic rules still cannot infer semantic facts omitted from explicit phrasing without an active AI extraction provider.',
    '',
  ];

  await fs.writeFile(
    path.join(rootDir, 'evaluation', 'trust_report.md'),
    reportSections.join('\n'),
    'utf8',
  );
}
