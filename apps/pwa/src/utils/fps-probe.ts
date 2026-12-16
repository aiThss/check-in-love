/**
 * utils/fps-probe.ts — đo độ mượt thực tế (dùng trong Dev Helper & /preview/ui).
 * Ghi lại thời gian giữa các khung hình rAF trong N giây khi người dùng cuộn/bấm,
 * rồi trả về FPS trung bình, khung chậm nhất và tỉ lệ khung giật (> 1.5 khung chuẩn).
 */

export interface FpsReport {
  frames: number;
  durationMs: number;
  avgFps: number;
  p95FrameMs: number;
  worstFrameMs: number;
  /** % khung vượt 1.5× chu kỳ màn hình (giật thấy được) */
  jankPercent: number;
  /** Chu kỳ màn hình ước lượng (16.7ms @60Hz, 8.3ms @120Hz) */
  refreshMs: number;
}

export function summarizeFrames(deltas: number[]): FpsReport {
  const clean = deltas.filter((d) => d > 0 && Number.isFinite(d));
  const durationMs = clean.reduce((sum, d) => sum + d, 0);
  if (clean.length === 0 || durationMs <= 0) {
    return { frames: 0, durationMs: 0, avgFps: 0, p95FrameMs: 0, worstFrameMs: 0, jankPercent: 0, refreshMs: 16.7 };
  }
  const sorted = [...clean].sort((a, b) => a - b);
  // Chu kỳ màn hình ≈ phân vị 10% (khung nhanh ổn định nhất)
  const refreshMs = sorted[Math.floor(sorted.length * 0.1)] || 16.7;
  const janky = clean.filter((d) => d > refreshMs * 1.5).length;
  return {
    frames: clean.length,
    durationMs: Math.round(durationMs),
    avgFps: Math.round((clean.length / durationMs) * 1000 * 10) / 10,
    p95FrameMs: Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] * 10) / 10,
    worstFrameMs: Math.round(sorted[sorted.length - 1] * 10) / 10,
    jankPercent: Math.round((janky / clean.length) * 1000) / 10,
    refreshMs: Math.round(refreshMs * 10) / 10,
  };
}

export function measureFps(durationMs = 5000): Promise<FpsReport> {
  return new Promise((resolve) => {
    const deltas: number[] = [];
    let last = 0;
    let start = 0;
    const tick = (now: number): void => {
      if (!start) start = now;
      if (last) deltas.push(now - last);
      last = now;
      if (now - start < durationMs) requestAnimationFrame(tick);
      else resolve(summarizeFrames(deltas));
    };
    requestAnimationFrame(tick);
  });
}

export function formatFpsReport(r: FpsReport): string {
  const glass = document.documentElement.getAttribute('data-glass') ?? '?';
  return `${r.avgFps} FPS · giật ${r.jankPercent}% · p95 ${r.p95FrameMs}ms · tệ nhất ${r.worstFrameMs}ms · màn ${Math.round(1000 / r.refreshMs)}Hz · kính ${glass}`;
}
