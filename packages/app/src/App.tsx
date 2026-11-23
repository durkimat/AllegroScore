import { createRandomIds } from '@allegroscore/core';

const nextId = createRandomIds();

export function App() {
  return (
    <main style={{ fontFamily: 'system-ui', padding: '2rem' }}>
      <h1>AllegroScore</h1>
      <p>Web rewrite scaffold. Editor arrives in milestone M1.</p>
      <p>Sample stable id: <code>{nextId('note')}</code></p>
    </main>
  );
}
