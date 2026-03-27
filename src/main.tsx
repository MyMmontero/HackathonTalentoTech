import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

console.log("Main: Starting app mount...");
const rootElement = document.getElementById('root');
if (!rootElement) {
  console.error("Main: Root element not found!");
} else {
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  console.log("Main: App rendered.");
}
