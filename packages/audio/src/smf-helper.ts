/** Test helper: a one-track MIDI file at 480 ticks a quarter. Notes are [start, length, status, pitch]; extra events are [tick, ...bytes]. */
export function smfOf(notes: [number, number, number, number][], extra: number[][] = []): Uint8Array {
  const vl = (n: number): number[] => { const out = [n & 0x7f]; while ((n >>= 7) > 0) out.unshift((n & 0x7f) | 0x80); return out; };
  const ev: { t: number; order: number; b: number[] }[] = extra.map(([t, ...b]) => ({ t: t!, order: 0, b }));
  for (const [t, len, status, n] of notes) ev.push({ t, order: 2, b: [status, n, 80] }, { t: t + len, order: 1, b: [status - 0x10, n, 0] });
  ev.sort((a, b) => a.t - b.t || a.order - b.order);
  let last = 0;
  const body = [...ev.flatMap((e) => { const d = e.t - last; last = e.t; return [...vl(d), ...e.b]; }), 0, 0xff, 0x2f, 0];
  return Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0, 0x4d, 0x54, 0x72, 0x6b, ...[24, 16, 8, 0].map((sh) => (body.length >>> sh) & 0xff), ...body]);
}
