import { triggerHaptic } from './haptics';
import { formatVoiceTime } from './voice-recorder';

export interface VoicePlayerOptions {
  readonly audioUrl: string;
  readonly durationMs?: number;
  readonly waveform?: readonly number[];
  readonly compact?: boolean;
  readonly variant?: 'chat-me' | 'chat-them' | 'polaroid';
}

interface ActivePlaybackEntry {
  audio: HTMLAudioElement;
  pauseUi: () => void;
}

let activePlayback: ActivePlaybackEntry | null = null;

export function stopActiveVoicePlayback(): void {
  if (!activePlayback) return;
  const current = activePlayback;
  activePlayback = null;
  current.audio.pause();
  current.pauseUi();
}

const PLAY_SVG =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5Z"/></svg>';
const PAUSE_SVG =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';

const SPEED_STEPS = [1, 1.5, 2] as const;

function normalizeBars(raw: readonly number[] | undefined, count: number): number[] {
  if (!raw || raw.length === 0) {
    return Array.from({ length: count }, (_, idx) => 0.25 + ((idx * 11 + 3) % 7) * 0.1);
  }
  const out: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const srcIdx = Math.min(raw.length - 1, Math.floor((i * raw.length) / count));
    const v = raw[srcIdx] ?? 0.25;
    out.push(Math.max(0.14, Math.min(1, v)));
  }
  return out;
}

export function createVoicePlayer(options: VoicePlayerOptions): HTMLElement {
  const variant = options.variant ?? (options.compact ? 'polaroid' : 'chat-them');
  const barCount = options.compact ? 14 : 24;
  const bars = normalizeBars(options.waveform, barCount);

  const root = document.createElement('div');
  root.className = `c-voice-player c-voice-player--${variant}${options.compact ? ' is-compact' : ''}`;
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'Trình phát lời nhắn giọng nói');

  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = 'c-voice-player__play';
  playBtn.setAttribute('aria-label', 'Phát âm thanh');
  playBtn.innerHTML = PLAY_SVG;

  const waveBtn = document.createElement('div');
  waveBtn.className = 'c-voice-player__wave';
  waveBtn.setAttribute('role', 'slider');
  waveBtn.setAttribute('aria-label', 'Tiến độ âm thanh');
  waveBtn.setAttribute('aria-valuemin', '0');
  waveBtn.setAttribute('aria-valuemax', '100');
  waveBtn.setAttribute('aria-valuenow', '0');
  waveBtn.tabIndex = 0;

  const barEls: HTMLSpanElement[] = bars.map((amp) => {
    const bar = document.createElement('span');
    bar.className = 'c-voice-player__bar';
    bar.style.setProperty('--bar-h', `${Math.round(18 + amp * 82)}%`);
    waveBtn.appendChild(bar);
    return bar;
  });

  const timeEl = document.createElement('span');
  timeEl.className = 'c-voice-player__time';
  const fallbackMs = options.durationMs ?? 0;
  timeEl.textContent = formatVoiceTime(fallbackMs);

  let audio: HTMLAudioElement | null = null;
  let playing = false;
  let speedIdx = 0;

  const setProgress = (ratio: number): void => {
    const clamped = Math.max(0, Math.min(1, ratio));
    const activeBars = Math.round(clamped * barEls.length);
    barEls.forEach((el, idx) => {
      el.classList.toggle('is-played', idx < activeBars);
    });
    waveBtn.setAttribute('aria-valuenow', String(Math.round(clamped * 100)));
  };

  const syncPauseUi = (): void => {
    playing = false;
    root.classList.remove('is-playing');
    playBtn.innerHTML = PLAY_SVG;
    playBtn.setAttribute('aria-label', 'Phát âm thanh');
  };

  const ensureAudio = (): HTMLAudioElement => {
    if (audio) return audio;
    const el = new Audio(options.audioUrl);
    el.preload = 'metadata';
    el.playbackRate = SPEED_STEPS[speedIdx]!;
    el.addEventListener('timeupdate', () => {
      const total = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : fallbackMs / 1000;
      if (total > 0) setProgress(el.currentTime / total);
      timeEl.textContent = formatVoiceTime(el.currentTime * 1000);
    });
    el.addEventListener('ended', () => {
      setProgress(0);
      timeEl.textContent = formatVoiceTime(
        Number.isFinite(el.duration) && el.duration > 0 ? el.duration * 1000 : fallbackMs,
      );
      if (activePlayback?.audio === el) activePlayback = null;
      syncPauseUi();
    });
    el.addEventListener('error', () => {
      if (activePlayback?.audio === el) activePlayback = null;
      syncPauseUi();
    });
    audio = el;
    return el;
  };

  playBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    triggerHaptic('tap');
    const el = ensureAudio();
    if (playing) {
      el.pause();
      if (activePlayback?.audio === el) activePlayback = null;
      syncPauseUi();
      return;
    }

    stopActiveVoicePlayback();
    playing = true;
    root.classList.add('is-playing');
    playBtn.innerHTML = PAUSE_SVG;
    playBtn.setAttribute('aria-label', 'Tạm dừng âm thanh');
    activePlayback = { audio: el, pauseUi: syncPauseUi };

    void el.play().catch(() => {
      if (activePlayback?.audio === el) activePlayback = null;
      syncPauseUi();
    });
  });

  waveBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    const rect = waveBtn.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const el = ensureAudio();
    const total = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : fallbackMs / 1000;
    if (total > 0) {
      el.currentTime = ratio * total;
      setProgress(ratio);
      timeEl.textContent = formatVoiceTime(el.currentTime * 1000);
    }
  });

  root.append(playBtn, waveBtn, timeEl);

  if (!options.compact) {
    const speedBtn = document.createElement('button');
    speedBtn.type = 'button';
    speedBtn.className = 'c-voice-player__speed';
    speedBtn.setAttribute('aria-label', 'Đổi tốc độ phát');
    speedBtn.textContent = '1x';
    speedBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      speedIdx = (speedIdx + 1) % SPEED_STEPS.length;
      const nextRate = SPEED_STEPS[speedIdx]!;
      speedBtn.textContent = `${nextRate}x`;
      if (audio) audio.playbackRate = nextRate;
      triggerHaptic('select');
    });
    root.appendChild(speedBtn);
  }

  return root;
}
