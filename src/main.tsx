import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { removeLegacyMigrationBranding } from './utils/removeLegacyMigrationBranding';

removeLegacyMigrationBranding();
createRoot(document.getElementById('root')!).render(<App />);
