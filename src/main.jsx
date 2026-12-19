import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import Mainsite from './mainsite.jsx';

const isAppRoute =
  window.location.hostname.startsWith('app.') ||
  window.location.pathname.startsWith('/app');

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {isAppRoute ? <App /> : <Mainsite />}
  </StrictMode>
);
