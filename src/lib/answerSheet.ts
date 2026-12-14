import { AnswerSheetPayloadSchema } from './schemas';
import type { AnswerSheetPayload, AnswerSheetQuestion, ClientQuestion, ProjectType } from './types';

export const MAX_ANSWER_SHEET_FRAGMENT_CHARS = 16384;

export const ANSWER_SHEET_RETURN_INSTRUCTION =
  'Return this response to the freelancer so it can be reviewed and merged into the project brief.';

function stripUnsafeControlChars(value: string, allowNewlines = false): string {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code === 0) continue;
    if (code < 32 && !(allowNewlines && (code === 10 || code === 13))) continue;
    if (code === 127) continue;
    out += value[i]!;
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(segment: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) {
    throw new Error('Malformed base64url characters in fragment.');
  }
  const padded = segment + '='.repeat((4 - (segment.length % 4)) % 4);
  const base64 = padded.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Normalizes internal question IDs into clean human/client-friendly Q-001 style IDs
 * while preserving original requirement traceability links.
 */
export function buildAnswerSheetQuestions(
  questions: readonly ClientQuestion[],
  relatedLabels?: ReadonlyMap<string, string>,
): AnswerSheetQuestion[] {
  return questions.slice(0, 25).map((q, idx) => {
    const formattedId = /^Q-\d{3,}$/i.test(q.id)
      ? q.id.toUpperCase()
      : `Q-${String(idx + 1).padStart(3, '0')}`;
    const relatedIds = q.relatedItemId ? [q.relatedItemId] : [];
    const contextLabel = q.relatedItemId ? relatedLabels?.get(q.relatedItemId) : undefined;
    const contextParts = [
      contextLabel ? `Relates to: ${contextLabel}` : '',
      q.explanation || '',
    ].filter(Boolean);

    return {
      id: formattedId,
      question: stripUnsafeControlChars(q.question).trim(),
      context:
        contextParts.length > 0
          ? stripUnsafeControlChars(contextParts.join(' — ')).slice(0, 580)
          : undefined,
      relatedRequirementIds: relatedIds,
      priority: q.priority,
      optional: q.priority === 'low',
    };
  });
}

/**
 * Encodes validated answer-sheet payload into a URL-safe Base64URL string
 * guarded by a 16 KB fragment size ceiling.
 */
export function encodeAnswerSheetPayload(payload: AnswerSheetPayload): string {
  const parsed = AnswerSheetPayloadSchema.parse(payload);
  const bytes = new TextEncoder().encode(JSON.stringify(parsed));
  const encoded = bytesToBase64Url(bytes);
  if (encoded.length > MAX_ANSWER_SHEET_FRAGMENT_CHARS) {
    throw new Error(
      `Answer sheet payload (${encoded.length} chars) exceeds the ${MAX_ANSWER_SHEET_FRAGMENT_CHARS}-char URL fragment limit. Select fewer questions.`,
    );
  }
  return encoded;
}

export function buildAnswerSheetUrl(
  origin: string,
  projectType: ProjectType,
  questions: readonly ClientQuestion[],
  relatedLabels?: ReadonlyMap<string, string>,
  safeTitle?: string,
): string {
  const payload: AnswerSheetPayload = {
    v: 1,
    projectType,
    title: safeTitle ? stripUnsafeControlChars(safeTitle).trim().slice(0, 140) : undefined,
    questions: buildAnswerSheetQuestions(questions, relatedLabels),
  };
  const encoded = encodeAnswerSheetPayload(payload);
  const normalizedOrigin = origin.replace(/\/+$/, '');
  return `${normalizedOrigin}/answer#${encoded}`;
}

export type DecodeAnswerSheetResult =
  | { ok: true; payload: AnswerSheetPayload }
  | {
      ok: false;
      errorCode: 'missing' | 'oversized' | 'malformed' | 'invalid_schema';
      message: string;
    };

/**
 * Decodes, verifies size limits, and Zod-validates the URL fragment strictly client-side.
 * Never sends questions or payloads over HTTP.
 */
export function decodeAnswerSheetFragment(rawHash: string): DecodeAnswerSheetResult {
  const fragment = rawHash.startsWith('#') ? rawHash.slice(1).trim() : rawHash.trim();

  if (!fragment) {
    return {
      ok: false,
      errorCode: 'missing',
      message:
        'No answer-sheet question payload was found in the URL fragment (#...). Ask the freelancer to resend the full link.',
    };
  }

  if (fragment.length > MAX_ANSWER_SHEET_FRAGMENT_CHARS) {
    return {
      ok: false,
      errorCode: 'oversized',
      message: `Answer-sheet payload exceeds the ${MAX_ANSWER_SHEET_FRAGMENT_CHARS}-character safety limit and was rejected.`,
    };
  }

  let jsonText: string;
  try {
    const bytes = base64UrlToBytes(fragment);
    jsonText = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return {
      ok: false,
      errorCode: 'malformed',
      message: 'The answer-sheet link appears truncated or corrupted and could not be decoded.',
    };
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(jsonText);
  } catch {
    return {
      ok: false,
      errorCode: 'malformed',
      message: 'The decoded answer-sheet link is not valid JSON.',
    };
  }

  const parsed = AnswerSheetPayloadSchema.safeParse(rawJson);
  if (!parsed.success) {
    return {
      ok: false,
      errorCode: 'invalid_schema',
      message:
        parsed.error.issues[0]?.message ??
        'The answer-sheet link does not match a supported question schema.',
    };
  }

  const sanitized: AnswerSheetPayload = {
    ...parsed.data,
    title: parsed.data.title ? stripUnsafeControlChars(parsed.data.title) : undefined,
    questions: parsed.data.questions.map((q) => ({
      ...q,
      id: stripUnsafeControlChars(q.id),
      question: stripUnsafeControlChars(q.question),
      context: q.context ? stripUnsafeControlChars(q.context) : undefined,
      relatedRequirementIds: q.relatedRequirementIds.map((id) => stripUnsafeControlChars(id)),
    })),
  };

  return { ok: true, payload: sanitized };
}

function escapeMultilineAnswer(rawAnswer: string): string {
  const clean = stripUnsafeControlChars(rawAnswer, true).trim();
  if (!clean) {
    return '[Unanswered]';
  }
  return clean
    .split(/\r?\n/)
    .map((line) => (/^Question ID:/i.test(line) ? `  ${line}` : line))
    .join('\n');
}

/**
 * Formats client answers into the exact structured SPASTATA CLIENT REPLY block
 * compatible with rules/replyMerge.ts parseStructuredClientReply().
 */
export function formatAnswerSheetReply(
  questions: readonly AnswerSheetQuestion[],
  answers: Readonly<Record<string, string>>,
): string {
  const blocks = questions.map((q) => {
    const raw = answers[q.id] ?? '';
    const answerText = escapeMultilineAnswer(raw);
    return [`Question ID: ${q.id}`, `Question: ${q.question}`, `Answer: ${answerText}`].join('\n');
  });

  return ['SPASTATA CLIENT REPLY', '', blocks.join('\n\n')].join('\n');
}

/**
 * Copies text via modern Clipboard API with a textarea + execCommand fallback.
 */
export async function copyTextWithFallback(content: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(content);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  if (typeof document === 'undefined' || !document.body) {
    return false;
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = content;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
