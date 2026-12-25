// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearPendingMomoTransfer,
  openExternalMomoLink,
  parseMomoShareInput,
  PENDING_MOMO_STORAGE_KEY,
  readPendingMomoTransfer,
  savePendingMomoTransfer,
} from './momo-link';

describe('momo-link utility', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('parses valid MoMo share URLs across allowed hosts and upgrades http to https', () => {
    const r1 = parseMomoShareInput('https://me.momo.vn/anhtuan123');
    expect(r1.ok).toBe(true);
    if (r1.ok) {
      expect(r1.url).toBe('https://me.momo.vn/anhtuan123');
      expect(r1.kind).toBe('profile');
    }

    const r2 = parseMomoShareInput('http://nhantien.momo.vn/0909123456');
    expect(r2.ok).toBe(true);
    if (r2.ok) {
      expect(r2.url).toBe('https://nhantien.momo.vn/0909123456');
      expect(r2.kind).toBe('transfer');
    }

    const r3 = parseMomoShareInput('fund.momo.vn/da-lat-2026');
    expect(r3.ok).toBe(true);
    if (r3.ok) {
      expect(r3.url).toBe('https://fund.momo.vn/da-lat-2026');
      expect(r3.kind).toBe('group-fund');
    }

    const r4 = parseMomoShareInput('https://momo.onelink.me/1234/abc');
    expect(r4.ok).toBe(true);
  });

  it('extracts URL and suggested title from pasted Vietnamese MoMo share messages', () => {
    const r1 = parseMomoShareInput(
      'Mời bạn tham gia Quỹ nhóm "Đi Phú Quốc 3N2Đ" trên MoMo: https://link.momo.vn/pq2026.',
    );
    expect(r1.ok).toBe(true);
    if (r1.ok) {
      expect(r1.url).toBe('https://link.momo.vn/pq2026');
      expect(r1.host).toBe('link.momo.vn');
      expect(r1.suggestedTitle).toBe('Đi Phú Quốc 3N2Đ');
    }

    const r2 = parseMomoShareInput('Cùng góp quỹ chung Đà Lạt trên MoMo https://link.momo.vn/dl99');
    expect(r2.ok).toBe(true);
    if (r2.ok) {
      expect(r2.suggestedTitle).toBe('Đà Lạt');
    }
  });

  it('rejects phishing hosts, credentials, javascript:, and data: URLs', () => {
    expect(parseMomoShareInput('https://momo.vn.evil.com/pay').ok).toBe(false);
    expect(parseMomoShareInput('https://evil.com/momo.vn').ok).toBe(false);
    expect(parseMomoShareInput('https://user:pass@me.momo.vn/abc').ok).toBe(false);
    expect(parseMomoShareInput('javascript:alert(1)').ok).toBe(false);
    expect(parseMomoShareInput('data:text/html,<script>alert(1)</script>').ok).toBe(false);
    const empty = parseMomoShareInput('');
    expect(empty.ok).toBe(false);
    if (!empty.ok) {
      expect(empty.empty).toBe(true);
    }
  });

  it('opens validated MoMo URLs safely and refuses invalid links', () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    expect(openExternalMomoLink('https://evil.example/fake')).toBe(false);
    expect(clickSpy).not.toHaveBeenCalled();

    expect(openExternalMomoLink('https://link.momo.vn/test123')).toBe(true);
    expect(clickSpy).toHaveBeenCalledOnce();
  });

  it('saves, reads, expires, and clears pending MoMo transfers', () => {
    savePendingMomoTransfer({
      jarId: 'jar-1',
      jarTitle: 'Đà Lạt',
      amount: 200_000,
      contributor: 'me',
      note: 'Góp vé xe',
      momoUrl: 'https://link.momo.vn/dl2026',
      openedAt: Date.now(),
    });
    expect(readPendingMomoTransfer()?.amount).toBe(200_000);

    // Expire after 30 minutes
    sessionStorage.setItem(
      PENDING_MOMO_STORAGE_KEY,
      JSON.stringify({
        jarId: 'jar-1',
        jarTitle: 'Đà Lạt',
        amount: 200_000,
        contributor: 'me',
        note: null,
        momoUrl: 'https://link.momo.vn/dl2026',
        openedAt: Date.now() - 31 * 60 * 1000,
      }),
    );
    expect(readPendingMomoTransfer()).toBeNull();

    savePendingMomoTransfer({
      jarId: 'jar-1',
      jarTitle: 'Đà Lạt',
      amount: 100_000,
      contributor: 'partner',
      note: null,
      momoUrl: 'https://link.momo.vn/dl2026',
      openedAt: Date.now(),
    });
    clearPendingMomoTransfer();
    expect(readPendingMomoTransfer()).toBeNull();
  });
});
