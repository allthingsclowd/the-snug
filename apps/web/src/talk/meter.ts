/** Whether this phone's own microphone is picking anything up, so that whoever is talking can see that it does. */
export interface Meter {
  loud(): boolean;
  stop(): void;
}

/** Null where the browser won't say. It's only for show, so nothing else may depend on it. */
export function meterOf(microphone: MediaStreamTrack, loudEnough: number): Meter | null {
  try {
    const audio = new AudioContext();
    void audio.resume().catch(() => undefined);
    const latest = audio.createAnalyser();
    audio.createMediaStreamSource(new MediaStream([microphone])).connect(latest);
    const samples = new Float32Array(latest.fftSize);
    return {
      loud() {
        latest.getFloatTimeDomainData(samples);
        return Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length) > loudEnough;
      },
      stop: () => void audio.close().catch(() => undefined),
    };
  } catch {
    return null;
  }
}
