import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

const CHUNK_RELOAD_KEY = 'hisabkhata_chunk_reload_once';

window.addEventListener('vite:preloadError', (event) => {
  if (!sessionStorage.getItem(CHUNK_RELOAD_KEY)) {
    sessionStorage.setItem(CHUNK_RELOAD_KEY, '1');
    event.preventDefault();
    window.location.reload();
  }
});

createRoot(document.getElementById('root')!).render(<App />);

// Clear one-shot reload flag once the app mounts cleanly
sessionStorage.removeItem(CHUNK_RELOAD_KEY);

if ('serviceWorker' in navigator) {
  try {
    registerSW({
      immediate: true,
      onRegisterError(error) {
        console.error('Service worker registration failed:', error);
      },
    });
  } catch (error) {
    console.error('Service worker setup error:', error);
  }
}

