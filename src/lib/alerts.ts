import { STRINGS, type Language } from './i18n';
import type { AlertSettings } from './settings';

export type AlertKind = 'pothole' | 'vehicle' | 'haze';

/**
 * Driving alert engine with WebAudio tones, speechSynthesis phrases,
 * Android vibration, per-alert cooldown, and hysteresis.
 * AudioContext must be unlocked inside a user tap (required on iOS Safari).
 */
export class AlertEngine {
  private audioCtx: AudioContext | null = null;
  private lastFired: Record<AlertKind, number> = {
    pothole: 0,
    vehicle: 0,
    haze: 0,
  };
  private streak: Record<AlertKind, number> = {
    pothole: 0,
    vehicle: 0,
    haze: 0,
  };

  public unlockAudio(): void {
    try {
      if (typeof window === 'undefined') return;
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      if (!this.audioCtx) {
        this.audioCtx = new AudioCtor();
      }
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
    } catch {
      // Ignore audio initialization errors in restricted browsers
    }
  }

  public trigger(
    kind: AlertKind,
    settings: AlertSettings,
    language: Language,
    options?: { force?: boolean; minStreak?: number },
  ): boolean {
    if (settings.muted) return false;
    if (kind === 'haze' && !settings.hazeWarningEnabled && !options?.force) return false;

    const now = performance.now();
    const minStreak = options?.force ? 1 : (options?.minStreak ?? 1);
    this.streak[kind] += 1;

    if (!options?.force && this.streak[kind] < minStreak) {
      return false;
    }

    const cooldown =
      kind === 'haze' ? Math.max(settings.cooldownMs * 4, 8000) : Math.max(settings.cooldownMs, 500);

    if (!options?.force && now - this.lastFired[kind] < cooldown) {
      return false;
    }

    this.lastFired[kind] = now;
    this.streak[kind] = 0;

    if (settings.beepEnabled && settings.volume > 0.01) {
      this.playTone(kind, settings.volume);
    }

    if (settings.vibrateEnabled && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        if (kind === 'vehicle') {
          navigator.vibrate([120, 60, 120]);
        } else if (kind === 'pothole') {
          navigator.vibrate([90]);
        } else {
          navigator.vibrate([60, 80, 60]);
        }
      } catch {
        // Unsupported on iOS Safari
      }
    }

    if (settings.speechEnabled && settings.volume > 0.05) {
      this.speak(kind, language, settings.volume);
    }

    return true;
  }

  public resetStreak(kind: AlertKind): void {
    this.streak[kind] = 0;
  }

  private playTone(kind: AlertKind, volume: number): void {
    if (!this.audioCtx) return;
    try {
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
      const ctx = this.audioCtx;
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.connect(ctx.destination);

      const peak = Math.min(0.45, Math.max(0.02, volume * 0.35));

      if (kind === 'pothole') {
        // Distinct double amber chime (moderate urgency)
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.setValueAtTime(660, now + 0.09);
        osc.connect(gain);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(peak, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.start(now);
        osc.stop(now + 0.25);
      } else if (kind === 'vehicle') {
        // Urgent high-contrast triple beep for forward-collision advisory
        for (let i = 0; i < 3; i++) {
          const t0 = now + i * 0.11;
          const osc = ctx.createOscillator();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(920, t0);
          const g = ctx.createGain();
          osc.connect(g);
          g.connect(ctx.destination);
          g.gain.setValueAtTime(0.001, t0);
          g.gain.exponentialRampToValueAtTime(peak * 0.9, t0 + 0.015);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.085);
          osc.start(t0);
          osc.stop(t0 + 0.095);
        }
      } else {
        // Soft low advisory pulse for heavy haze
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(340, now);
        osc.frequency.exponentialRampToValueAtTime(280, now + 0.3);
        osc.connect(gain);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(peak * 0.65, now + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
        osc.start(now);
        osc.stop(now + 0.38);
      }
    } catch {
      // Ignore audio scheduling errors
    }
  }

  private speak(kind: AlertKind, language: Language, volume: number): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const t = STRINGS[language];
      const text =
        kind === 'pothole'
          ? t.alertPothole
          : kind === 'vehicle'
            ? t.alertVehicleClose
            : t.alertHeavyHaze;

      const synth = window.speechSynthesis;
      if (synth.speaking && kind === 'haze') return;
      if (kind === 'vehicle' && synth.speaking) {
        synth.cancel();
      }

      const utter = new SpeechSynthesisUtterance(text);
      utter.volume = Math.min(1, Math.max(0.1, volume));
      utter.rate = 1.08;
      utter.lang = language === 'ur' ? 'ur-PK' : language === 'ro' ? 'hi-IN' : 'en-US';
      synth.speak(utter);
    } catch {
      // Ignore speech synthesis errors on unsupported browsers
    }
  }

  public dispose(): void {
    try {
      if (this.audioCtx) {
        void this.audioCtx.close();
        this.audioCtx = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // Ignore cleanup errors
    }
  }
}

export const alertEngine = new AlertEngine();
