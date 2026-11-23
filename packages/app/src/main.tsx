import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { AppModel } from './model';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
const model = new AppModel();
// Handy for debugging and for browser tests.
(window as unknown as { __model: AppModel }).__model = model;
createRoot(root).render(
  <StrictMode>
    <App model={model} />
  </StrictMode>,
);
