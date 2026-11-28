export class SoundEngine {
  private ctx: AudioContext | null = null;
  private rainGain: GainNode | null = null;
  private droneGain: GainNode | null = null;
  private muted = false;

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      // 柔和永夜都市细雨底噪
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.04 * white) / 1.04;
        lastOut = data[i];
      }

      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = noiseBuffer;
      rainSrc.loop = true;

      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 980;
      rainFilter.Q.value = 0.6;

      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0.065;

      rainSrc.connect(rainFilter);
      rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.ctx.destination);
      rainSrc.start();

      // 深邃远景大都会低频空间声场
      const drone = this.ctx.createOscillator();
      drone.type = 'triangle';
      drone.frequency.value = 55;

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 140;

      this.droneGain = this.ctx.createGain();
      this.droneGain.gain.value = 0.028;

      drone.connect(lp);
      lp.connect(this.droneGain);
      this.droneGain.connect(this.ctx.destination);
      drone.start();
    } catch (err) {
      console.warn('WebAudio initialization skipped:', err);
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.ctx && this.rainGain && this.droneGain) {
      const now = this.ctx.currentTime;
      this.rainGain.gain.setTargetAtTime(this.muted ? 0 : 0.065, now, 0.12);
      this.droneGain.gain.setTargetAtTime(this.muted ? 0 : 0.028, now, 0.12);
    }
    return this.muted;
  }
}
