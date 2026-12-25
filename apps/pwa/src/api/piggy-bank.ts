import { apiFetch } from './client';
import { isMockPreviewMode } from '../dev/mock-data';

export type PiggyContributionSource = 'manual' | 'vietqr' | 'webhook' | 'android_noti' | 'momo';

export interface PiggyBankAccountDto {
  bankBin: string;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
}

export interface PiggyBankSettingsDto {
  bankAccount: PiggyBankAccountDto | null;
  transferPrefix: string;
  strictPrefix: boolean;
  defaultJarId: string | null;
  myMemberTag: 'A' | 'B';
  partnerMemberTag: 'A' | 'B';
  mySenderHints: string[];
  partnerSenderHints: string[];
  webhookEnabled: boolean;
  webhookUrl: string | null;
  webhookSecret: string | null;
  androidNotiEnabled: boolean;
}

export interface PiggySyncEventDto {
  id: string;
  provider: 'sepay' | 'casso' | 'generic' | 'android_noti';
  amount: number | null;
  memoPreview: string | null;
  status:
    | 'credited'
    | 'merged'
    | 'duplicate'
    | 'ignored_no_prefix'
    | 'ignored_outgoing'
    | 'ignored_no_jar';
  jarId: string | null;
  contributionId: string | null;
  createdAt: string;
}

export interface PiggyContributionDto {
  id: string;
  jarId: string;
  userId: string;
  contributorRole: 'me' | 'partner';
  contributorName: string;
  amount: number;
  note: string | null;
  source?: PiggyContributionSource;
  transferRef?: string | null;
  gateway?: string | null;
  createdAt: string;
}

export interface PiggyJarDto {
  id: string;
  coupleId: string;
  createdBy: string;
  title: string;
  emoji: string;
  jarCode: string;
  targetAmount: number | null;
  countdownId: string | null;
  note: string | null;
  bankAccountOverride?: PiggyBankAccountDto | null;
  mySaved: number;
  partnerSaved: number;
  totalSaved: number;
  percent: number | null;
  isCompleted: boolean;
  lastContribution: PiggyContributionDto | null;
  recentContributions: PiggyContributionDto[];
  createdAt: string;
  updatedAt: string;
}

export interface PiggyExpenseDto {
  id: string;
  coupleId: string;
  paidBy: string;
  payerRole: 'me' | 'partner';
  payerName: string;
  title: string;
  venueId: string | null;
  venueName: string | null;
  amount: number;
  mode: 'treat' | 'split';
  expenseDate: string;
  note: string | null;
  createdBy: string;
  createdAt: string;
}

export interface PiggyBankSummaryDto {
  totalSaved: number;
  myTotalSaved: number;
  partnerTotalSaved: number;
  jarCount: number;
  completedJarCount: number;
  myTreatCount: number;
  partnerTreatCount: number;
  splitBalanceForMe: number;
  expenseCount: number;
}

export interface PiggyBankResponse {
  jars: PiggyJarDto[];
  expenses: PiggyExpenseDto[];
  summary: PiggyBankSummaryDto;
  settings?: PiggyBankSettingsDto;
  recentSyncEvents?: PiggySyncEventDto[];
}

export interface CreatePiggyJarPayload {
  title: string;
  emoji?: string;
  targetAmount: number | null;
  countdownId?: string | null;
  note?: string | null;
  jarCode?: string | null;
  bankAccountOverride?: PiggyBankAccountDto | null;
}

export interface UpdatePiggyJarPayload {
  title?: string;
  emoji?: string;
  targetAmount?: number | null;
  note?: string | null;
  jarCode?: string | null;
  bankAccountOverride?: PiggyBankAccountDto | null;
}

export interface UpdatePiggySettingsPayload {
  bankAccount?: PiggyBankAccountDto | null;
  transferPrefix?: string;
  strictPrefix?: boolean;
  defaultJarId?: string | null;
  mySenderHints?: string[];
  partnerSenderHints?: string[];
  webhookEnabled?: boolean;
  webhookSecret?: string | null;
  androidNotiEnabled?: boolean;
}

export interface CreatePiggyContributionPayload {
  amount: number;
  contributor?: 'me' | 'partner';
  note?: string | null;
  source?: PiggyContributionSource;
  transferRef?: string | null;
}

export interface UpdatePiggyContributionPayload {
  contributor?: 'me' | 'partner';
  targetJarId?: string;
  note?: string | null;
}

export interface TestPiggyAutoSyncResponse {
  parsed: {
    isIncoming: boolean;
    isOtpOrNoise: boolean;
    amount: number | null;
    memo: string;
    senderName: string | null;
  };
  result: {
    status: PiggySyncEventDto['status'];
    amount: number | null;
    jarId: string | null;
    jarTitle: string | null;
    contributionId: string | null;
    contributorUserId: string | null;
    contributorName: string | null;
    transferRef: string | null;
    reason: string;
  };
}

export interface CreatePiggyExpensePayload {
  title: string;
  amount: number;
  mode: 'treat' | 'split';
  payer?: 'me' | 'partner';
  venueId?: string | null;
  venueName?: string | null;
  expenseDate?: string;
  note?: string | null;
}

export const DEFAULT_PIGGY_SETTINGS: PiggyBankSettingsDto = {
  bankAccount: null,
  transferPrefix: 'HEO',
  strictPrefix: true,
  defaultJarId: null,
  myMemberTag: 'A',
  partnerMemberTag: 'B',
  mySenderHints: [],
  partnerSenderHints: [],
  webhookEnabled: false,
  webhookUrl: null,
  webhookSecret: null,
  androidNotiEnabled: false,
};

let mockJars: PiggyJarDto[] = [];
let mockExpenses: PiggyExpenseDto[] = [];
let mockSettings: PiggyBankSettingsDto = {
  ...DEFAULT_PIGGY_SETTINGS,
  webhookUrl: 'https://api.couple.io.vn/api/webhooks/piggy/mocktoken1234567890',
  webhookSecret: 'mocksecret1234',
};

function buildMockSummary(): PiggyBankSummaryDto {
  const myTotalSaved = mockJars.reduce((s, j) => s + j.mySaved, 0);
  const partnerTotalSaved = mockJars.reduce((s, j) => s + j.partnerSaved, 0);
  let myTreatCount = 0;
  let partnerTreatCount = 0;
  let splitBalanceForMe = 0;
  for (const ex of mockExpenses) {
    if (ex.mode === 'treat') {
      if (ex.payerRole === 'me') myTreatCount += 1;
      else partnerTreatCount += 1;
    } else {
      splitBalanceForMe += ex.payerRole === 'me' ? ex.amount / 2 : -ex.amount / 2;
    }
  }
  return {
    totalSaved: myTotalSaved + partnerTotalSaved,
    myTotalSaved,
    partnerTotalSaved,
    jarCount: mockJars.length,
    completedJarCount: mockJars.filter((j) => j.isCompleted).length,
    myTreatCount,
    partnerTreatCount,
    splitBalanceForMe: Math.round(splitBalanceForMe),
    expenseCount: mockExpenses.length,
  };
}

export async function getPiggyBank(): Promise<PiggyBankResponse> {
  if (isMockPreviewMode()) {
    return {
      jars: [...mockJars],
      expenses: [...mockExpenses],
      summary: buildMockSummary(),
      settings: { ...mockSettings },
      recentSyncEvents: [],
    };
  }
  return apiFetch<PiggyBankResponse>('/piggy-bank');
}

export async function updatePiggySettings(payload: UpdatePiggySettingsPayload): Promise<PiggyBankSettingsDto> {
  if (isMockPreviewMode()) {
    mockSettings = {
      ...mockSettings,
      ...(payload.bankAccount !== undefined ? { bankAccount: payload.bankAccount } : {}),
      ...(payload.transferPrefix !== undefined ? { transferPrefix: payload.transferPrefix || 'HEO' } : {}),
      ...(payload.strictPrefix !== undefined ? { strictPrefix: payload.strictPrefix } : {}),
      ...(payload.defaultJarId !== undefined ? { defaultJarId: payload.defaultJarId } : {}),
      ...(payload.mySenderHints !== undefined ? { mySenderHints: payload.mySenderHints } : {}),
      ...(payload.partnerSenderHints !== undefined ? { partnerSenderHints: payload.partnerSenderHints } : {}),
      ...(payload.webhookEnabled !== undefined ? { webhookEnabled: payload.webhookEnabled } : {}),
      ...(payload.webhookSecret !== undefined ? { webhookSecret: payload.webhookSecret } : {}),
      ...(payload.androidNotiEnabled !== undefined ? { androidNotiEnabled: payload.androidNotiEnabled } : {}),
    };
    return { ...mockSettings };
  }
  const res = await apiFetch<{ settings: PiggyBankSettingsDto }>('/piggy-bank/settings', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return res.settings;
}

export async function rotatePiggyWebhook(): Promise<PiggyBankSettingsDto> {
  if (isMockPreviewMode()) {
    mockSettings = {
      ...mockSettings,
      webhookUrl: `https://api.couple.io.vn/api/webhooks/piggy/mock-${Date.now()}`,
      webhookSecret: `sec-${Date.now().toString(36)}`,
    };
    return { ...mockSettings };
  }
  const res = await apiFetch<{ settings: PiggyBankSettingsDto }>('/piggy-bank/settings/rotate-webhook', {
    method: 'POST',
  });
  return res.settings;
}

export async function testPiggyAutoSync(payload: {
  rawText: string;
  gateway?: string;
  apply?: boolean;
}): Promise<TestPiggyAutoSyncResponse> {
  if (isMockPreviewMode()) {
    return {
      parsed: { isIncoming: true, isOtpOrNoise: false, amount: 100_000, memo: payload.rawText, senderName: null },
      result: {
        status: 'credited',
        amount: 100_000,
        jarId: mockJars[0]?.id ?? null,
        jarTitle: mockJars[0]?.title ?? 'Ống heo mẫu',
        contributionId: null,
        contributorUserId: 'me',
        contributorName: 'Bạn',
        transferRef: null,
        reason: 'Bản xem trước mẫu (mock)',
      },
    };
  }
  return apiFetch<TestPiggyAutoSyncResponse>('/piggy-bank/auto-sync/test', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createPiggyJar(payload: CreatePiggyJarPayload): Promise<PiggyJarDto> {
  if (isMockPreviewMode()) {
    const now = new Date().toISOString();
    const jar: PiggyJarDto = {
      id: `mock-jar-${Date.now()}`,
      coupleId: 'mock-couple',
      createdBy: 'me',
      title: payload.title,
      emoji: payload.emoji || '🐷',
      jarCode: payload.jarCode || `H${mockJars.length + 1}`,
      targetAmount: payload.targetAmount,
      countdownId: payload.countdownId ?? null,
      note: payload.note ?? null,
      bankAccountOverride: payload.bankAccountOverride ?? null,
      mySaved: 0,
      partnerSaved: 0,
      totalSaved: 0,
      percent: payload.targetAmount ? 0 : null,
      isCompleted: false,
      lastContribution: null,
      recentContributions: [],
      createdAt: now,
      updatedAt: now,
    };
    mockJars = [jar, ...mockJars];
    return jar;
  }
  const res = await apiFetch<{ jar: PiggyJarDto }>('/piggy-bank/jars', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.jar;
}

export async function updatePiggyJar(
  jarId: string,
  payload: UpdatePiggyJarPayload,
): Promise<PiggyJarDto> {
  if (isMockPreviewMode()) {
    const target = mockJars.find((j) => j.id === jarId);
    if (!target) throw new Error('Không tìm thấy ống heo');
    if (payload.title !== undefined) target.title = payload.title;
    if (payload.emoji !== undefined) target.emoji = payload.emoji;
    if (payload.targetAmount !== undefined) target.targetAmount = payload.targetAmount;
    if (payload.note !== undefined) target.note = payload.note;
    if (payload.jarCode !== undefined && payload.jarCode) target.jarCode = payload.jarCode;
    if (payload.bankAccountOverride !== undefined) target.bankAccountOverride = payload.bankAccountOverride;
    target.percent =
      target.targetAmount !== null
        ? Math.min(100, Math.round((target.totalSaved / Math.max(1, target.targetAmount)) * 100))
        : null;
    target.isCompleted = target.targetAmount !== null && target.totalSaved >= target.targetAmount;
    target.updatedAt = new Date().toISOString();
    return { ...target };
  }
  const res = await apiFetch<{ jar: PiggyJarDto }>(`/piggy-bank/jars/${encodeURIComponent(jarId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return res.jar;
}

export async function addPiggyContribution(
  jarId: string,
  payload: CreatePiggyContributionPayload,
): Promise<PiggyJarDto> {
  if (isMockPreviewMode()) {
    const target = mockJars.find((j) => j.id === jarId);
    if (!target) throw new Error('Không tìm thấy ống heo');
    const now = new Date().toISOString();
    const role = payload.contributor === 'partner' ? 'partner' : 'me';
    const contrib: PiggyContributionDto = {
      id: `mock-contrib-${Date.now()}`,
      jarId,
      userId: role,
      contributorRole: role,
      contributorName: role === 'me' ? 'Bạn' : 'Người ấy',
      amount: payload.amount,
      note: payload.note ?? null,
      source: payload.source ?? 'manual',
      transferRef: payload.transferRef ?? null,
      createdAt: now,
    };
    if (role === 'me') target.mySaved += payload.amount;
    else target.partnerSaved += payload.amount;
    target.totalSaved = target.mySaved + target.partnerSaved;
    target.percent =
      target.targetAmount !== null
        ? Math.min(100, Math.round((target.totalSaved / Math.max(1, target.targetAmount)) * 100))
        : null;
    target.isCompleted = target.targetAmount !== null && target.totalSaved >= target.targetAmount;
    target.lastContribution = contrib;
    target.recentContributions = [contrib, ...target.recentContributions].slice(0, 10);
    target.updatedAt = now;
    return { ...target };
  }
  const res = await apiFetch<{ jar: PiggyJarDto }>(
    `/piggy-bank/jars/${encodeURIComponent(jarId)}/contributions`,
    { method: 'POST', body: JSON.stringify(payload) },
  );
  return res.jar;
}

export async function updatePiggyContribution(
  jarId: string,
  contributionId: string,
  payload: UpdatePiggyContributionPayload,
): Promise<PiggyJarDto> {
  if (isMockPreviewMode()) {
    const target = mockJars.find((j) => j.id === jarId);
    if (!target) throw new Error('Không tìm thấy ống heo');
    const item = target.recentContributions.find((c) => c.id === contributionId);
    if (item && payload.contributor && payload.contributor !== item.contributorRole) {
      if (item.contributorRole === 'me') {
        target.mySaved = Math.max(0, target.mySaved - item.amount);
        target.partnerSaved += item.amount;
      } else {
        target.partnerSaved = Math.max(0, target.partnerSaved - item.amount);
        target.mySaved += item.amount;
      }
      item.contributorRole = payload.contributor;
      item.contributorName = payload.contributor === 'me' ? 'Bạn' : 'Người ấy';
    }
    return { ...target };
  }
  const res = await apiFetch<{ jar: PiggyJarDto }>(
    `/piggy-bank/jars/${encodeURIComponent(jarId)}/contributions/${encodeURIComponent(contributionId)}`,
    { method: 'PATCH', body: JSON.stringify(payload) },
  );
  return res.jar;
}

export async function deletePiggyContribution(
  jarId: string,
  contributionId: string,
): Promise<PiggyJarDto> {
  if (isMockPreviewMode()) {
    const target = mockJars.find((j) => j.id === jarId);
    if (!target) throw new Error('Không tìm thấy ống heo');
    const removed = target.recentContributions.find((c) => c.id === contributionId);
    target.recentContributions = target.recentContributions.filter((c) => c.id !== contributionId);
    if (removed) {
      if (removed.contributorRole === 'me') target.mySaved = Math.max(0, target.mySaved - removed.amount);
      else target.partnerSaved = Math.max(0, target.partnerSaved - removed.amount);
    }
    target.totalSaved = target.mySaved + target.partnerSaved;
    target.percent =
      target.targetAmount !== null
        ? Math.min(100, Math.round((target.totalSaved / Math.max(1, target.targetAmount)) * 100))
        : null;
    target.isCompleted = target.targetAmount !== null && target.totalSaved >= target.targetAmount;
    target.lastContribution = target.recentContributions[0] ?? null;
    target.updatedAt = new Date().toISOString();
    return { ...target };
  }
  const res = await apiFetch<{ jar: PiggyJarDto }>(
    `/piggy-bank/jars/${encodeURIComponent(jarId)}/contributions/${encodeURIComponent(contributionId)}`,
    { method: 'DELETE' },
  );
  return res.jar;
}

export async function deletePiggyJar(jarId: string): Promise<void> {
  if (isMockPreviewMode()) {
    mockJars = mockJars.filter((j) => j.id !== jarId);
    return;
  }
  await apiFetch<{ ok: boolean }>(`/piggy-bank/jars/${encodeURIComponent(jarId)}`, { method: 'DELETE' });
}

export async function createPiggyExpense(payload: CreatePiggyExpensePayload): Promise<PiggyExpenseDto> {
  if (isMockPreviewMode()) {
    const now = new Date().toISOString();
    const role = payload.payer === 'partner' ? 'partner' : 'me';
    const ex: PiggyExpenseDto = {
      id: `mock-exp-${Date.now()}`,
      coupleId: 'mock-couple',
      paidBy: role,
      payerRole: role,
      payerName: role === 'me' ? 'Bạn' : 'Người ấy',
      title: payload.title,
      venueId: payload.venueId ?? null,
      venueName: payload.venueName ?? null,
      amount: payload.amount,
      mode: payload.mode,
      expenseDate: payload.expenseDate || now.slice(0, 10),
      note: payload.note ?? null,
      createdBy: 'me',
      createdAt: now,
    };
    mockExpenses = [ex, ...mockExpenses];
    return ex;
  }
  const res = await apiFetch<{ expense: PiggyExpenseDto }>('/piggy-bank/expenses', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.expense;
}

export async function deletePiggyExpense(expenseId: string): Promise<void> {
  if (isMockPreviewMode()) {
    mockExpenses = mockExpenses.filter((e) => e.id !== expenseId);
    return;
  }
  await apiFetch<{ ok: boolean }>(`/piggy-bank/expenses/${encodeURIComponent(expenseId)}`, {
    method: 'DELETE',
  });
}
