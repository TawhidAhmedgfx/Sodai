package com.tawhidahmed.sodai;

import android.content.Context;
import android.media.AudioAttributes;
import android.speech.tts.TextToSpeech;
import java.util.Locale;
import java.util.function.Consumer;

/** The phone's own Bangla voice. Used by the app on screen and by NewsService in the background. */
final class Speaker {
    private static TextToSpeech tts;
    private static int state = 0; // 0 new, 1 starting, 2 speaks Bangla, 3 cannot
    private static final java.util.ArrayList<Consumer<Boolean>> waiting = new java.util.ArrayList<>();

    /** Calls back with true once Bangla can be spoken */
    static synchronized void ready(Context c, Consumer<Boolean> then) {
        if (state == 2 || state == 3) { then.accept(state == 2); return; }
        waiting.add(then);
        if (state == 1) return;
        state = 1;
        tts = new TextToSpeech(c.getApplicationContext(), (s) -> done(s == TextToSpeech.SUCCESS));
    }
    private static synchronized void done(boolean ok) {
        if (ok) {
            ok = false;
            for (Locale l : new Locale[] { new Locale("bn", "BD"), new Locale("bn", "IN") }) {
                if (tts.setLanguage(l) >= TextToSpeech.LANG_AVAILABLE) { ok = true; break; }
            }
            tts.setSpeechRate(0.95f);
            tts.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
        }
        state = ok ? 2 : 3;
        for (Consumer<Boolean> w : waiting) w.accept(ok);
        waiting.clear();
    }
    static void say(Context c, String text, Consumer<Boolean> then) {
        ready(c, (ok) -> { if (ok) tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "sodai"); then.accept(ok); });
    }
    static void hush() { if (tts != null) tts.stop(); }
    /** The person may have added a voice: look again next time */
    static synchronized void forget() { if (state == 3) { tts.shutdown(); tts = null; state = 0; } }
    private Speaker() { }
}
