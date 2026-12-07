import type { ExtractedEntity, ProjectType, QuestionPriority } from '../../src/lib/types';

export interface ChecklistItem {
  id: string;
  projectType: ProjectType;
  category: string;
  label: string;
  explanation: string;
  suggestedQuestion: string;
  priority: QuestionPriority;
  /** Contextual regex patterns that indicate the client already answered this decision. */
  answeredPatterns: readonly RegExp[];
  /** Optional entity-based matcher (e.g. extracted page count or explicit deadline). */
  answeredByEntity?: (entities: readonly ExtractedEntity[]) => boolean;
  /** Optional applicability guard so irrelevant Missing items are not surfaced. */
  applicableWhen?: (text: string) => boolean;
}
