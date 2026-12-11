import React from 'react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import ConnectionGate from './ConnectionGate';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConnectionGate>
      <App />
    </ConnectionGate>
  </StrictMode>
);
