import type {
  CrossDocumentFinding,
  DocumentVersionComparison,
  ProjectDocument,
  ProjectType,
  Requirement,
  ScopeBaseline,
} from '../src/lib/types';
import { analyzeRequest } from './analyzer';
import { detectIntraRequestContradictions } from './contradictions';
import { extractExplicitDetails } from './extractors';

function normalizeSentence(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Analyses multiple uploaded project documents together while preserving source provenance
 * and never letting newer documents silently override an approved ScopeBaseline.
 */
export function analyzeMultipleDocuments(input: {
  documents: readonly ProjectDocument[];
  projectType: ProjectType;
  activeBaseline?: ScopeBaseline | null;
}): {
  findings: CrossDocumentFinding[];
  totalContradictions: number;
  combinedRequirementsCount: number;
} {
  const { documents, projectType, activeBaseline } = input;
  if (documents.length === 0) {
    return { findings: [], totalContradictions: 0, combinedRequirementsCount: 0 };
  }

  const findings: CrossDocumentFinding[] = [];
  const docAnalyses = documents.map((doc) => {
    const latest = doc.versions[doc.versions.length - 1];
    const text = latest?.extractedText ?? '';
    const analysis = doc.analysisSummary ?? analyzeRequest(text, projectType);
    return { doc, text, analysis };
  });

  // 1. Track requirements appearing in multiple documents (shared provenance)
  const reqOccurrences = new Map<
    string,
    { label: string; docIds: Set<string>; docNames: Set<string>; quotes: string[] }
  >();

  for (const item of docAnalyses) {
    for (const req of item.analysis.requirements) {
      const key = normalizeSentence(req.label);
      const entry = reqOccurrences.get(key) ?? {
        label: req.label,
        docIds: new Set<string>(),
        docNames: new Set<string>(),
        quotes: [],
      };
      entry.docIds.add(item.doc.id);
      entry.docNames.add(item.doc.sanitizedFileName);
      if (req.sourceQuote) entry.quotes.push(req.sourceQuote);
      reqOccurrences.set(key, entry);
    }
  }

  let seq = 1;
  for (const entry of reqOccurrences.values()) {
    if (entry.docIds.size >= 2) {
      findings.push({
        id: `XDOC-${String(seq++).padStart(3, '0')}`,
        kind: 'shared',
        summary: `Appears across ${entry.docIds.size} documents: ${entry.label}`,
        documentIds: [...entry.docIds],
        documentNames: [...entry.docNames],
        relatedRequirementIds: [],
        evidenceQuotes: [...new Set(entry.quotes)].slice(0, 3),
        preservesApprovedBaseline: true,
      });
    }
  }

  // 2. Pairwise conflict & baseline override protection
  for (let i = 0; i < docAnalyses.length; i++) {
    for (let j = i + 1; j < docAnalyses.length; j++) {
      const a = docAnalyses[i]!;
      const b = docAnalyses[j]!;
      const combined = `${a.text}\n${b.text}`;
      const conflicts = detectIntraRequestContradictions(
        combined,
        extractExplicitDetails(combined),
      );
      for (const conflict of conflicts) {
        findings.push({
          id: `XDOC-${String(seq++).padStart(3, '0')}`,
          kind: 'conflict',
          summary: `Cross-document conflict between "${a.doc.sanitizedFileName}" and "${b.doc.sanitizedFileName}": ${conflict.explanation}`,
          documentIds: [a.doc.id, b.doc.id],
          documentNames: [a.doc.sanitizedFileName, b.doc.sanitizedFileName],
          relatedRequirementIds: [],
          evidenceQuotes: [conflict.firstQuote, conflict.secondQuote],
          preservesApprovedBaseline: true,
        });
      }
    }
  }

  // 3. Guard against newer uploaded docs contradicting approved baseline without explicit change review
  if (activeBaseline) {
    const baseText = activeBaseline.approvedRequirements
      .map((r) => r.sourceQuote ?? r.label)
      .join('. ');
    for (const item of docAnalyses) {
      const combined = `${baseText}\n${item.text}`;
      const baselineConflicts = detectIntraRequestContradictions(
        combined,
        extractExplicitDetails(combined),
      );
      for (const c of baselineConflicts) {
        findings.push({
          id: `XDOC-${String(seq++).padStart(3, '0')}`,
          kind: 'outdated',
          summary: `Document "${item.doc.sanitizedFileName}" conflicts with approved baseline "${activeBaseline.name}" — baseline decision remains preserved pending owner review.`,
          documentIds: [item.doc.id],
          documentNames: [item.doc.sanitizedFileName],
          relatedRequirementIds: activeBaseline.approvedRequirements.map((r) => r.id),
          evidenceQuotes: [c.firstQuote, c.secondQuote],
          preservesApprovedBaseline: true,
        });
      }
    }
  }

  const combinedReqs = docAnalyses.reduce(
    (sum, item) => sum + item.analysis.requirements.length,
    0,
  );
  const conflictCount = findings.filter(
    (f) => f.kind === 'conflict' || f.kind === 'outdated',
  ).length;

  return {
    findings,
    totalContradictions: conflictCount,
    combinedRequirementsCount: combinedReqs,
  };
}

export function compareDocumentVersions(
  document: ProjectDocument,
  fromVersion: number,
  toVersion: number,
  baselineRequirements: readonly Requirement[] = [],
): DocumentVersionComparison {
  const prev = document.versions.find((v) => v.versionNumber === fromVersion);
  const next = document.versions.find((v) => v.versionNumber === toVersion);
  if (!prev || !next) {
    return {
      documentId: document.id,
      fromVersion,
      toVersion,
      addedSections: [],
      removedSections: [],
      modifiedStatements: [],
      changedQuantities: [],
      changedDeadlines: [],
      changedTechnical: [],
      newConstraints: [],
      linkedRequirementIds: [],
    };
  }

  const prevLines = prev.extractedText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const nextLines = next.extractedText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const prevSet = new Set(prevLines);
  const nextSet = new Set(nextLines);

  const addedSections = nextLines.filter((l) => !prevSet.has(l));
  const removedSections = prevLines.filter((l) => !nextSet.has(l));

  const modifiedStatements: Array<{ before: string; after: string }> = [];
  const limit = Math.min(removedSections.length, addedSections.length);
  for (let i = 0; i < limit; i++) {
    modifiedStatements.push({ before: removedSections[i]!, after: addedSections[i]! });
  }

  const prevEntities = extractExplicitDetails(prev.extractedText);
  const nextEntities = extractExplicitDetails(next.extractedText);

  const prevQty = new Set(
    prevEntities
      .filter((e) => e.type === 'quantity' || e.type === 'number')
      .map((e) => e.sourceQuote),
  );
  const changedQuantities = nextEntities
    .filter((e) => (e.type === 'quantity' || e.type === 'number') && !prevQty.has(e.sourceQuote))
    .map((e) => e.sourceQuote);

  const prevDates = new Set(
    prevEntities
      .filter((e) => e.type === 'date' || e.type === 'duration')
      .map((e) => e.sourceQuote),
  );
  const changedDeadlines = nextEntities
    .filter((e) => (e.type === 'date' || e.type === 'duration') && !prevDates.has(e.sourceQuote))
    .map((e) => e.sourceQuote);

  const prevTech = new Set(
    prevEntities.filter((e) => e.type === 'technology').map((e) => String(e.value).toLowerCase()),
  );
  const changedTechnical = nextEntities
    .filter((e) => e.type === 'technology' && !prevTech.has(String(e.value).toLowerCase()))
    .map((e) => e.sourceQuote);

  const newConstraints = addedSections.filter((l) =>
    /\b(?:must|only|without|limit|budget|compliance|encrypt|offline)\b/i.test(l),
  );

  const changedWords = new Set(
    addedSections
      .join(' ')
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 3),
  );
  const linkedRequirementIds = baselineRequirements
    .filter((r) =>
      r.label
        .toLowerCase()
        .split(/\W+/)
        .some((w) => w.length > 3 && changedWords.has(w)),
    )
    .map((r) => r.id);

  return {
    documentId: document.id,
    fromVersion,
    toVersion,
    addedSections,
    removedSections,
    modifiedStatements,
    changedQuantities,
    changedDeadlines,
    changedTechnical,
    newConstraints,
    linkedRequirementIds,
  };
}
