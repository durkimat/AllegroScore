import type { ProfProvider, ProfReply, ProfRequest } from './provider';

/** A provider driven by a function: used for demos and tests, and as the model of what a real provider must return. */
export class ScriptedProvider implements ProfProvider {
  readonly requests: ProfRequest[] = [];
  constructor(private readonly script: (request: ProfRequest) => ProfReply | Promise<ProfReply>) {}
  async ask(request: ProfRequest): Promise<ProfReply> {
    this.requests.push(request);
    return this.script(request);
  }
}

/**
 * Demo Prof for the Gloria choir fixture: answers "Rework" for Soprano 1, bars 5-6 with three smoother lines, and says so politely
 * for anything else. Notation is written exactly as a model would write it.
 */
export function gloriaDemoProvider(): ScriptedProvider {
  return new ScriptedProvider((req) => {
    const asksForS1Bars5to6 = /^m5$/m.test(req.notation) && /^m6$/m.test(req.notation) && /^S1:/m.test(req.notation) && !/^S2:/m.test(req.notation);
    if (!asksForS1Bars5to6) {
      return { message: 'This is the built-in demo, so I only have a demo answer for Soprano 1, bars 5-6. To ask about anything else, connect a real model: click "Demo ▾" at the top of this panel.', options: [] };
    }
    const wrap = (bar5: string, bar6: string) => `#allegro 0.2\nm5\nS1: ${bar5}\nm6\nS1: ${bar6}\n`;
    return {
      message: 'Soprano 1 leaps G5 to C#5 (a tritone) into the A chord in bar 6. That is awkward to pitch and breaks the line. Here are three ways to smooth it.',
      options: [
        {
          title: 'Passing notes',
          explanation: 'Fills the leaps with stepwise passing notes (E and F#) on weak beats so the line flows into bar 6. Passing notes are non-chord notes connecting two chord tones by step.',
          techniques: [{ id: 'melody.passing-tones', applied: 'bar 5 beat 4, bar 6 beat 2' }],
          notation: wrap('B4q{-o} D5q F#5q{Glo-} E5e D5e', 'G5q{-ri-} F#5e E5e C#5q{-a} E5q'),
        },
        {
          title: 'Suspension (4-3)',
          explanation: 'Holds D over the A chord, then resolves it down to C#: the classic cadential 4-3 suspension. It also replaces the awkward leap with a step.',
          techniques: [{ id: 'suspension.4-3', applied: 'bar 6 beat 3-4' }],
          notation: wrap('B4h{-o} F#5h{Glo-}', 'G5h{-ri-} D5q{-a_} C#5q'),
        },
        {
          title: 'Smoother contour',
          explanation: 'Same rhythm, but D-F# then E-C#: no leap larger than a third, and every note is a chord tone.',
          techniques: [{ id: 'melody.stepwise-contour', applied: 'bars 5-6' }],
          notation: wrap('D5h{-o} F#5h{Glo-}', 'E5h{-ri-} C#5h{-a}'),
        },
      ],
    };
  });
}
