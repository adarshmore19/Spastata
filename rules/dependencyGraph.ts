function randomUUID(): string {
  return globalThis.crypto.randomUUID();
}
import type {
  DependencyGraphEdge,
  DependencyGraphNode,
  DependencyImpactSnapshot,
  ScopeBaseline,
  ScopeChangeProposal,
} from '../src/lib/types';

interface InferredDependencyTemplate {
  triggerRegex: RegExp;
  dependencies: ReadonlyArray<{
    id: string;
    label: string;
    note: string;
  }>;
}

const INFERRED_TEMPLATES: readonly InferredDependencyTemplate[] = [
  {
    triggerRegex: /\b(?:payment|checkout|billing|stripe|razorpay|paypal)\b/i,
    dependencies: [
      {
        id: 'INFER-PAY-PROVIDER',
        label: 'Payment provider selection',
        note: 'Payment capability depends on selecting and onboarding a payment gateway.',
      },
      {
        id: 'INFER-ORDER-MGMT',
        label: 'Order management',
        note: 'Checkout flows typically require order lifecycle state tracking.',
      },
      {
        id: 'INFER-TXN-RECORDS',
        label: 'Transaction records',
        note: 'Successful/failed payments and refunds require auditable transaction logs.',
      },
      {
        id: 'INFER-REFUND-FLOW',
        label: 'Refund handling',
        note: 'Payment gateways introduce refund and dispute workflow expectations.',
      },
      {
        id: 'INFER-NOTIFY-FLOW',
        label: 'Notification workflows',
        note: 'Receipts and payment failure alerts depend on transactional notifications.',
      },
    ],
  },
  {
    triggerRegex: /\b(?:two[-\s]?factor|2fa|mfa|authenticated|sso|oauth)\b/i,
    dependencies: [
      {
        id: 'INFER-USER-AUTH',
        label: 'User authentication & session state',
        note: 'Access verification builds upon account registration and session tokens.',
      },
    ],
  },
  {
    triggerRegex: /\b(?:inventory|e[-\s]?commerce|catalog)\b/i,
    dependencies: [
      {
        id: 'INFER-PRODUCT-CATALOG',
        label: 'Product catalog schema',
        note: 'Inventory tracking relies on unique SKU and catalog storage.',
      },
    ],
  },
  {
    triggerRegex: /\b(?:mobile\s+app(?:lication)?|ios|android)\b/i,
    dependencies: [
      {
        id: 'INFER-API-BACKEND',
        label: 'Versioned backend API & auth',
        note: 'Mobile clients depend on authenticated REST/API endpoints and release signing.',
      },
    ],
  },
];

/**
 * Builds an interactive dependency graph snapshot covering:
 * - Approved baseline requirements & unresolved MissingDecisions
 * - Active scope proposals (added, modified, removed, potential_conflict)
 * - Inferred relationships clearly marked `inferred: true` (never auto-promoted to confirmed scope)
 */
export function buildDependencyImpactSnapshot(input: {
  projectId: string;
  baseline?: ScopeBaseline | null;
  proposals?: readonly ScopeChangeProposal[];
}): DependencyImpactSnapshot {
  const { projectId, baseline, proposals = [] } = input;
  const nodeMap = new Map<string, DependencyGraphNode>();
  const edgeMap = new Map<string, DependencyGraphEdge>();
  const affectedIds = new Set<string>();
  const brokenIds = new Set<string>();
  const unresolvedIds = new Set<string>();

  const removedIds = new Set<string>();
  const modifiedOrConflictedIds = new Set<string>();
  for (const prop of proposals) {
    if (prop.reviewStatus === 'rejected') continue;
    if (prop.classification === 'removed') {
      prop.relatedRequirementIds.forEach((id) => removedIds.add(id));
    } else if (prop.classification === 'modified' || prop.classification === 'potential_conflict') {
      prop.relatedRequirementIds.forEach((id) => modifiedOrConflictedIds.add(id));
    }
  }

  if (baseline) {
    for (const dec of baseline.unresolvedDecisions) {
      nodeMap.set(dec.id, {
        id: dec.id,
        label: dec.label,
        kind: 'missing_decision',
        state: 'unresolved',
        classification: 'Missing',
        inferred: false,
      });
      unresolvedIds.add(dec.id);
    }

    for (const req of baseline.approvedRequirements) {
      const isRemoved = removedIds.has(req.id);
      const isModified = modifiedOrConflictedIds.has(req.id);
      nodeMap.set(req.id, {
        id: req.id,
        label: req.label,
        kind: 'requirement',
        state: isRemoved ? 'broken' : isModified ? 'modified' : 'existing',
        classification: req.classification,
        inferred: false,
      });
    }

    for (const req of baseline.approvedRequirements) {
      for (const dep of req.dependencies ?? []) {
        const targetId =
          dep.targetId ?? `UNRESOLVED-${dep.targetLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        if (!nodeMap.has(targetId)) {
          nodeMap.set(targetId, {
            id: targetId,
            label: dep.targetLabel,
            kind: dep.satisfied ? 'requirement' : 'missing_decision',
            state: dep.satisfied ? 'existing' : 'unresolved',
            inferred: !dep.targetId,
          });
        }
        const targetRemoved = removedIds.has(targetId);
        const targetModified = modifiedOrConflictedIds.has(targetId);
        const edgeStatus = targetRemoved ? 'broken' : !dep.satisfied ? 'unresolved' : 'existing';

        if (targetRemoved) {
          brokenIds.add(req.id);
          affectedIds.add(req.id);
          const existingNode = nodeMap.get(req.id);
          if (existingNode && existingNode.state === 'existing') {
            nodeMap.set(req.id, { ...existingNode, state: 'affected' });
          }
        } else if (targetModified) {
          affectedIds.add(req.id);
          const existingNode = nodeMap.get(req.id);
          if (existingNode && existingNode.state === 'existing') {
            nodeMap.set(req.id, { ...existingNode, state: 'affected' });
          }
        }

        if (!dep.satisfied) {
          unresolvedIds.add(targetId);
        }

        const edgeKey = `${req.id}::${dep.relationship}::${targetId}`;
        edgeMap.set(edgeKey, {
          id: `edge-${edgeMap.size + 1}`,
          fromId: req.id,
          toId: targetId,
          relationship: dep.relationship,
          status: edgeStatus,
          inferred: false,
          note: dep.note,
        });
      }
    }
  }

  // Incorporate active proposals & inferred dependencies (strictly marked inferred: true)
  for (const prop of proposals) {
    if (prop.reviewStatus === 'rejected' || prop.classification === 'unchanged') continue;
    const req = prop.proposedRequirement ?? prop.originalRequirement;
    if (!req) continue;

    if (!nodeMap.has(req.id)) {
      nodeMap.set(req.id, {
        id: req.id,
        label: req.label,
        kind: 'requirement',
        state:
          prop.classification === 'added'
            ? 'new'
            : prop.classification === 'removed'
              ? 'broken'
              : 'modified',
        classification: req.classification,
        inferred: false,
      });
    }

    const searchText = `${req.label} ${prop.evidenceQuote ?? ''}`;
    for (const template of INFERRED_TEMPLATES) {
      if (!template.triggerRegex.test(searchText)) continue;
      for (const dep of template.dependencies) {
        const matchedBaseline = baseline?.approvedRequirements.find(
          (b) =>
            b.label.toLowerCase().includes(dep.label.split(' ')[0]?.toLowerCase() ?? '') ||
            (b.sourceQuote ?? '')
              .toLowerCase()
              .includes(dep.label.split(' ')[0]?.toLowerCase() ?? ''),
        );
        const targetId = matchedBaseline?.id ?? dep.id;

        if (!nodeMap.has(targetId)) {
          nodeMap.set(targetId, {
            id: targetId,
            label: dep.label,
            kind: 'inferred',
            state: 'unresolved',
            inferred: true,
          });
          unresolvedIds.add(targetId);
        }

        const edgeKey = `${req.id}::depends_on::${targetId}`;
        if (!edgeMap.has(edgeKey)) {
          edgeMap.set(edgeKey, {
            id: `edge-${edgeMap.size + 1}`,
            fromId: req.id,
            toId: targetId,
            relationship: 'depends_on',
            status: matchedBaseline ? 'new' : 'unresolved',
            inferred: true,
            note: `${dep.note} (Inferred — verify before confirming)`,
          });
        }
        affectedIds.add(req.id);
      }
    }
  }

  return {
    id: `dep-${randomUUID()}`,
    projectId,
    baselineId: baseline?.id,
    nodes: [...nodeMap.values()],
    edges: [...edgeMap.values()],
    affectedRequirementIds: [...affectedIds],
    brokenDependencyIds: [...brokenIds],
    unresolvedDependencyIds: [...unresolvedIds],
    createdAt: new Date().toISOString(),
  };
}

export function getUpstreamDependencies(
  snapshot: DependencyImpactSnapshot,
  nodeId: string,
): Array<{ edge: DependencyGraphEdge; node?: DependencyGraphNode }> {
  const byId = new Map(snapshot.nodes.map((n) => [n.id, n]));
  return snapshot.edges
    .filter((edge) => edge.fromId === nodeId)
    .map((edge) => ({ edge, node: byId.get(edge.toId) }));
}

export function getDownstreamImpacts(
  snapshot: DependencyImpactSnapshot,
  nodeId: string,
): Array<{ edge: DependencyGraphEdge; node?: DependencyGraphNode }> {
  const byId = new Map(snapshot.nodes.map((n) => [n.id, n]));
  return snapshot.edges
    .filter((edge) => edge.toId === nodeId)
    .map((edge) => ({ edge, node: byId.get(edge.fromId) }));
}
