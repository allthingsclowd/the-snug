/**
 * The connection to one other phone in a voice chat. Of any two phones, the one that joined later makes it, so they never
 * both start at once. If it breaks, or never forms, the same phone makes a new one from nothing: that is simpler than
 * mending the old one, and takes about a second. `try` numbers the attempts, so leftovers of an earlier one are ignored.
 */
export type Signal = { try: number } & ({ description: RTCSessionDescriptionInit } | { candidate: RTCIceCandidateInit });

export type Link = 'connecting' | 'connected' | 'stuck';

export interface Peer {
  /** Something the other phone said. */
  receive(signal: Signal): void;
  /** Called several times a second. Tries again when it's time to. */
  tick(now: number): void;
  link(now: number): Link;
  /** A voice is arriving. */
  loud(): boolean;
  /** This phone's microphone, once there is one. */
  speakWith(microphone: MediaStreamTrack): void;
  /** Plays what arrives. */
  play(): Promise<void>;
  /** The phone won't play it until somebody taps. */
  blocked(): boolean;
  close(): void;
}

/** How long a connection gets before the next try. It doubles each time, up to the longest. */
const PATIENCE = 8_000;
const LONGEST = 30_000;
/** One that goes quiet often comes back by itself within this. */
const BLIP = 4_000;
/** Without a connection for this long, say so. It keeps trying. */
const STUCK = 20_000;
/** Quieter than this (1 is the loudest there is) is a room, not a voice. */
const LOUD = 0.01;

export function connectTo(opts: {
  /** This phone joined later, so it makes the connection. */
  starts: boolean;
  microphone: MediaStreamTrack | null;
  iceServers: () => RTCIceServer[];
  send: (signal: Signal) => void;
}): Peer {
  let { microphone } = opts;
  let pc: RTCPeerConnection | null = null;
  let attempt = 0;
  let failures = 0;
  let nextTry = 0;
  /** Since when there has been no connection. For ever from now, while there is one. */
  let apartSince = Date.now();
  let blocked = false;
  let nextPlay = 0;
  let closed = false;
  /** Each thing they say is dealt with before the next. */
  let work = Promise.resolve();
  // One player for every attempt: a phone that has let it play once lets it play again.
  const player = document.createElement('audio');
  player.autoplay = true;
  player.setAttribute('playsinline', '');

  const apart = () => { apartSince = Math.min(apartSince, Date.now()); };

  function fresh(number: number): RTCPeerConnection {
    pc?.close();
    apart();
    attempt = number;
    const made = new RTCPeerConnection({ iceServers: opts.iceServers() });
    pc = made;
    made.onicecandidate = ({ candidate }) => {
      if (candidate && pc === made) opts.send({ try: number, candidate: candidate.toJSON() });
    };
    made.ontrack = ({ track }) => {
      player.srcObject = new MediaStream([track]);
      void play();
    };
    made.onconnectionstatechange = () => {
      if (pc !== made) return;
      if (made.connectionState === 'connected') {
        failures = 0;
        apartSince = Infinity;
        nextTry = Infinity;
      } else {
        if (apartSince === Infinity) nextTry = Date.now() + BLIP;
        apart();
      }
    };
    return made;
  }

  async function start(): Promise<void> {
    nextTry = Date.now() + Math.min(LONGEST, PATIENCE * 2 ** failures++);
    const made = fresh(attempt + 1);
    // Room for a voice each way, even from a phone with no microphone yet.
    made.addTransceiver(microphone ?? 'audio', { direction: 'sendrecv' });
    await made.setLocalDescription();
    if (pc === made) opts.send({ try: attempt, description: made.localDescription!.toJSON() });
  }

  async function answer(signal: { try: number; description: RTCSessionDescriptionInit }): Promise<void> {
    const made = fresh(signal.try);
    await made.setRemoteDescription(signal.description);
    const [voice] = made.getTransceivers();
    if (voice) {
      voice.direction = 'sendrecv';
      await voice.sender.replaceTrack(microphone);
    }
    await made.setLocalDescription();
    if (pc === made) opts.send({ try: attempt, description: made.localDescription!.toJSON() });
  }

  async function take(signal: Signal): Promise<void> {
    if (closed) return;
    if ('description' in signal && signal.description.type === 'offer') {
      if (!opts.starts && signal.try > attempt) await answer(signal);
    } else if (pc && signal.try === attempt) {
      if ('description' in signal) await pc.setRemoteDescription(signal.description);
      else await pc.addIceCandidate(signal.candidate);
    }
  }

  async function play(): Promise<void> {
    try {
      await player.play();
      blocked = false;
    } catch (error) {
      blocked = (error as Error).name === 'NotAllowedError';
    }
  }

  return {
    receive(signal) {
      // One that comes to nothing is followed by another try.
      work = work.then(() => take(signal)).catch(() => undefined);
    },
    tick(now) {
      if (closed) return;
      if (opts.starts && now >= nextTry) void start().catch(() => undefined);
      // A phone call or an alarm stops the sound, and doesn't always start it again.
      if (apartSince === Infinity && player.paused && now >= nextPlay) {
        nextPlay = now + 1_000;
        void play();
      }
    },
    link: (now) => (apartSince === Infinity ? 'connected' : now - apartSince > STUCK ? 'stuck' : 'connecting'),
    loud: () => (pc?.getReceivers()[0]?.getSynchronizationSources()[0]?.audioLevel ?? 0) > LOUD,
    speakWith(track) {
      microphone = track;
      void pc?.getSenders()[0]?.replaceTrack(track).catch(() => undefined);
    },
    play,
    blocked: () => blocked,
    close() {
      closed = true;
      pc?.close();
      pc = null;
      player.srcObject = null;
    },
  };
}
