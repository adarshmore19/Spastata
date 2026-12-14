import { lazy, Suspense } from 'react';
import { ErrorBoundary } from '@/components/layout/ErrorBoundary';
import { HomePage } from '@/pages/HomePage';
import type { UserProfile } from '@/lib/types';
import type { AnalysisService } from '@/services/analysisService';
import type { WorkspaceClient } from '@/services/workspaceClient';

const ClientPortalPage = lazy(() =>
  import('@/components/portal/ClientPortalPage').then((m) => ({ default: m.ClientPortalPage })),
);
const ClientAnswerPage = lazy(() =>
  import('@/components/answer/ClientAnswerPage').then((m) => ({ default: m.ClientAnswerPage })),
);

interface AppProps {
  analysisService?: AnalysisService;
  workspaceClient?: WorkspaceClient;
  initialAuthSession?: { accessToken: string; profile: UserProfile } | null;
}

function isAnswerSheetRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return /^\/answer\/?$/i.test(window.location.pathname);
}

function resolvePortalToken(): string | null {
  if (typeof window === 'undefined') return null;
  const searchToken = new URLSearchParams(window.location.search).get('portal');
  if (searchToken && searchToken.trim()) return searchToken.trim();

  const match = /^\/portal\/([^/]+)\/?$/i.exec(window.location.pathname);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

export function App({ analysisService, workspaceClient, initialAuthSession }: AppProps) {
  if (isAnswerSheetRoute()) {
    return (
      <ErrorBoundary>
        <Suspense
          fallback={<div className="p-8 text-center text-sm">Loading client answer sheet...</div>}
        >
          <ClientAnswerPage />
        </Suspense>
      </ErrorBoundary>
    );
  }

  const portalToken = resolvePortalToken();
  if (portalToken) {
    return (
      <ErrorBoundary>
        <Suspense
          fallback={<div className="p-8 text-center text-sm">Loading client portal...</div>}
        >
          <ClientPortalPage token={portalToken} workspaceClient={workspaceClient} />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <HomePage
        analysisService={analysisService}
        workspaceClient={workspaceClient}
        initialAuthSession={initialAuthSession}
      />
    </ErrorBoundary>
  );
}

export default App;
