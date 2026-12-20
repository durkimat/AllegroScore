import type { Ambition } from './provider';

const AMBITION_TEXT: Record<Ambition, string> = {
  conservative: 'Be conservative: small, careful refinements that keep my material.',
  balanced: 'Be balanced: a modest refinement plus at least one clearly different idea.',
  adventurous: 'Be adventurous: bold options that rework rhythm, texture, harmony or structure.',
};

/**
 * The message the composer pastes into their own Claude (Desktop or Code) to hand it a request. It tells Claude which AllegroScore tools to use and, when the app
 * is not linked yet, the code the app is waiting for. The request is the composer's own words and goes in quotation marks as theirs.
 */
export function claudePrompt(o: { task: string; code?: string; ambition?: Ambition; selection?: string; /** A source score is open (its title and chosen bars): the request is to write the score from it. */ source?: string; /** The app is looking for Claude by itself: no code, but say what to do if a tool asks for confirmation. */ pairing?: boolean }): string {
  const steps = [
    ...(o.code ? [`Call link_to_app with code ${o.code} (my AllegroScore app is waiting for it and connects by itself).`] : []),
    `Call get_live_selection${o.selection ? ` (I have selected ${o.selection})` : ''}, then pull_live_score, so you work on exactly what is on my screen.${o.pairing ? ' If a tool says the app is asking to connect, ask me to confirm that address, then call link_to_app with confirm true.' : ''}`,
    ...(o.source ? [`I also have a source score open (${o.source}). Call get_live_source to read it: it is read-only reference music to write my score from.`] : []),
    `My request: "${o.task.trim()}"`,
    'Look up techniques in the AllegroScore library, test your notation with apply_notation, and fix anything it reports.',
    `Send two or three genuinely different options with propose_to_app so I can hear and accept them in the app. Keep my melody unless I ask otherwise. ${AMBITION_TEXT[o.ambition ?? 'balanced']}`,
  ];
  return ['Use the AllegroScore tools to help with the score open in my AllegroScore app.', ...steps.map((t, i) => `${i + 1}. ${t}`)].join('\n');
}
