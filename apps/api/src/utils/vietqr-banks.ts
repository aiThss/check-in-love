export interface VietnamBankMeta {
  bin: string;
  code: string;
  appId: string;
  shortName: string;
  name: string;
}

export const VIETNAM_BANKS: ReadonlyArray<VietnamBankMeta> = [
  { bin: '970422', code: 'MB', appId: 'mb', shortName: 'MB Bank', name: 'Ngân hàng Quân đội (MB)' },
  { bin: '970436', code: 'VCB', appId: 'vcb', shortName: 'Vietcombank', name: 'Ngân hàng Ngoại thương (VCB)' },
  { bin: '970407', code: 'TCB', appId: 'tcb', shortName: 'Techcombank', name: 'Ngân hàng Kỹ thương (TCB)' },
  { bin: '970418', code: 'BIDV', appId: 'bidv', shortName: 'BIDV', name: 'Đầu tư và Phát triển VN (BIDV)' },
  { bin: '970415', code: 'ICB', appId: 'icb', shortName: 'VietinBank', name: 'Ngân hàng Công thương (VietinBank)' },
  { bin: '970416', code: 'ACB', appId: 'acb', shortName: 'ACB', name: 'Ngân hàng Á Châu (ACB)' },
  { bin: '970423', code: 'TPB', appId: 'tpb', shortName: 'TPBank', name: 'Ngân hàng Tiên Phong (TPBank)' },
  { bin: '970432', code: 'VPB', appId: 'vpb', shortName: 'VPBank', name: 'Việt Nam Thịnh Vượng (VPBank)' },
  { bin: '970441', code: 'VIB', appId: 'vib', shortName: 'VIB', name: 'Ngân hàng Quốc tế (VIB)' },
  { bin: '970403', code: 'STB', appId: 'stb', shortName: 'Sacombank', name: 'Sài Gòn Thương Tín (Sacombank)' },
  { bin: '970426', code: 'MSB', appId: 'msb', shortName: 'MSB', name: 'Ngân hàng Hàng Hải (MSB)' },
  { bin: '970448', code: 'OCB', appId: 'ocb', shortName: 'OCB', name: 'Ngân hàng Phương Đông (OCB)' },
  { bin: '970443', code: 'SHB', appId: 'shb', shortName: 'SHB', name: 'Sài Gòn - Hà Nội (SHB)' },
  { bin: '970437', code: 'HDB', appId: 'hdb', shortName: 'HDBank', name: 'Phát triển TP.HCM (HDBank)' },
  { bin: '970440', code: 'SEAB', appId: 'seab', shortName: 'SeABank', name: 'Đông Nam Á (SeABank)' },
  { bin: '970431', code: 'EIB', appId: 'eib', shortName: 'Eximbank', name: 'Xuất Nhập khẩu (Eximbank)' },
  { bin: '970428', code: 'NAB', appId: 'nab', shortName: 'Nam A Bank', name: 'Ngân hàng Nam Á (Nam A Bank)' },
  { bin: '970449', code: 'LPB', appId: 'lpb', shortName: 'LPBank', name: 'Lộc Phát Việt Nam (LPBank)' },
  { bin: '970405', code: 'VBA', appId: 'vba', shortName: 'Agribank', name: 'Nông nghiệp & PTNT (Agribank)' },
  { bin: '963388', code: 'TIMO', appId: 'timo', shortName: 'Timo', name: 'Ngân hàng số Timo by BVBank' },
  { bin: '546034', code: 'CAKE', appId: 'cake', shortName: 'Cake', name: 'Ngân hàng số Cake by VPBank' },
  { bin: '546035', code: 'UBANK', appId: 'ubank', shortName: 'Ubank', name: 'Ngân hàng số Ubank by VPBank' },
  { bin: '970454', code: 'VCCB', appId: 'vccb', shortName: 'BVBank', name: 'Ngân hàng Bản Việt (BVBank)' },
  { bin: '970424', code: 'SHBVN', appId: 'shbvn', shortName: 'Shinhan', name: 'Ngân hàng Shinhan Việt Nam' },
  { bin: '970457', code: 'WVN', appId: 'wvn', shortName: 'Woori', name: 'Ngân hàng Woori Việt Nam' },
  { bin: '970414', code: 'OCEANBANK', appId: 'oceanbank', shortName: 'MBV / OceanBank', name: 'Ngân hàng MBV (OceanBank)' },
  { bin: '970409', code: 'BAB', appId: 'bab', shortName: 'Bac A Bank', name: 'Ngân hàng Bắc Á' },
  { bin: '970412', code: 'PVCB', appId: 'pvcb', shortName: 'PVcomBank', name: 'Đại Chúng Việt Nam (PVcomBank)' },
  { bin: '970438', code: 'BVB', appId: 'bvb', shortName: 'BaoViet Bank', name: 'Ngân hàng Bảo Việt' },
  { bin: '970427', code: 'VAB', appId: 'vab', shortName: 'VietABank', name: 'Ngân hàng Việt Á' },
];

const BANK_BY_BIN = new Map(VIETNAM_BANKS.map((b) => [b.bin, b]));
const BANK_BY_CODE = new Map(VIETNAM_BANKS.map((b) => [b.code.toUpperCase(), b]));

export function findVietnamBank(binOrCode: string | null | undefined): VietnamBankMeta | null {
  const key = (binOrCode ?? '').trim().toUpperCase();
  if (!key) return null;
  return BANK_BY_BIN.get(key) ?? BANK_BY_CODE.get(key) ?? null;
}

export function stripVietnameseAccents(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

export function normalizeBankAccountNumber(raw: string | null | undefined): string {
  return (raw ?? '')
    .trim()
    .replace(/[\s.-]+/g, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 25);
}

export function normalizeBankAccountName(raw: string | null | undefined): string {
  return stripVietnameseAccents(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

export function normalizeTransferPrefix(raw: string | null | undefined): string {
  const cleaned = stripVietnameseAccents(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10);
  return cleaned.length >= 2 ? cleaned : 'HEO';
}

export function normalizeJarCode(raw: string | null | undefined): string | null {
  const cleaned = stripVietnameseAccents(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10);
  return cleaned.length >= 1 ? cleaned : null;
}

export function validateBankAccountInput(input: {
  bankBin?: string | null;
  bankCode?: string | null;
  bankName?: string | null;
  accountNumber?: string | null;
  accountName?: string | null;
} | null | undefined): {
  account: {
    bankBin: string;
    bankCode: string;
    bankName: string;
    accountNumber: string;
    accountName: string;
  } | null;
  error?: string;
} {
  if (!input) return { account: null };
  const rawAcc = normalizeBankAccountNumber(input.accountNumber);
  const rawBin = (input.bankBin ?? '').trim();
  const rawCode = (input.bankCode ?? '').trim().toUpperCase();
  if (!rawAcc && !rawBin && !rawCode) {
    return { account: null };
  }

  const matched = findVietnamBank(rawBin) ?? findVietnamBank(rawCode);
  const bankBin = matched?.bin ?? (/^\d{6}$/.test(rawBin) ? rawBin : '');
  const bankCode = matched?.code ?? rawCode.replace(/[^A-Z0-9]/g, '').slice(0, 16);
  const bankName = (input.bankName ?? '').trim().slice(0, 60) || matched?.shortName || bankCode;

  if (!bankBin || !bankCode) {
    return { account: null, error: 'Chọn ngân hàng nhận quỹ hợp lệ nhé' };
  }
  if (rawAcc.length < 4 || rawAcc.length > 25) {
    return { account: null, error: 'Số tài khoản ngân hàng cần từ 4 đến 25 ký tự' };
  }
  const accountName = normalizeBankAccountName(input.accountName);
  return {
    account: {
      bankBin,
      bankCode,
      bankName,
      accountNumber: rawAcc,
      accountName,
    },
  };
}
