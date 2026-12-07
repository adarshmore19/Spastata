import { HomePage } from '@/pages/HomePage';
import type { AnalysisService } from '@/services/analysisService';

interface AppProps {
  analysisService?: AnalysisService;
}

export function App({ analysisService }: AppProps) {
  return <HomePage analysisService={analysisService} />;
}

export default App;
