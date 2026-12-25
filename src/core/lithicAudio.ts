class LithicAudioSubstrate {
  private ctx: AudioContext | null = null;
  private enabled = false;

  public setEnabled(active: boolean): void {
    this.enabled = active;
    if (active && !this.ctx && typeof window !== 'undefined') {
      this.ctx = new AudioContext();
    }
    if (this.ctx?.state === 'suspended' && active) {
      void this.ctx.resume();
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  /** Precision mechanical watch-bezel click mapped across SDF architectural slice depth [0..1]. */
  public triggerSliceDetent(normalizedDepth: number): void {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220 + normalizedDepth * 330, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.022);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);

    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.028);

    if ('vibrate' in navigator) navigator.vibrate(6);
  }

  /** Dual-transient slate click on SHA-256 verification or CLI copy. */
  public triggerVerificationStamp(valid: boolean): void {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const freqs = valid ? [880, 1760] : [180, 120];

    freqs.forEach((hz, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const start = now + idx * 0.03;

      osc.type = valid ? 'sine' : 'sawtooth';
      osc.frequency.setValueAtTime(hz, start);
      gain.gain.setValueAtTime(0.07, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.045);

      osc.connect(gain).connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.05);
    });
  }
}

export const lithicAudio = new LithicAudioSubstrate();
