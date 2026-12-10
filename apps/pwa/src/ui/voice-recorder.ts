import { triggerHaptic } from './haptics';

export interface RecordedVoiceClip {
  readonly file: File;
  readonly blobUrl: string;
  readonly durationMs: number;
  readonly waveform: number[];
  readonly mimeType: string;
}

export interface VoiceRecorderOptions {
  readonly maxDurationSec: number;
  readonly confirmLabel?: string;
  readonly autoStart?: boolean;
  readonly onConfirm: (clip: RecordedVoiceClip) => Promise<void> | void;
  readonly onCancel: () => void;
}

export interface VoiceRecorderController {
  readonly element: HTMLElement;
  readonly start: () => Promise<void>;
  readonly stopAndReview: () => void;
  readonly cancel: () => void;
  readonly destroy: () => void;
}

const LIVE_BARS = 24;
const EXPORT_BARS = 28;

export function formatVoiceTime(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function pickSupportedAudioMime(): { mimeType: string; ext: string } {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return { mimeType: 'audio/webm', ext: 'webm' };
  }
  const candidates: Array<{ mimeType: string; ext: string }> = [
    { mimeType: 'audio/webm;codecs=opus', ext: 'webm' },
    { mimeType: 'audio/mp4', ext: 'm4a' },
    { mimeType: 'audio/webm', ext: 'webm' },
    { mimeType: 'audio/ogg;codecs=opus', ext: 'ogg' },
  ];
  for (const item of candidates) {
    if (MediaRecorder.isTypeSupported(item.mimeType)) return item;
  }
  return { mimeType: 'audio/webm', ext: 'webm' };
}

function downsampleWaveform(samples: number[], targetBars: number): number[] {
  if (samples.length === 0) {
    return Array.from({ length: targetBars }, (_, i) => 0.25 + ((i * 7) % 5) * 0.12);
  }
  const out: number[] = [];
  for (let i = 0; i < targetBars; i += 1) {
    const start = Math.floor((i * samples.length) / targetBars);
    const end = Math.max(start + 1, Math.floor(((i + 1) * samples.length) / targetBars));
    let sum = 0;
    for (let j = start; j < end; j += 1) sum += samples[j] ?? 0.15;
    const avg = sum / (end - start);
    out.push(Math.round(Math.max(0.12, Math.min(1, avg)) * 100) / 100);
  }
  return out;
}

export function createVoiceRecorderBar(options: VoiceRecorderOptions): VoiceRecorderController {
  const maxDurationMs = Math.max(3, options.maxDurationSec) * 1000;
  const confirmText = options.confirmLabel ?? 'Gửi';

  const root = document.createElement('div');
  root.className = 'c-voice-rec';
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', 'Thanh ghi âm giọng nói');

  let state: 'idle' | 'recording' | 'review' | 'sending' | 'error' = 'idle';
  let stream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let audioCtx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let chunks: Blob[] = [];
  let rawSamples: number[] = [];
  let startedAt = 0;
  let elapsedMs = 0;
  let tickTimer: number | null = null;
  let rafId: number | null = null;
  let activeClip: RecordedVoiceClip | null = null;
  let previewAudio: HTMLAudioElement | null = null;
  let isPreviewPlaying = false;
  let destroyed = false;
  let pendingQuickSend = false;
  let usingNativeRecorder = false;

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'c-voice-rec__btn c-voice-rec__btn--cancel';
  cancelBtn.setAttribute('aria-label', 'Huỷ ghi âm');
  cancelBtn.textContent = 'Huỷ';

  const mid = document.createElement('div');
  mid.className = 'c-voice-rec__mid';

  const statusDot = document.createElement('span');
  statusDot.className = 'c-voice-rec__dot';
  statusDot.setAttribute('aria-hidden', 'true');

  const previewBtn = document.createElement('button');
  previewBtn.type = 'button';
  previewBtn.className = 'c-voice-rec__preview-btn';
  previewBtn.hidden = true;
  previewBtn.setAttribute('aria-label', 'Nghe thử bản ghi âm');
  previewBtn.innerHTML =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5Z"/></svg>';

  const waveEl = document.createElement('div');
  waveEl.className = 'c-voice-rec__wave';
  waveEl.setAttribute('aria-hidden', 'true');
  const barEls: HTMLSpanElement[] = Array.from({ length: LIVE_BARS }, () => {
    const bar = document.createElement('span');
    bar.className = 'c-voice-rec__bar';
    bar.style.setProperty('--bar-h', '22%');
    waveEl.appendChild(bar);
    return bar;
  });

  const timerEl = document.createElement('span');
  timerEl.className = 'c-voice-rec__timer';
  timerEl.textContent = `0:00 / ${formatVoiceTime(maxDurationMs)}`;

  const errorEl = document.createElement('span');
  errorEl.className = 'c-voice-rec__error';
  errorEl.hidden = true;

  mid.append(statusDot, previewBtn, waveEl, timerEl, errorEl);

  const stopReviewBtn = document.createElement('button');
  stopReviewBtn.type = 'button';
  stopReviewBtn.className = 'c-voice-rec__btn c-voice-rec__btn--stop';
  stopReviewBtn.setAttribute('aria-label', 'Dừng để nghe thử');
  stopReviewBtn.textContent = 'Nghe thử';

  const confirmBtn = document.createElement('button');
  confirmBtn.type = 'button';
  confirmBtn.className = 'c-voice-rec__btn c-voice-rec__btn--send';
  confirmBtn.setAttribute('aria-label', confirmText);
  confirmBtn.textContent = confirmText;

  root.append(cancelBtn, mid, stopReviewBtn, confirmBtn);

  function stopHardware(): void {
    if (tickTimer !== null) {
      window.clearInterval(tickTimer);
      tickTimer = null;
    }
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
      audioCtx = null;
      analyser = null;
    }
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      stream = null;
    }
  }

  function stopPreviewAudio(): void {
    if (previewAudio) {
      previewAudio.pause();
      previewAudio.currentTime = 0;
    }
    isPreviewPlaying = false;
    previewBtn.setAttribute('aria-label', 'Nghe thử bản ghi âm');
    previewBtn.innerHTML =
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5Z"/></svg>';
  }

  function releaseClip(): void {
    stopPreviewAudio();
    if (activeClip?.blobUrl) {
      URL.revokeObjectURL(activeClip.blobUrl);
    }
    activeClip = null;
    previewAudio = null;
  }

  function syncUi(): void {
    root.dataset.state = state;
    const isRec = state === 'recording';
    const isRev = state === 'review';
    const isErr = state === 'error';

    statusDot.hidden = !isRec;
    previewBtn.hidden = !isRev;
    waveEl.hidden = isErr;
    timerEl.hidden = isErr;
    errorEl.hidden = !isErr;

    stopReviewBtn.hidden = !isRec;
    confirmBtn.hidden = isErr;
    confirmBtn.disabled = state === 'sending' || (state === 'idle' && !activeClip);
    confirmBtn.textContent = state === 'sending' ? 'Đang gửi...' : confirmText;
  }

  function updateBarsFromSamples(values: number[]): void {
    const slice = values.slice(-LIVE_BARS);
    for (let i = 0; i < LIVE_BARS; i += 1) {
      const idx = i - (LIVE_BARS - slice.length);
      const amp = idx >= 0 ? (slice[idx] ?? 0.18) : 0.16;
      const pct = Math.round(16 + amp * 84);
      barEls[i]!.style.setProperty('--bar-h', `${pct}%`);
    }
  }

  function sampleLiveLevel(): void {
    if (state !== 'recording' || destroyed) return;
    let level = 0.25 + Math.random() * 0.2;
    if (analyser) {
      const buf = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteTimeDomainData(buf);
      let peak = 0;
      for (let i = 0; i < buf.length; i += 1) {
        const diff = Math.abs((buf[i]! - 128) / 128);
        if (diff > peak) peak = diff;
      }
      level = Math.max(0.12, Math.min(1, peak * 2.4));
    }
    rawSamples.push(level);
    updateBarsFromSamples(rawSamples);
    rafId = window.requestAnimationFrame(sampleLiveLevel);
  }

  async function submitActiveClip(): Promise<void> {
    if (!activeClip || state === 'sending' || destroyed) return;
    stopPreviewAudio();
    state = 'sending';
    syncUi();
    try {
      await options.onConfirm(activeClip);
    } catch {
      if (!destroyed) {
        state = 'review';
        syncUi();
      }
    }
  }

  function clearNativeVoiceCallbacks(): void {
    if (typeof window === 'undefined') return;
    if (window.onNativeVoiceStarted === handleNativeStarted) delete window.onNativeVoiceStarted;
    if (window.onNativeVoiceLevel === handleNativeLevel) delete window.onNativeVoiceLevel;
    if (window.onNativeVoiceRecorded === handleNativeRecorded) delete window.onNativeVoiceRecorded;
    if (window.onNativeVoiceError === handleNativeError) delete window.onNativeVoiceError;
  }

  function decodeBase64ToBytes(b64: string): Uint8Array {
    const binary = window.atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function finalizeClipFromBlob(blob: Blob, mimeType: string, ext: string, measuredMs: number): void {
    const durationMs = Math.max(500, Math.min(maxDurationMs, measuredMs));
    const waveform = downsampleWaveform(rawSamples, EXPORT_BARS);
    const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: mimeType });
    const blobUrl = URL.createObjectURL(blob);

    activeClip = { file, blobUrl, durationMs, waveform, mimeType };
    previewAudio = new Audio(blobUrl);
    previewAudio.onended = () => stopPreviewAudio();

    updateBarsFromSamples(waveform);
    timerEl.textContent = formatVoiceTime(durationMs);
    state = 'review';
    syncUi();

    if (pendingQuickSend) {
      pendingQuickSend = false;
      void submitActiveClip();
    }
  }

  function handleNativeStarted(): void {
    if (destroyed || !usingNativeRecorder) return;
    startedAt = Date.now();
    elapsedMs = 0;
    state = 'recording';
    syncUi();
    triggerHaptic('tap');
    if (tickTimer !== null) window.clearInterval(tickTimer);
    tickTimer = window.setInterval(() => {
      elapsedMs = Date.now() - startedAt;
      timerEl.textContent = `${formatVoiceTime(elapsedMs)} / ${formatVoiceTime(maxDurationMs)}`;
      if (elapsedMs >= maxDurationMs) {
        stopAndReview();
      }
    }, 150);
  }

  function handleNativeLevel(level: number): void {
    if (destroyed || !usingNativeRecorder || state !== 'recording') return;
    const clamped = Math.max(0.12, Math.min(1, Number.isFinite(level) ? level : 0.2));
    rawSamples.push(clamped);
    updateBarsFromSamples(rawSamples);
  }

  function handleNativeRecorded(payload: { base64: string; mimeType?: string; durationMs?: number }): void {
    clearNativeVoiceCallbacks();
    stopHardware();
    usingNativeRecorder = false;
    if (destroyed) return;
    try {
      const mimeType = payload?.mimeType || 'audio/mp4';
      const bytes = decodeBase64ToBytes(payload?.base64 || '');
      if (bytes.byteLength === 0) {
        state = 'error';
        errorEl.textContent = 'Bản ghi âm trống, bạn thử ghi lại nhé.';
        syncUi();
        return;
      }
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy], { type: mimeType });
      const measuredMs = payload.durationMs || elapsedMs || Date.now() - startedAt;
      finalizeClipFromBlob(blob, mimeType, 'm4a', measuredMs);
    } catch {
      state = 'error';
      errorEl.textContent = 'Không đọc được bản ghi âm, thử lại nhé.';
      syncUi();
    }
  }

  function handleNativeError(_code: string, message: string): void {
    clearNativeVoiceCallbacks();
    stopHardware();
    usingNativeRecorder = false;
    if (destroyed) return;
    state = 'error';
    errorEl.textContent = message || 'Không tìm thấy Micro để ghi âm.';
    syncUi();
  }

  async function start(): Promise<void> {
    if (destroyed) return;
    releaseClip();
    stopHardware();
    clearNativeVoiceCallbacks();
    chunks = [];
    rawSamples = [];
    pendingQuickSend = false;
    usingNativeRecorder = false;

    // Prefer native Android MediaRecorder inside APK (reliable with Bluetooth earbuds & avoids WebView SCO bugs)
    const bridge = typeof window !== 'undefined' ? window.LoveCheckAndroid : undefined;
    if (
      bridge?.canRecordNativeVoice?.()
      && typeof bridge.startNativeVoiceRecording === 'function'
      && typeof bridge.stopNativeVoiceRecording === 'function'
    ) {
      usingNativeRecorder = true;
      window.onNativeVoiceStarted = handleNativeStarted;
      window.onNativeVoiceLevel = handleNativeLevel;
      window.onNativeVoiceRecorded = handleNativeRecorded;
      window.onNativeVoiceError = handleNativeError;
      bridge.startNativeVoiceRecording(Math.max(3, Math.round(options.maxDurationSec)));
      return;
    }

    if (
      typeof navigator === 'undefined'
      || !navigator.mediaDevices
      || typeof navigator.mediaDevices.getUserMedia !== 'function'
      || typeof MediaRecorder === 'undefined'
    ) {
      state = 'error';
      errorEl.textContent = 'Thiết bị chưa hỗ trợ ghi âm trên trình duyệt này.';
      syncUi();
      return;
    }

    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
      } catch (firstErr) {
        const name = (firstErr as Error)?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          throw firstErr;
        }
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
    } catch (err) {
      state = 'error';
      const errName = (err as Error)?.name || '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        errorEl.textContent = 'Bạn chưa cấp quyền Micro cho Check IN Love.';
      } else if (errName === 'NotReadableError' || errName === 'AbortError') {
        errorEl.textContent = 'Micro đang bận hoặc tai nghe chưa sẵn sàng, thử lại nhé.';
      } else {
        errorEl.textContent = 'Không tìm thấy Micro để ghi âm.';
      }
      syncUi();
      return;
    }

    if (destroyed) {
      stopHardware();
      return;
    }

    try {
      const AudioCtxCtor =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtxCtor) {
        audioCtx = new AudioCtxCtor();
        const source = audioCtx.createMediaStreamSource(stream);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
      }
    } catch {
      audioCtx = null;
      analyser = null;
    }

    const picked = pickSupportedAudioMime();
    try {
      recorder = new MediaRecorder(stream, { mimeType: picked.mimeType });
    } catch {
      recorder = new MediaRecorder(stream);
    }

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunks.push(event.data);
    };

    recorder.onstop = () => {
      stopHardware();
      if (destroyed) return;
      const mimeType = recorder?.mimeType || picked.mimeType || 'audio/webm';
      const blob = new Blob(chunks, { type: mimeType });
      const measuredMs = elapsedMs || Date.now() - startedAt;
      const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : picked.ext;
      finalizeClipFromBlob(blob, mimeType, ext, measuredMs);
    };

    startedAt = Date.now();
    elapsedMs = 0;
    state = 'recording';
    syncUi();
    triggerHaptic('tap');

    recorder.start(150);
    tickTimer = window.setInterval(() => {
      elapsedMs = Date.now() - startedAt;
      timerEl.textContent = `${formatVoiceTime(elapsedMs)} / ${formatVoiceTime(maxDurationMs)}`;
      if (elapsedMs >= maxDurationMs) {
        stopAndReview();
      }
    }, 150);
    sampleLiveLevel();
  }

  function stopAndReview(): void {
    if (state !== 'recording') return;
    elapsedMs = Date.now() - startedAt;
    triggerHaptic('select');
    if (usingNativeRecorder) {
      if (tickTimer !== null) {
        window.clearInterval(tickTimer);
        tickTimer = null;
      }
      window.LoveCheckAndroid?.stopNativeVoiceRecording?.();
      return;
    }
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      stopHardware();
      state = 'idle';
      syncUi();
    }
  }

  function cancel(): void {
    pendingQuickSend = false;
    if (usingNativeRecorder) {
      usingNativeRecorder = false;
      clearNativeVoiceCallbacks();
      window.LoveCheckAndroid?.cancelNativeVoiceRecording?.();
    }
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null;
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    stopHardware();
    releaseClip();
    state = 'idle';
    options.onCancel();
  }

  cancelBtn.addEventListener('click', () => {
    triggerHaptic('tap');
    cancel();
  });

  stopReviewBtn.addEventListener('click', () => {
    stopAndReview();
  });

  previewBtn.addEventListener('click', () => {
    if (!previewAudio) return;
    triggerHaptic('tap');
    if (isPreviewPlaying) {
      stopPreviewAudio();
      return;
    }
    isPreviewPlaying = true;
    previewBtn.setAttribute('aria-label', 'Tạm dừng nghe thử');
    previewBtn.innerHTML =
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
    void previewAudio.play().catch(() => stopPreviewAudio());
  });

  confirmBtn.addEventListener('click', () => {
    if (state === 'recording') {
      pendingQuickSend = true;
      stopAndReview();
      return;
    }
    if (state === 'review') {
      void submitActiveClip();
    }
  });

  syncUi();
  if (options.autoStart !== false) {
    void start();
  }

  return {
    element: root,
    start,
    stopAndReview,
    cancel,
    destroy: () => {
      destroyed = true;
      if (usingNativeRecorder) {
        usingNativeRecorder = false;
        clearNativeVoiceCallbacks();
        window.LoveCheckAndroid?.cancelNativeVoiceRecording?.();
      }
      if (recorder && recorder.state !== 'inactive') {
        recorder.onstop = null;
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      stopHardware();
      releaseClip();
    },
  };
}
