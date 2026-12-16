// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { GLASS_STORAGE_KEY, detectGlassTier, getGlassPreference, resolveGlassTier, setGlassPreference } from './glass';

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
        if (/backdrop-filter\s*:\s*blur\(/.test(line)) offenders.push(`${path.relative(STYLES_ROOT, f)}:${i + 1}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it('token có đủ 3 độ dày + scrim + chế độ lite', () => {
    const tokens = fs.readFileSync(path.join(STYLES_ROOT, '00-tokens.css'), 'utf8');
    for (const name of ['scrim', 'thin', 'regular', 'thick']) {
      expect(tokens).toContain(`--glass-blur-${name}:`);
    }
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

  it('máy mạnh → full; RAM thấp / Save-Data / giảm trong suốt → lite', () => {
    expect(detectGlassTier({ deviceMemory: 8, hardwareConcurrency: 8 })).toBe('full');
    expect(detectGlassTier({ deviceMemory: 2, hardwareConcurrency: 8 })).toBe('lite');
    expect(detectGlassTier({ saveData: true })).toBe('lite');
    expect(detectGlassTier({ reducedTransparency: true, deviceMemory: 8 })).toBe('lite');
    expect(detectGlassTier({ hardwareConcurrency: 2 })).toBe('lite');
  });

  it('iOS (không có deviceMemory, báo 4 nhân) vẫn giữ full', () => {
    expect(detectGlassTier({ hardwareConcurrency: 4 })).toBe('full');
    expect(detectGlassTier({ hardwareConcurrency: 4, deviceMemory: 4 })).toBe('lite');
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
