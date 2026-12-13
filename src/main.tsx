import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { toast } from 'sonner';
import './index.css';
import App from './App';

const updateSW = registerSW({
  onNeedRefresh() {
    toast('New version of NEXUS OS available', {
      action: {
        label: 'Update',
        onClick: () => void updateSW(true),
      },
    });
  },
  onOfflineReady() {
    // Offline shell ready
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
