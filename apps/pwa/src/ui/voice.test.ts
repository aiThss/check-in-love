// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createVoicePlayer, stopActiveVoicePlayback } from './voice-player';
import { createVoiceRecorderBar, formatVoiceTime } from './voice-recorder';

describe('Voice Whisper UI (Tap-to-record + Ink Waveform Player + CSP)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    stopActiveVoicePlayback();
    document.body.replaceChildren();
  });

  it('formats voice durations cleanly and shows friendly message when mic is unavailable', async () => {
    expect(formatVoiceTime(0)).toBe('0:00');
    expect(formatVoiceTime(14_600)).toBe('0:15');
    expect(formatVoiceTime(60_000)).toBe('1:00');

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: undefined,
    });

    const onCancel = vi.fn();
    const rec = createVoiceRecorderBar({
      maxDurationSec: 60,
      onConfirm: vi.fn(),
      onCancel,
    });
    document.body.appendChild(rec.element);
    await Promise.resolve();

    expect(rec.element.dataset.state).toBe('error');
    expect(rec.element.textContent).toContain('chưa hỗ trợ ghi âm');

    rec.element.querySelector<HTMLButtonElement>('.c-voice-rec__btn--cancel')!.click();
    expect(onCancel).toHaveBeenCalledTimes(1);
    rec.destroy();
  });

  it('enforces singleton audio playback across multiple voice players and cycles speed 1x -> 1.5x -> 2x', async () => {
    const playMocks: Array<ReturnType<typeof vi.fn>> = [];
    const pauseMocks: Array<ReturnType<typeof vi.fn>> = [];

    class FakeAudio {
      src: string;
      preload = 'metadata';
      playbackRate = 1;
      currentTime = 0;
      duration = 12;
      play = vi.fn().mockResolvedValue(undefined);
      pause = vi.fn();
      addEventListener = vi.fn();
      constructor(src: string) {
        this.src = src;
        playMocks.push(this.play);
        pauseMocks.push(this.pause);
      }
    }
    vi.stubGlobal('Audio', FakeAudio as unknown as typeof Audio);

    const p1 = createVoicePlayer({
      audioUrl: 'https://api.couple.io.vn/api/media/s/1/sig/voice-messages/a.webm',
      durationMs: 12_000,
      waveform: [0.3, 0.8, 0.5, 0.9],
      variant: 'chat-me',
    });
    const p2 = createVoicePlayer({
      audioUrl: 'https://api.couple.io.vn/api/media/s/1/sig/voice-messages/b.webm',
      durationMs: 8_000,
      variant: 'polaroid',
      compact: true,
    });
    document.body.append(p1, p2);

    p1.querySelector<HTMLButtonElement>('.c-voice-player__play')!.click();
    expect(playMocks[0]).toHaveBeenCalledTimes(1);
    expect(p1.classList.contains('is-playing')).toBe(true);

    const speedBtn = p1.querySelector<HTMLButtonElement>('.c-voice-player__speed')!;
    expect(speedBtn.textContent).toBe('1x');
    speedBtn.click();
    expect(speedBtn.textContent).toBe('1.5x');
    speedBtn.click();
    expect(speedBtn.textContent).toBe('2x');

    // Playing p2 automatically pauses p1 (singleton playback)
    p2.querySelector<HTMLButtonElement>('.c-voice-player__play')!.click();
    expect(pauseMocks[0]).toHaveBeenCalledTimes(1);
    expect(p1.classList.contains('is-playing')).toBe(false);
    expect(p2.classList.contains('is-playing')).toBe(true);
  });

  it('opens microphone=(self) and media-src in public/_headers for voice recording & streaming', () => {
    const headersPath = path.resolve(__dirname, '../../public/_headers');
    const content = fs.readFileSync(headersPath, 'utf8');
    expect(content).toContain('microphone=(self)');
    expect(content).toContain("media-src 'self' blob: https://api.couple.io.vn");
  });

  it('uses Android native MediaRecorder bridge when available and emits an audio/mp4 clip', async () => {
    const startNative = vi.fn();
    const stopNative = vi.fn();
    const cancelNative = vi.fn();
    const onConfirm = vi.fn().mockResolvedValue(undefined);

    (window as unknown as { LoveCheckAndroid?: Record<string, unknown> }).LoveCheckAndroid = {
      canRecordNativeVoice: () => true,
      startNativeVoiceRecording: startNative,
      stopNativeVoiceRecording: stopNative,
      cancelNativeVoiceRecording: cancelNative,
    };
    const createObjectURL = vi.fn().mockReturnValue('blob:native-voice');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });
    class FakeAudio {
      src: string;
      onended: (() => void) | null = null;
      pause = vi.fn();
      play = vi.fn().mockResolvedValue(undefined);
      currentTime = 0;
      constructor(src: string) {
        this.src = src;
      }
    }
    vi.stubGlobal('Audio', FakeAudio as unknown as typeof Audio);

    const rec = createVoiceRecorderBar({
      maxDurationSec: 60,
      onConfirm,
      onCancel: vi.fn(),
    });
    document.body.appendChild(rec.element);

    expect(startNative).toHaveBeenCalledWith(60);
    window.onNativeVoiceStarted?.();
    expect(rec.element.dataset.state).toBe('recording');
    window.onNativeVoiceLevel?.(0.75);

    rec.stopAndReview();
    expect(stopNative).toHaveBeenCalledTimes(1);

    // Fake valid M4A bytes (ftyp header) encoded as base64
    const fakeM4a = new Uint8Array([0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20]);
    const b64 = btoa(String.fromCharCode(...fakeM4a));
    window.onNativeVoiceRecorded?.({ base64: b64, mimeType: 'audio/mp4', durationMs: 3200 });

    expect(rec.element.dataset.state).toBe('review');
    rec.element.querySelector<HTMLButtonElement>('.c-voice-rec__btn--send')!.click();
    await Promise.resolve();

    expect(onConfirm).toHaveBeenCalledTimes(1);
    const clip = onConfirm.mock.calls[0]![0];
    expect(clip.mimeType).toBe('audio/mp4');
    expect(clip.file.name).toMatch(/\.m4a$/);
    expect(clip.durationMs).toBe(3200);

    rec.destroy();
    delete (window as unknown as { LoveCheckAndroid?: Record<string, unknown> }).LoveCheckAndroid;
  });
});
