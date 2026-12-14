import { LABELLED_TEST_SET } from '../../tests/testset/requests';
import type { EvaluationCase } from '../types';

/**
 * Wraps the existing 30-request Phase 2/7 regression test set without mutating it.
 */
export const REGRESSION_DATASET: readonly EvaluationCase[] = LABELLED_TEST_SET.map((item) => ({
  id: item.id,
  split: 'regression',
  title: item.title,
  projectType: item.projectType,
  text: item.text,
  expectedConfirmed: item.expectedConfirmedQuotes,
  expectedVagueTerms: item.plantedVagueTerms,
  expectedMissing: item.expectedMissingIds,
  expectedContradictions:
    item.id === 'ts-29'
      ? [
          { category: 'numeric_conflict', firstQuote: '5-page', secondQuote: '8 pages' },
          { category: 'numeric_conflict', firstQuote: '$4,000', secondQuote: '$7,000' },
        ]
      : [],
}));
