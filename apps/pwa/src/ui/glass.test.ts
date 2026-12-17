// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  GLASS_AUTO_TTL_MS,
  GLASS_STORAGE_KEY,
  detectGlassTier,
  downgradeTier,
  evaluateAutoDowngrade,
  getGlassPreference,
  readAutoDowngrade,
  resolveGlassTier,
  saveAutoDowngrade,
  setGlassPreference,
  tiltToSpecular,
} from './glass';
import { clearLensCache, computeLensMap, isFullGlassTier } from './glass-lens';
import { summarizeFrames } from '../utils/fps-probe';

const STYLES_ROOT = path.resolve(__dirname, '../styles');

function cssFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) cssFiles(full, out);
    else if (entry.name.endsWith('.css')) out.push(full);
  }
  return out;
}

describe('Liquid Glass v3 — CSS hygiene (G3)', () => {
  const files = cssFiles(STYLES_ROOT);

  it('không còn `transition: all` ở bất kỳ file CSS nào', () => {
    const offenders = files.filter((f) => /transition\s*:\s*all\b/.test(fs.readFileSync(f, 'utf8')));
    expect(offenders.map((f) => path.relative(STYLES_ROOT, f))).toEqual([]);
  });

  it('backdrop-filter chỉ dùng token (--glass-blur-*) hoặc none, không blur(px) cố định', () => {
    const offenders: string[] = [];
    for (const f of files) {
      if (f.endsWith('00-tokens.css')) continue;
      fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        if (/(?:-webkit-)?backdrop-filter\s*:\s*blur\(/.test(line)) offenders.push(`${path.relative(STYLES_ROOT, f)}:${i + 1}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it('bong bóng chat (.chat-bubble) không dùng backdrop-filter blur (P-B ngân sách blur)', () => {
    const components = fs.readFileSync(path.join(STYLES_ROOT, 'components.css'), 'utf8');
    const start = components.indexOf('\n.chat-bubble {');
    const end = components.indexOf('}', start);
    expect(start).toBeGreaterThan(-1);
    expect(components.slice(start, end)).not.toMatch(/backdrop-filter\s*:/);
  });

  it('token có đủ 3 độ dày + scrim + chế độ lite', () => {
    const tokens = fs.readFileSync(path.join(STYLES_ROOT, '00-tokens.css'), 'utf8');
    for (const name of ['scrim', 'thin', 'regular', 'thick']) {
      expect(tokens).toContain(`--glass-blur-${name}:`);
    }
    expect(tokens).toContain(":root[data-glass='mid']");
    expect(tokens).toContain(":root[data-glass='lite']");
    expect(tokens).toContain('--ease-spring-bouncy: linear(');
  });

  it('glass.css được nạp sau shell/overlays trong index.css', () => {
    const index = fs.readFileSync(path.join(STYLES_ROOT, 'index.css'), 'utf8');
    expect(index.indexOf("10-components/glass.css")).toBeGreaterThan(index.indexOf("10-components/overlays.css"));
    expect(index.indexOf("10-components/glass.css")).toBeGreaterThan(index.indexOf("10-components/shell.css"));
  });
});

describe('Liquid Glass v3 — phân hạng máy', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-glass');
  });

  it('D1: máy mạnh → full; RAM ≤6GB hoặc ≤6 nhân → mid; máy yếu → lite', () => {
    expect(detectGlassTier({ deviceMemory: 8, hardwareConcurrency: 8 })).toBe('full');
    expect(detectGlassTier({ deviceMemory: 6, hardwareConcurrency: 8 })).toBe('mid');
    expect(detectGlassTier({ deviceMemory: 8, hardwareConcurrency: 6 })).toBe('mid');
    expect(detectGlassTier({ hardwareConcurrency: 4 })).toBe('mid');
    expect(detectGlassTier({ hardwareConcurrency: 4, deviceMemory: 4 })).toBe('lite');
    expect(detectGlassTier({ deviceMemory: 2, hardwareConcurrency: 8 })).toBe('lite');
    expect(detectGlassTier({ saveData: true })).toBe('lite');
    expect(detectGlassTier({ reducedTransparency: true, deviceMemory: 8 })).toBe('lite');
    expect(detectGlassTier({ hardwareConcurrency: 2 })).toBe('lite');
  });

  it('tự hạ tầng (P-D): ≥2 mẫu p95 > 24ms mới hạ, hết hạn sau 7 ngày / đổi UA, pref tay luôn thắng', () => {
    expect(downgradeTier('full')).toBe('mid');
    expect(downgradeTier('mid')).toBe('lite');
    expect(downgradeTier('lite')).toBe('lite');

    const slow = summarizeFrames(Array.from({ length: 30 }, () => 30));
    const fast = summarizeFrames(Array.from({ length: 30 }, () => 16.7));
    expect(evaluateAutoDowngrade('full', [slow])).toBeNull();
    expect(evaluateAutoDowngrade('full', [slow, fast])).toBeNull();
    expect(evaluateAutoDowngrade('full', [slow, slow])).toBe('mid');
    expect(evaluateAutoDowngrade('mid', [slow, slow])).toBe('lite');
    expect(evaluateAutoDowngrade('lite', [slow, slow])).toBeNull();

    const t0 = 1_700_000_000_000;
    const ua = navigator.userAgent || '';
    saveAutoDowngrade('lite', t0, ua);
    expect(readAutoDowngrade(t0 + 1000, ua)).toBe('lite');
    expect(readAutoDowngrade(t0 + GLASS_AUTO_TTL_MS + 1, ua)).toBeNull();
    expect(readAutoDowngrade(t0 + 1000, `${ua} DifferentWebView/99`)).toBeNull();

    // Lưu bản ghi hợp lệ ở thời điểm hiện tại → pref thủ công vẫn ưu tiên hơn
    saveAutoDowngrade('lite', Date.now(), ua);
    setGlassPreference('full');
    expect(resolveGlassTier()).toBe('full');
    setGlassPreference('mid');
    expect(resolveGlassTier()).toBe('mid');
    setGlassPreference('auto');
    expect(resolveGlassTier()).toBe('lite');
  });

  it('ghi đè thủ công được lưu và áp vào <html data-glass>', () => {
    setGlassPreference('lite');
    expect(localStorage.getItem(GLASS_STORAGE_KEY)).toBe('lite');
    expect(document.documentElement.getAttribute('data-glass')).toBe('lite');
    expect(resolveGlassTier()).toBe('lite');

    setGlassPreference('auto');
    expect(localStorage.getItem(GLASS_STORAGE_KEY)).toBeNull();
    expect(getGlassPreference()).toBe('auto');
  });
});

describe('Liquid Glass v3 — G4', () => {
  it('nav: view-transition-name nằm trên .c-nav__bar, không trên .c-nav (tránh backdrop root làm mất blur)', () => {
    const shell = fs.readFileSync(path.join(STYLES_ROOT, '10-components/shell.css'), 'utf8');
    const navBlock = shell.slice(shell.indexOf('  .c-nav {'), shell.indexOf('}', shell.indexOf('  .c-nav {')));
    const barBlock = shell.slice(shell.indexOf('  .c-nav__bar {'), shell.indexOf('}', shell.indexOf('  .c-nav__bar {')));
    expect(navBlock).not.toMatch(/view-transition-name\s*:/);
    expect(barBlock).toMatch(/view-transition-name:\s*cil-bottom-nav/);
  });

  it('lens map: tâm trung tính (128), mép trái/phải lệch ngược hướng nhau', () => {
    const w = 100;
    const h = 40;
    const map = computeLensMap(w, h, 20, 12);
    const px = (x: number, y: number) => map.slice((y * w + x) * 4, (y * w + x) * 4 + 2);
    expect(Array.from(px(50, 20))).toEqual([128, 128]);
    const left = px(0, 20)[0];
    const right = px(w - 1, 20)[0];
    expect(left).toBeGreaterThan(128); // mép trái lấy mẫu dịch vào trong (sang phải)
    expect(right).toBeLessThan(128);
    expect(left - 128).toBeCloseTo(128 - right, -1);
  });

  it('lens map: cache theo (w,h,radius,bezel) trả về cùng buffer và chỉ bật ở tier full (P-C)', () => {
    clearLensCache();
    const first = computeLensMap(120, 48, 24, 16);
    const second = computeLensMap(120, 48, 24, 16);
    const other = computeLensMap(140, 48, 24, 16);
    expect(second).toBe(first);
    expect(other).not.toBe(first);

    document.documentElement.setAttribute('data-glass', 'lite');
    expect(isFullGlassTier()).toBe(false);
    document.documentElement.setAttribute('data-glass', 'mid');
    expect(isFullGlassTier()).toBe(false);
    document.documentElement.setAttribute('data-glass', 'full');
    expect(isFullGlassTier()).toBe(true);
  });

  it('nghiêng máy → vệt sáng di chuyển trong giới hạn', () => {
    expect(tiltToSpecular(0, 45)).toEqual({ lx: 28, ly: -12 });
    expect(tiltToSpecular(90, 120).lx).toBeCloseTo(60);
    expect(tiltToSpecular(-90, -20).lx).toBeCloseTo(-4);
    expect(tiltToSpecular(-90, -20).ly).toBeCloseTo(-38);
  });

  it('FPS: 60Hz đều → ~60 FPS, 0% giật; có khung 50ms → báo giật', () => {
    const smooth = summarizeFrames(Array.from({ length: 120 }, () => 16.7));
    expect(Math.round(smooth.avgFps)).toBe(60);
    expect(smooth.jankPercent).toBe(0);
    const janky = summarizeFrames([...Array.from({ length: 90 }, () => 16.7), ...Array.from({ length: 10 }, () => 50)]);
    expect(janky.jankPercent).toBe(10);
    expect(janky.worstFrameMs).toBe(50);
    expect(summarizeFrames([]).frames).toBe(0);
  });
});
