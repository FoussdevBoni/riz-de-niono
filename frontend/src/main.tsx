import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import '@fontsource-variable/inter';
import '@fontsource-variable/manrope';
import './index.css';
import { AppRoutes } from './navigation/AppRoutes';

const client = new QueryClient();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}><AppRoutes /></QueryClientProvider>
  </StrictMode>,
);
