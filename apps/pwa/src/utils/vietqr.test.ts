// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildPiggyTransferMemo,
  buildVietQrDeeplink,
  buildVietQrPayload,
  clearPendingBankTransfer,
  crc16CcittFalse,
  getPreferredBankAppId,
  openBankTransferLink,
  readPendingBankTransfer,
  renderVietQrSvg,
  savePendingBankTransfer,
  savePreferredBankAppId,
} from './vietqr';

describe('VietQR offline generator & bank deeplink utils', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('computes exact EMVCo CRC-16/CCITT-FALSE checksum', () => {
    expect(crc16CcittFalse('123456789')).toBe('29B1');
  });

  it('builds valid EMVCo NAPAS 247 VietQR payload and renders offline SVG', () => {
    const payload = buildVietQrPayload({
      bankBin: '970422',
      accountNumber: '0987654321',
      amount: 200_000,
      memo: 'HEO H1 A4K Đi Đà Lạt',
    });

    expect(payload.startsWith('000201010212')).toBe(true);
    expect(payload).toContain('A000000727');
    expect(payload).toContain('970422');
    expect(payload).toContain('0987654321');
    expect(payload).toContain('QRIBFTTA');
    expect(payload).toContain('5303704');
    expect(payload).toContain('5406200000');
    expect(payload).toContain('5802VN');
    expect(payload).toContain('HEO H1 A4K Di Da Lat');

    // Verify trailing CRC matches payload body
    const bodyWithoutCrc = payload.slice(0, -4);
    const crc = payload.slice(-4);
    expect(bodyWithoutCrc.endsWith('6304')).toBe(true);
    expect(crc).toBe(crc16CcittFalse(bodyWithoutCrc));

    const svg = renderVietQrSvg(payload);
    expect(svg).toContain('<svg');
    expect(svg).toContain('</svg>');
  });

  it('builds dl.vietqr.io/pay deeplink with bank code, amount, memo, and owner name', () => {
    const link = buildVietQrDeeplink({
      appId: 'mb',
      bankCode: 'VCB',
      accountNumber: '113366668888',
      accountName: 'Nguyễn Văn A',
      amount: 150_000,
      memo: 'HEO PQ B2K Góp quỹ',
    });
    const parsed = new URL(link);
    expect(parsed.origin).toBe('https://dl.vietqr.io');
    expect(parsed.pathname).toBe('/pay');
    expect(parsed.searchParams.get('app')).toBe('mb');
    expect(parsed.searchParams.get('ba')).toBe('113366668888@vcb');
    expect(parsed.searchParams.get('am')).toBe('150000');
    expect(parsed.searchParams.get('tn')).toBe('HEO PQ B2K Gop quy');
    expect(parsed.searchParams.get('bn')).toBe('NGUYEN VAN A');
  });

  it('composes compact ASCII piggy transfer memo with unique transferRef', () => {
    const res = buildPiggyTransferMemo({
      prefix: 'HEO',
      jarCode: 'DALAT',
      memberTag: 'B',
      nonce: '7K',
      note: 'Để dành ăn lẩu gà lá é',
    });
    expect(res.transferRef).toBe('DALAT-B7K');
    expect(res.memo.startsWith('HEO DALAT B7K ')).toBe(true);
    expect(res.memo.length).toBeLessThanOrEqual(48);
  });

  it('remembers preferred bank app and pending transfer state safely', () => {
    expect(getPreferredBankAppId()).toBe('mb');
    savePreferredBankAppId('tcb');
    expect(getPreferredBankAppId()).toBe('tcb');

    savePendingBankTransfer({
      jarId: 'jar-1',
      jarTitle: 'Đi Phú Quốc',
      amount: 250_000,
      contributor: 'me',
      note: 'Góp quỹ',
      transferRef: 'H1-A4K',
      memo: 'HEO H1 A4K Gop quy',
      bankName: 'MB Bank',
      autoSyncActive: true,
      openedAt: Date.now(),
    });
    expect(readPendingBankTransfer()?.transferRef).toBe('H1-A4K');
    clearPendingBankTransfer();
    expect(readPendingBankTransfer()).toBeNull();
  });

  it('allows opening dl.vietqr.io links and blocks arbitrary external URLs', () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    expect(openBankTransferLink('https://evil.example.com/pay')).toBe(false);
    expect(clickSpy).not.toHaveBeenCalled();

    expect(openBankTransferLink('https://dl.vietqr.io/pay?app=mb&ba=1234@mb&am=50000')).toBe(true);
    expect(clickSpy).toHaveBeenCalledOnce();
  });
});
