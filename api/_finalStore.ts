import type {
  DocumentVersionSnapshot,
  ExternalIssueLink,
  GlobalSearchResult,
  IntegrationConnection,
  IntegrationProvider,
  Project,
  ProjectDocument,
  SlackNotificationPrefs,
  SpecificationDocType,
  SpecificationDocument,
  WorkspaceNotification,
} from '../src/lib/types';

export function mapSpecificationRow(row: Record<string, unknown>): SpecificationDocument {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    baselineId: typeof row.baseline_id === 'string' ? row.baseline_id : undefined,
    sourceVersionNumber:
      typeof row.source_version_number === 'number' ? row.source_version_number : undefined,
    docType: row.doc_type as SpecificationDocType,
    title: String(row.title),
    versionNumber: Number(row.version_number ?? 1),
    status: row.status as SpecificationDocument['status'],
    sections: (row.sections as SpecificationDocument['sections']) ?? [],
    userStories: (row.user_stories as SpecificationDocument['userStories']) ?? [],
    missingInfoWarnings: (row.missing_info_warnings as string[]) ?? [],
    clarificationQuestions:
      (row.clarification_questions as SpecificationDocument['clarificationQuestions']) ?? [],
    revisions: (row.revisions as SpecificationDocument['revisions']) ?? [],
    createdBy: String(row.created_by),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapDocumentRow(
  row: Record<string, unknown>,
  versions: readonly Record<string, unknown>[],
): ProjectDocument {
  const mappedVersions: DocumentVersionSnapshot[] = versions
    .map((v) => ({
      versionNumber: Number(v.version_number),
      fileName: String(v.file_name),
      fileHash: String(v.file_hash),
      extractedText: String(v.extracted_text),
      segments: (v.segments as DocumentVersionSnapshot['segments']) ?? [],
      pageCount: typeof v.page_count === 'number' ? v.page_count : undefined,
      headingCount: typeof v.heading_count === 'number' ? v.heading_count : undefined,
      emailMeta: (v.email_meta as DocumentVersionSnapshot['emailMeta'] | null) ?? undefined,
      extractionMetadata:
        (v.extraction_metadata as DocumentVersionSnapshot['extractionMetadata'] | null) ??
        undefined,
      uploadedBy: String(v.uploaded_by),
      uploadedAt: String(v.uploaded_at),
    }))
    .sort((a, b) => a.versionNumber - b.versionNumber);

  return {
    id: String(row.id),
    projectId: String(row.project_id),
    storageMode: 'persistent',
    fileName: String(row.file_name),
    sanitizedFileName: String(row.sanitized_file_name),
    format: row.format as ProjectDocument['format'],
    mimeType: String(row.mime_type),
    sizeBytes: Number(row.size_bytes),
    currentVersion: Number(row.current_version),
    versions: mappedVersions,
    analysisSummary:
      (row.analysis_summary as ProjectDocument['analysisSummary'] | null) ?? undefined,
    requirementIds: (row.requirement_ids as string[]) ?? [],
    contradictionsCount: Number(row.contradictions_count ?? 0),
    signedAccessNote: 'Private access via server-authenticated project membership only',
    createdBy: String(row.created_by),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapIntegrationRow(row: Record<string, unknown>): IntegrationConnection {
  // Explicitly NEVER maps token_ciphertext onto client-returned objects
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    provider: row.provider as IntegrationProvider,
    status: row.status as IntegrationConnection['status'],
    accountIdentity: String(row.account_identity),
    permissionScope: (row.permission_scope as string[]) ?? [],
    externalResourceId: String(row.external_resource_id),
    externalResourceLabel:
      typeof row.external_resource_label === 'string' ? row.external_resource_label : undefined,
    syncStatus: row.sync_status as IntegrationConnection['syncStatus'],
    lastSyncAt: typeof row.last_sync_at === 'string' ? row.last_sync_at : undefined,
    errorMessage: typeof row.error_message === 'string' ? row.error_message : undefined,
    notificationPrefs: (row.notification_prefs as SlackNotificationPrefs | null) ?? undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapExternalIssueLinkRow(row: Record<string, unknown>): ExternalIssueLink {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    integrationId: String(row.integration_id),
    provider: row.provider as ExternalIssueLink['provider'],
    sourceStoryId: typeof row.source_story_id === 'string' ? row.source_story_id : undefined,
    requirementIds: (row.requirement_ids as string[]) ?? [],
    externalIssueKey: String(row.external_issue_key),
    externalIssueUrl: String(row.external_issue_url),
    title: String(row.title),
    status: String(row.status),
    priority:
      typeof row.priority === 'string'
        ? (row.priority as ExternalIssueLink['priority'])
        : undefined,
    syncedAt: String(row.synced_at),
  };
}

export function mapNotificationRow(row: Record<string, unknown>): WorkspaceNotification {
  return {
    id: String(row.id),
    projectId: typeof row.project_id === 'string' ? row.project_id : undefined,
    category: row.category as WorkspaceNotification['category'],
    title: String(row.title),
    message: String(row.message),
    read: Boolean(row.read),
    dedupKey: String(row.dedup_key),
    createdAt: String(row.created_at),
  };
}

export function executePermissionScopedSearch(params: {
  query: string;
  projects: readonly Project[];
  specsByProject: ReadonlyMap<string, readonly SpecificationDocument[]>;
  docsByProject: ReadonlyMap<string, readonly ProjectDocument[]>;
  reqsByProject: ReadonlyMap<
    string,
    Array<{ id: string; label: string; sourceQuote: string | null }>
  >;
  proposalsByProject: ReadonlyMap<
    string,
    Array<{ id: string; explanation: string; evidenceQuote: string | null }>
  >;
}): GlobalSearchResult[] {
  const needle = params.query.trim().toLowerCase();
  if (!needle) return [];
  const results: GlobalSearchResult[] = [];

  for (const project of params.projects) {
    if (
      project.name.toLowerCase().includes(needle) ||
      project.description.toLowerCase().includes(needle)
    ) {
      results.push({
        kind: 'project',
        projectId: project.id,
        projectName: project.name,
        id: project.id,
        title: project.name,
        snippet: project.description || `${project.projectType} project`,
        matchedField: 'project.name',
      });
    }

    for (const req of params.reqsByProject.get(project.id) ?? []) {
      if (
        req.id.toLowerCase().includes(needle) ||
        req.label.toLowerCase().includes(needle) ||
        (req.sourceQuote ?? '').toLowerCase().includes(needle)
      ) {
        results.push({
          kind: 'requirement',
          projectId: project.id,
          projectName: project.name,
          id: req.id,
          title: `${req.id}: ${req.label}`,
          snippet: req.sourceQuote ?? req.label,
          matchedField: 'requirement',
        });
      }
    }

    for (const prop of params.proposalsByProject.get(project.id) ?? []) {
      if (
        prop.explanation.toLowerCase().includes(needle) ||
        (prop.evidenceQuote ?? '').toLowerCase().includes(needle)
      ) {
        results.push({
          kind: 'scope_proposal',
          projectId: project.id,
          projectName: project.name,
          id: prop.id,
          title: prop.evidenceQuote ?? 'Scope Proposal',
          snippet: prop.explanation,
          matchedField: 'scope_proposal',
        });
      }
    }

    for (const spec of params.specsByProject.get(project.id) ?? []) {
      if (
        spec.title.toLowerCase().includes(needle) ||
        spec.sections.some(
          (s) => s.title.toLowerCase().includes(needle) || s.body.toLowerCase().includes(needle),
        )
      ) {
        results.push({
          kind: 'specification',
          projectId: project.id,
          projectName: project.name,
          id: spec.id,
          title: spec.title,
          snippet: `${spec.docType.toUpperCase()} v${spec.versionNumber}`,
          matchedField: 'specification',
        });
      }
    }

    for (const doc of params.docsByProject.get(project.id) ?? []) {
      const latestText = doc.versions[doc.versions.length - 1]?.extractedText ?? '';
      if (
        doc.sanitizedFileName.toLowerCase().includes(needle) ||
        latestText.toLowerCase().includes(needle)
      ) {
        results.push({
          kind: 'document',
          projectId: project.id,
          projectName: project.name,
          id: doc.id,
          title: doc.sanitizedFileName,
          snippet: `${doc.format.toUpperCase()} v${doc.currentVersion}`,
          matchedField: 'document',
        });
      }
    }
  }

  return results.slice(0, 40);
}
