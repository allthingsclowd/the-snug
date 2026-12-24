import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { setTabToken } from './api.ts';
import './styles.css';

// A test tab opened from the test panel: keep its token for this tab only, and take it out of the address.
const as = /^#\/as\/([\w-]+)$/.exec(location.hash);
if (as) {
  setTabToken(as[1]!);
  history.replaceState(null, '', '#/');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
