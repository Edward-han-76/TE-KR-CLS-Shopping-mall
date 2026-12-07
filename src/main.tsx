import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { MemberProvider } from './context/MemberContext.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <MemberProvider>
      <App />
    </MemberProvider>
  </ErrorBoundary>
);
