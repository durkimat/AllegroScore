import { useEffect, useState } from 'react';
import type { AppModel } from './model';

/**
 * Says which sounds a listening screen will use, because a rating means little if the listener cannot tell the sampled instruments from the basic synthesiser that
 * stands in while they download, or when they are switched off.
 */
export function SoundStatus({ model }: { model: AppModel }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const redraw = () => setTick((n) => n + 1);
    const offBank = model.soundfont.subscribe(redraw);
    const offSamples = model.samples.subscribe(redraw);
    return () => { offBank(); offSamples(); };
  }, [model]);
  let text: string;
  let warn = true;
  if (!model.useSamples) text = 'Sounds: the basic synthesiser. For better instruments, tick "Use sampled instruments" in Settings, under Sound.';
  else if (!model.soundfontAvailable) text = 'Sounds: this copy of the app has no sound bank, so the choir uses the basic synthesiser.';
  else if (model.soundfont.status === 'ready') { text = 'Sounds: sampled instruments (the choir is a simple sustained "aah", without words).'; warn = false; }
  else if (model.soundfont.status === 'failed') text = `Sounds: the sound bank could not be loaded (${model.soundfont.error ?? 'no reason given'}), so the choir uses the basic synthesiser.`;
  else if (model.soundfont.status === 'loading') text = `Sounds: still downloading the sound bank (${Math.round(model.soundfont.progress * 100)}%). Wait for it before rating, then play again.`;
  else text = 'Sounds: sampled instruments will download the first time you press Play (about 40 MB). Wait for this line to say they are ready, then play again before rating.';
  return <p className={warn ? 'bm-sounds warn' : 'bm-sounds muted'} data-testid="bm-sounds">{text}</p>;
}
