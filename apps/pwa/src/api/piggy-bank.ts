import { apiFetch } from './client';
import { isMockPreviewMode } from '../dev/mock-data';

export interface PiggyContributionDto {
  id: string;
  jarId: string;
  userId: string;
  contributorRole: 'me' | 'partner';
  contributorName: string;
  amount: number;
  note: string | null;
  createdAt: string;
}

export interface PiggyJarDto {
  id: string;
  coupleId: string;
  createdBy: string;
  title: string;
  emoji: string;
  targetAmount: number;
  countdownId: string | null;
  note: string | null;
  mySaved: number;
  partnerSaved: number;
  totalSaved: number;
  percent: number;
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
}

export interface CreatePiggyJarPayload {
  title: string;
  emoji?: string;
  targetAmount: number;
  countdownId?: string | null;
  note?: string | null;
}

export interface CreatePiggyContributionPayload {
  amount: number;
  contributor?: 'me' | 'partner';
  note?: string | null;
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

let mockJars: PiggyJarDto[] = [];
let mockExpenses: PiggyExpenseDto[] = [];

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
    return { jars: [...mockJars], expenses: [...mockExpenses], summary: buildMockSummary() };
  }
  return apiFetch<PiggyBankResponse>('/piggy-bank');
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
      targetAmount: payload.targetAmount,
      countdownId: payload.countdownId ?? null,
      note: payload.note ?? null,
      mySaved: 0,
      partnerSaved: 0,
      totalSaved: 0,
      percent: 0,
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
      createdAt: now,
    };
    if (role === 'me') target.mySaved += payload.amount;
    else target.partnerSaved += payload.amount;
    target.totalSaved = target.mySaved + target.partnerSaved;
    target.percent = Math.min(100, Math.round((target.totalSaved / Math.max(1, target.targetAmount)) * 100));
    target.isCompleted = target.totalSaved >= target.targetAmount;
    target.lastContribution = contrib;
    target.recentContributions = [contrib, ...target.recentContributions].slice(0, 8);
    target.updatedAt = now;
    return { ...target };
  }
  const res = await apiFetch<{ jar: PiggyJarDto }>(
    `/piggy-bank/jars/${encodeURIComponent(jarId)}/contributions`,
    { method: 'POST', body: JSON.stringify(payload) },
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
