import { Bg, isApp } from './native';

/** News titles are written for the eye. For the ear: no order numbers, "২০ টাকা" and not "৳২০". */
export const spoken = (s: string) => s.replace(/#\S+/g, '').replace(/\([^)]*\)/g, '').replace(/৳\s*([\d০-৯,]+)/g, '$1 টাকা').replace(/TrxID \S+/g, '').replace(/\s+/g, ' ').trim();

const webVoice = () => window.speechSynthesis?.getVoices().find((v) => /^bn/i.test(v.lang));
/** Can this phone speak Bangla? */
export async function hasVoice(): Promise<boolean> {
  if (isApp) return (await Bg.canSpeak().catch(() => ({ ok: false }))).ok;
  if (!window.speechSynthesis) return false;
  if (!speechSynthesis.getVoices().length) await new Promise((r) => { speechSynthesis.addEventListener('voiceschanged', r, { once: true }); setTimeout(r, 800); });
  return !!webVoice();
}
/** Says it in Bangla. false = this phone has no Bangla voice, then the caller plays the usual sound. */
export async function say(text: string): Promise<boolean> {
  const t = spoken(text); if (!t) return false;
  try {
    if (isApp) return (await Bg.speak({ text: t })).ok;
    if (!(await hasVoice())) return false;
    const u = new SpeechSynthesisUtterance(t); u.voice = webVoice()!; u.lang = u.voice.lang; u.rate = 0.95;
    speechSynthesis.cancel(); speechSynthesis.speak(u); return true;
  } catch { return false; }
}
export const hush = () => { if (isApp) Bg.hush().catch(() => {}); else window.speechSynthesis?.cancel(); };
