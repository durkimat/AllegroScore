import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { AppModel } from './model';
import * as audio from '@allegroscore/audio';
import * as core from '@allegroscore/core';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
const model = new AppModel();
// Handy for debugging and for browser tests.
(window as unknown as { __model: AppModel; __audio: typeof audio; __core: typeof core }).__model = model;
(window as unknown as { __audio: typeof audio }).__audio = audio;
(window as unknown as { __core: typeof core }).__core = core;
createRoot(root).render(
  <StrictMode>
    <App model={model} />
  </StrictMode>,
);
