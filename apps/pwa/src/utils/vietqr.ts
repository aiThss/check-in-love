import { encode as encodeQr, renderSVG as renderQrSvg } from 'uqr';

export const PREFERRED_BANK_APP_STORAGE_KEY = 'lovecheck_ui_v2_piggy_bank_app';
export const PENDING_TRANSFER_STORAGE_KEY = 'lovecheck_ui_v2_piggy_pending_transfer';
const PENDING_TRANSFER_MAX_AGE_MS = 30 * 60 * 1000;

export interface VietnamBankOption {
  bin: string;
  code: string;
  appId: string;
  shortName: string;
  name: string;
  accent: string;
}

export interface VietQrBankAppOption {
  appId: string;
  shortName: string;
  monogram: string;
  accent: string;
  androidPackage?: string;
}

export const VIETNAM_BANKS: ReadonlyArray<VietnamBankOption> = [
  { bin: '970422', code: 'MB', appId: 'mb', shortName: 'MB Bank', name: 'Ngân hàng Quân đội (MB)', accent: '#141ED2' },
  { bin: '970436', code: 'VCB', appId: 'vcb', shortName: 'Vietcombank', name: 'Ngân hàng Ngoại thương (VCB)', accent: '#00733B' },
  { bin: '970407', code: 'TCB', appId: 'tcb', shortName: 'Techcombank', name: 'Ngân hàng Kỹ thương (TCB)', accent: '#D81E27' },
  { bin: '970418', code: 'BIDV', appId: 'bidv', shortName: 'BIDV', name: 'Đầu tư và Phát triển VN (BIDV)', accent: '#006B68' },
  { bin: '970415', code: 'ICB', appId: 'icb', shortName: 'VietinBank', name: 'Ngân hàng Công thương (VietinBank)', accent: '#005AA9' },
  { bin: '970416', code: 'ACB', appId: 'acb', shortName: 'ACB', name: 'Ngân hàng Á Châu (ACB)', accent: '#0066CC' },
  { bin: '970423', code: 'TPB', appId: 'tpb', shortName: 'TPBank', name: 'Ngân hàng Tiên Phong (TPBank)', accent: '#6B2FA0' },
  { bin: '970432', code: 'VPB', appId: 'vpb', shortName: 'VPBank', name: 'Việt Nam Thịnh Vượng (VPBank)', accent: '#008C45' },
  { bin: '970441', code: 'VIB', appId: 'vib', shortName: 'VIB', name: 'Ngân hàng Quốc tế (VIB)', accent: '#0066B3' },
  { bin: '970403', code: 'STB', appId: 'stb', shortName: 'Sacombank', name: 'Sài Gòn Thương Tín (Sacombank)', accent: '#00529B' },
  { bin: '970426', code: 'MSB', appId: 'msb', shortName: 'MSB', name: 'Ngân hàng Hàng Hải (MSB)', accent: '#E31837' },
  { bin: '970448', code: 'OCB', appId: 'ocb', shortName: 'OCB', name: 'Ngân hàng Phương Đông (OCB)', accent: '#008751' },
  { bin: '970443', code: 'SHB', appId: 'shb', shortName: 'SHB', name: 'Sài Gòn - Hà Nội (SHB)', accent: '#F37021' },
  { bin: '970437', code: 'HDB', appId: 'hdb', shortName: 'HDBank', name: 'Phát triển TP.HCM (HDBank)', accent: '#D71920' },
  { bin: '970440', code: 'SEAB', appId: 'seab', shortName: 'SeABank', name: 'Đông Nam Á (SeABank)', accent: '#C8102E' },
  { bin: '970431', code: 'EIB', appId: 'eib', shortName: 'Eximbank', name: 'Xuất Nhập khẩu (Eximbank)', accent: '#0072BC' },
  { bin: '970428', code: 'NAB', appId: 'nab', shortName: 'Nam A Bank', name: 'Ngân hàng Nam Á', accent: '#005CA9' },
  { bin: '970449', code: 'LPB', appId: 'lpb', shortName: 'LPBank', name: 'Lộc Phát Việt Nam (LPBank)', accent: '#E85D04' },
  { bin: '970405', code: 'VBA', appId: 'vba', shortName: 'Agribank', name: 'Nông nghiệp & PTNT (Agribank)', accent: '#A6192E' },
  { bin: '963388', code: 'TIMO', appId: 'timo', shortName: 'Timo', name: 'Ngân hàng số Timo by BVBank', accent: '#5D2E8C' },
  { bin: '546034', code: 'CAKE', appId: 'cake', shortName: 'Cake', name: 'Ngân hàng số Cake by VPBank', accent: '#FF3B9A' },
  { bin: '970454', code: 'VCCB', appId: 'vccb', shortName: 'BVBank', name: 'Ngân hàng Bản Việt (BVBank)', accent: '#1D4ED8' },
  { bin: '970424', code: 'SHBVN', appId: 'shbvn', shortName: 'Shinhan', name: 'Ngân hàng Shinhan Việt Nam', accent: '#0046FF' },
  { bin: '970457', code: 'WVN', appId: 'wvn', shortName: 'Woori', name: 'Ngân hàng Woori Việt Nam', accent: '#0067B1' },
];

export const VIETQR_BANK_APPS: ReadonlyArray<VietQrBankAppOption> = [
  { appId: 'mb', shortName: 'MB Bank', monogram: 'MB', accent: '#141ED2', androidPackage: 'com.mbmobile' },
  { appId: 'vcb', shortName: 'Vietcombank', monogram: 'VCB', accent: '#00733B', androidPackage: 'com.VCB' },
  { appId: 'tcb', shortName: 'Techcombank', monogram: 'TCB', accent: '#D81E27', androidPackage: 'vn.com.techcombank.bb.app' },
  { appId: 'bidv', shortName: 'BIDV', monogram: 'BIDV', accent: '#006B68', androidPackage: 'com.vnpay.bidv' },
  { appId: 'icb', shortName: 'VietinBank', monogram: 'ICB', accent: '#005AA9', androidPackage: 'com.vietinbank.ipay' },
  { appId: 'acb', shortName: 'ACB', monogram: 'ACB', accent: '#0066CC', androidPackage: 'mobile.acb.com.vn' },
  { appId: 'tpb', shortName: 'TPBank', monogram: 'TPB', accent: '#6B2FA0', androidPackage: 'com.tpb.mb.gprsandroid' },
  { appId: 'vpb', shortName: 'VPBank', monogram: 'VPB', accent: '#008C45', androidPackage: 'com.vnpay.vpbankonline' },
  { appId: 'vib', shortName: 'VIB', monogram: 'VIB', accent: '#0066B3', androidPackage: 'com.vib.myvib2' },
  { appId: 'stb', shortName: 'Sacombank', monogram: 'STB', accent: '#00529B', androidPackage: 'com.sacombank.ewallet' },
  { appId: 'msb', shortName: 'MSB', monogram: 'MSB', accent: '#E31837', androidPackage: 'vn.com.msb.smartBanking' },
  { appId: 'ocb', shortName: 'OCB', monogram: 'OCB', accent: '#008751', androidPackage: 'com.ocb.omniextra' },
  { appId: 'timo', shortName: 'Timo', monogram: 'TIMO', accent: '#5D2E8C', androidPackage: 'io.lifestyle.plus' },
  { appId: 'cake', shortName: 'Cake', monogram: 'CAKE', accent: '#FF3B9A', androidPackage: 'xyz.be.cake' },
  { appId: 'momo', shortName: 'MoMo', monogram: 'MOMO', accent: '#A50064', androidPackage: 'com.mservice.momotransfer' },
  { appId: 'zalopay', shortName: 'ZaloPay', monogram: 'ZLP', accent: '#0068FF', androidPackage: 'vn.com.vng.zalopay' },
  { appId: 'viettelmoney', shortName: 'Viettel Money', monogram: 'VTM', accent: '#EE0033', androidPackage: 'com.bplus.vtpay' },
];

export interface AndroidBankNotiApp {
  packageName: string;
  label: string;
  monogram: string;
  accent: string;
}

export const ANDROID_BANK_NOTI_APPS: ReadonlyArray<AndroidBankNotiApp> = [
  { packageName: 'com.mbmobile', label: 'MB Bank', monogram: 'MB', accent: '#141ED2' },
  { packageName: 'com.VCB', label: 'VCB Digibank', monogram: 'VCB', accent: '#00733B' },
  { packageName: 'vn.com.techcombank.bb.app', label: 'Techcombank', monogram: 'TCB', accent: '#D81E27' },
  { packageName: 'com.vnpay.bidv', label: 'BIDV SmartBanking', monogram: 'BIDV', accent: '#006B68' },
  { packageName: 'com.vietinbank.ipay', label: 'VietinBank iPay', monogram: 'ICB', accent: '#005AA9' },
  { packageName: 'mobile.acb.com.vn', label: 'ACB ONE', monogram: 'ACB', accent: '#0066CC' },
  { packageName: 'com.tpb.mb.gprsandroid', label: 'TPBank Mobile', monogram: 'TPB', accent: '#6B2FA0' },
  { packageName: 'com.vnpay.vpbankonline', label: 'VPBank NEO', monogram: 'VPB', accent: '#008C45' },
  { packageName: 'com.vib.myvib2', label: 'MyVIB', monogram: 'VIB', accent: '#0066B3' },
  { packageName: 'com.sacombank.ewallet', label: 'Sacombank Pay', monogram: 'STB', accent: '#00529B' },
  { packageName: 'vn.com.msb.smartBanking', label: 'MSB mBank', monogram: 'MSB', accent: '#E31837' },
  { packageName: 'com.ocb.omniextra', label: 'OCB OMNI', monogram: 'OCB', accent: '#008751' },
  { packageName: 'io.lifestyle.plus', label: 'Timo Digital', monogram: 'TIMO', accent: '#5D2E8C' },
  { packageName: 'xyz.be.cake', label: 'Cake by VPBank', monogram: 'CAKE', accent: '#FF3B9A' },
  { packageName: 'com.mservice.momotransfer', label: 'MoMo', monogram: 'MOMO', accent: '#A50064' },
  { packageName: 'vn.com.vng.zalopay', label: 'ZaloPay', monogram: 'ZLP', accent: '#0068FF' },
  { packageName: 'com.bplus.vtpay', label: 'Viettel Money', monogram: 'VTM', accent: '#EE0033' },
];

export interface PendingBankTransfer {
  jarId: string;
  jarTitle: string;
  amount: number;
  contributor: 'me' | 'partner';
  note: string | null;
  transferRef: string;
  memo: string;
  bankName: string;
  autoSyncActive: boolean;
  openedAt: number;
}

export function stripVietnameseAccents(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

export function findBankOption(binOrCode: string | null | undefined): VietnamBankOption | null {
  const key = (binOrCode ?? '').trim().toUpperCase();
  if (!key) return null;
  return VIETNAM_BANKS.find((b) => b.bin === key || b.code.toUpperCase() === key) ?? null;
}

export function findBankAppOption(appId: string | null | undefined): VietQrBankAppOption | null {
  const key = (appId ?? '').trim().toLowerCase();
  if (!key) return null;
  return VIETQR_BANK_APPS.find((b) => b.appId === key) ?? null;
}

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

/**
 * Standard CRC-16/CCITT-FALSE (polynomial 0x1021, initial 0xFFFF) required by EMVCo VietQR.
 */
export function crc16CcittFalse(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i += 1) {
    crc ^= (input.charCodeAt(i) & 0xff) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function sanitizeVietQrMemo(raw: string, maxLen = 48): string {
  return stripVietnameseAccents(raw)
    .replace(/[^A-Za-z0-9\s\-_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Generates an EMVCo / NAPAS 247 VietQR payload string entirely offline.
 */
export function buildVietQrPayload(params: {
  bankBin: string;
  accountNumber: string;
  amount?: number | null;
  memo?: string | null;
}): string {
  const bin = params.bankBin.replace(/[^0-9]/g, '').slice(0, 6);
  const acc = params.accountNumber.replace(/[^A-Za-z0-9]/g, '').slice(0, 25);
  const amountInt = params.amount && Number.isFinite(params.amount) && params.amount > 0 ? Math.round(params.amount) : 0;
  const cleanMemo = params.memo ? sanitizeVietQrMemo(params.memo, 48) : '';

  const beneficiary = tlv('00', bin) + tlv('01', acc);
  const merchantAccount = tlv('00', 'A000000727') + tlv('01', beneficiary) + tlv('02', 'QRIBFTTA');

  let body =
    tlv('00', '01') +
    tlv('01', amountInt > 0 ? '12' : '11') +
    tlv('38', merchantAccount) +
    tlv('53', '704');

  if (amountInt > 0) {
    body += tlv('54', String(amountInt));
  }
  body += tlv('58', 'VN');

  if (cleanMemo) {
    body += tlv('62', tlv('08', cleanMemo));
  }

  const withCrcHeader = `${body}6304`;
  return `${withCrcHeader}${crc16CcittFalse(withCrcHeader)}`;
}

/**
 * Generates the official VietQR deeplink that opens a Vietnamese banking app pre-filled.
 */
export function buildVietQrDeeplink(params: {
  appId: string;
  bankCode: string;
  accountNumber: string;
  accountName?: string | null;
  amount?: number | null;
  memo?: string | null;
  returnUrl?: string;
}): string {
  const url = new URL('https://dl.vietqr.io/pay');
  const app = params.appId.trim().toLowerCase();
  const bankCode = params.bankCode.trim().toLowerCase();
  const acc = params.accountNumber.replace(/[^A-Za-z0-9]/g, '');
  url.searchParams.set('app', app);
  url.searchParams.set('ba', `${acc}@${bankCode}`);
  if (params.amount && Number.isFinite(params.amount) && params.amount > 0) {
    url.searchParams.set('am', String(Math.round(params.amount)));
  }
  const cleanMemo = params.memo ? sanitizeVietQrMemo(params.memo, 48) : '';
  if (cleanMemo) {
    url.searchParams.set('tn', cleanMemo);
  }
  const cleanName = params.accountName ? sanitizeVietQrMemo(params.accountName, 60).toUpperCase() : '';
  if (cleanName) {
    url.searchParams.set('bn', cleanName);
  }
  url.searchParams.set('url', params.returnUrl || 'https://couple.io.vn/app/piggy-bank');
  return url.toString();
}

export function generateShortNonce(): string {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const buf = new Uint8Array(2);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf);
  } else {
    buf[0] = Math.floor(Math.random() * 255);
    buf[1] = Math.floor(Math.random() * 255);
  }
  return alphabet[buf[0] % alphabet.length] + alphabet[buf[1] % alphabet.length];
}

export function buildPiggyTransferMemo(params: {
  prefix: string;
  jarCode: string;
  memberTag: 'A' | 'B';
  nonce?: string;
  note?: string | null;
}): { memo: string; transferRef: string } {
  const prefix = sanitizeVietQrMemo(params.prefix || 'HEO', 10).replace(/\s+/g, '').toUpperCase() || 'HEO';
  const jarCode = sanitizeVietQrMemo(params.jarCode || 'H1', 10).replace(/\s+/g, '').toUpperCase() || 'H1';
  const nonce = (params.nonce || generateShortNonce()).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 2) || '9K';
  const tagToken = `${params.memberTag}${nonce}`;
  const transferRef = `${jarCode}-${tagToken}`;
  const base = `${prefix} ${jarCode} ${tagToken}`;
  const cleanNote = params.note ? sanitizeVietQrMemo(params.note, Math.max(0, 48 - base.length - 1)) : '';
  const memo = cleanNote ? `${base} ${cleanNote}` : base;
  return { memo, transferRef };
}

export function renderVietQrSvg(payload: string): string {
  return renderQrSvg(payload, {
    ecc: 'M',
    border: 2,
    pixelSize: 6,
    whiteColor: '#ffffff',
    blackColor: '#141418',
  });
}

/**
 * Renders a crisp shareable VietQR PNG card offline on Canvas and triggers download.
 */
export function buildVietQrCardDataUrl(params: {
  payload: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  amount: number;
  memo: string;
  jarTitle: string;
}): string | null {
  try {
    const qr = encodeQr(params.payload, { ecc: 'M', border: 2 });
    const canvas = document.createElement('canvas');
    const width = 720;
    const height = 960;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Background card
    ctx.fillStyle = '#fff9fb';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#e11d5d';
    ctx.fillRect(0, 0, width, 12);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#1b1620';
    ctx.font = '700 32px "Be Vietnam Pro", sans-serif';
    ctx.fillText(`Ống heo: ${params.jarTitle.slice(0, 28)}`, width / 2, 74);

    ctx.fillStyle = '#e11d5d';
    ctx.font = '700 42px "Be Vietnam Pro", sans-serif';
    ctx.fillText(`${Math.round(params.amount).toLocaleString('vi-VN')} ₫`, width / 2, 132);

    // Draw QR matrix centered
    const qrBox = 470;
    const qrX = (width - qrBox) / 2;
    const qrY = 168;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(qrX - 18, qrY - 18, qrBox + 36, qrBox + 36);
    ctx.strokeStyle = '#e7dbe0';
    ctx.lineWidth = 3;
    ctx.strokeRect(qrX - 18, qrY - 18, qrBox + 36, qrBox + 36);

    const cellSize = qrBox / qr.size;
    ctx.fillStyle = '#141418';
    for (let r = 0; r < qr.size; r += 1) {
      for (let c = 0; c < qr.size; c += 1) {
        if (qr.data[r]?.[c]) {
          ctx.fillRect(
            Math.floor(qrX + c * cellSize),
            Math.floor(qrY + r * cellSize),
            Math.ceil(cellSize),
            Math.ceil(cellSize),
          );
        }
      }
    }

    ctx.fillStyle = '#1b1620';
    ctx.font = '700 26px "Be Vietnam Pro", sans-serif';
    ctx.fillText(`${params.bankName} · ${params.accountNumber}`, width / 2, 706);

    if (params.accountName) {
      ctx.fillStyle = '#534756';
      ctx.font = '600 22px "Be Vietnam Pro", sans-serif';
      ctx.fillText(params.accountName, width / 2, 744);
    }

    ctx.fillStyle = '#6c5f70';
    ctx.font = '600 20px "Be Vietnam Pro", sans-serif';
    ctx.fillText(`Nội dung: ${params.memo}`, width / 2, 796);

    ctx.fillStyle = '#9a8b9d';
    ctx.font = '500 18px "Be Vietnam Pro", sans-serif';
    ctx.fillText('Quét bằng app ngân hàng hỗ trợ VietQR · Check IN Love', width / 2, 896);

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export function getPreferredBankAppId(): string {
  try {
    const saved = localStorage.getItem(PREFERRED_BANK_APP_STORAGE_KEY)?.trim().toLowerCase();
    if (saved && findBankAppOption(saved)) return saved;
  } catch {
    // Ignore storage errors
  }
  return 'mb';
}

export function savePreferredBankAppId(appId: string): void {
  try {
    localStorage.setItem(PREFERRED_BANK_APP_STORAGE_KEY, appId.trim().toLowerCase());
  } catch {
    // Ignore storage errors
  }
}

function isAndroidNativeWrapper(): boolean {
  const win = window as unknown as { LoveCheckAndroid?: unknown };
  return Boolean(win.LoveCheckAndroid) || /LoveCheckAndroidWrapper/i.test(navigator.userAgent);
}

/**
 * Safely opens a VietQR banking deeplink (`https://dl.vietqr.io/pay?...`).
 * On Android native wrapper we omit target="_blank" so WebView shouldOverrideUrlLoading
 * routes directly to Intent.ACTION_VIEW while keeping Check IN Love open.
 */
export function openBankTransferLink(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'dl.vietqr.io') {
    return false;
  }

  const anchor = document.createElement('a');
  anchor.href = parsed.toString();
  anchor.rel = 'noopener noreferrer';
  if (!isAndroidNativeWrapper()) {
    anchor.target = '_blank';
  }
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  return true;
}

export function savePendingBankTransfer(transfer: PendingBankTransfer): void {
  try {
    sessionStorage.setItem(PENDING_TRANSFER_STORAGE_KEY, JSON.stringify(transfer));
  } catch {
    // Ignore storage errors
  }
}

export function readPendingBankTransfer(): PendingBankTransfer | null {
  try {
    const raw = sessionStorage.getItem(PENDING_TRANSFER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingBankTransfer>;
    if (
      !parsed ||
      typeof parsed.jarId !== 'string' ||
      typeof parsed.jarTitle !== 'string' ||
      typeof parsed.amount !== 'number' ||
      !Number.isFinite(parsed.amount) ||
      parsed.amount < 1000 ||
      typeof parsed.transferRef !== 'string' ||
      typeof parsed.openedAt !== 'number'
    ) {
      sessionStorage.removeItem(PENDING_TRANSFER_STORAGE_KEY);
      return null;
    }
    if (Date.now() - parsed.openedAt > PENDING_TRANSFER_MAX_AGE_MS) {
      sessionStorage.removeItem(PENDING_TRANSFER_STORAGE_KEY);
      return null;
    }
    return {
      jarId: parsed.jarId,
      jarTitle: parsed.jarTitle,
      amount: parsed.amount,
      contributor: parsed.contributor === 'partner' ? 'partner' : 'me',
      note: typeof parsed.note === 'string' ? parsed.note : null,
      transferRef: parsed.transferRef,
      memo: typeof parsed.memo === 'string' ? parsed.memo : parsed.transferRef,
      bankName: typeof parsed.bankName === 'string' ? parsed.bankName : 'Ngân hàng',
      autoSyncActive: Boolean(parsed.autoSyncActive),
      openedAt: parsed.openedAt,
    };
  } catch {
    return null;
  }
}

export function clearPendingBankTransfer(): void {
  try {
    sessionStorage.removeItem(PENDING_TRANSFER_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
