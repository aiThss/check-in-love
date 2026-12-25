// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PiggyBankResponse } from '../api/piggy-bank';

const mocks = vi.hoisted(() => ({
  getPiggyBank: vi.fn(),
  createPiggyJar: vi.fn(),
  updatePiggyJar: vi.fn(),
  updatePiggySettings: vi.fn(),
  rotatePiggyWebhook: vi.fn(),
  testPiggyAutoSync: vi.fn(),
  addPiggyContribution: vi.fn(),
  updatePiggyContribution: vi.fn(),
  deletePiggyContribution: vi.fn(),
  deletePiggyJar: vi.fn(),
  createPiggyExpense: vi.fn(),
  deletePiggyExpense: vi.fn(),
  listCountdowns: vi.fn().mockResolvedValue({ countdowns: [], nextUpcoming: null }),
  navigate: vi.fn(),
}));

vi.mock('../router', () => ({
  navigate: mocks.navigate,
  openHistoryLayer: () => 'layer-1',
  closeHistoryLayer: vi.fn(),
}));
vi.mock('../store/index', () => ({
  store: {
    get: () => ({
      user: { id: 'u1', displayName: 'Đức Thiện', partnerName: 'Thúy Hà' },
      couple: { id: 'c1', streak: 12 },
    }),
    isAuthenticated: () => true,
  },
}));
vi.mock('../api/piggy-bank', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/piggy-bank')>();
  return {
    ...actual,
    getPiggyBank: mocks.getPiggyBank,
    createPiggyJar: mocks.createPiggyJar,
    updatePiggyJar: mocks.updatePiggyJar,
    updatePiggySettings: mocks.updatePiggySettings,
    rotatePiggyWebhook: mocks.rotatePiggyWebhook,
    testPiggyAutoSync: mocks.testPiggyAutoSync,
    addPiggyContribution: mocks.addPiggyContribution,
    updatePiggyContribution: mocks.updatePiggyContribution,
    deletePiggyContribution: mocks.deletePiggyContribution,
    deletePiggyJar: mocks.deletePiggyJar,
    createPiggyExpense: mocks.createPiggyExpense,
    deletePiggyExpense: mocks.deletePiggyExpense,
  };
});
vi.mock('../api/countdowns', () => ({ listCountdowns: mocks.listCountdowns }));
vi.mock('../components/toast', () => ({ showToast: vi.fn() }));

const sampleData: PiggyBankResponse = {
  jars: [
    {
      id: 'jar-1',
      coupleId: 'c1',
      createdBy: 'u1',
      title: 'Đà Lạt săn mây 3N2Đ',
      emoji: '🌲',
      jarCode: 'DALAT',
      targetAmount: 5_000_000,
      countdownId: null,
      note: null,
      bankAccountOverride: null,
      mySaved: 2_100_000,
      partnerSaved: 1_800_000,
      totalSaved: 3_900_000,
      percent: 78,
      isCompleted: false,
      lastContribution: {
        id: 'ct-1',
        jarId: 'jar-1',
        userId: 'u2',
        contributorRole: 'partner',
        contributorName: 'Thúy Hà',
        amount: 800_000,
        note: 'Thưởng cuối năm',
        source: 'webhook',
        createdAt: '2026-12-25T08:00:00.000Z',
      },
      recentContributions: [
        {
          id: 'ct-1',
          jarId: 'jar-1',
          userId: 'u2',
          contributorRole: 'partner',
          contributorName: 'Thúy Hà',
          amount: 800_000,
          note: 'Thưởng cuối năm',
          source: 'webhook',
          createdAt: '2026-12-25T08:00:00.000Z',
        },
      ],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-25T08:00:00.000Z',
    },
    {
      id: 'jar-open',
      coupleId: 'c1',
      createdBy: 'u1',
      title: 'Quỹ tự do hai đứa',
      emoji: '🐷',
      jarCode: 'H2',
      targetAmount: null,
      countdownId: null,
      note: null,
      bankAccountOverride: null,
      mySaved: 500_000,
      partnerSaved: 500_000,
      totalSaved: 1_000_000,
      percent: null,
      isCompleted: false,
      lastContribution: null,
      recentContributions: [],
      createdAt: '2026-12-02T00:00:00.000Z',
      updatedAt: '2026-12-24T08:00:00.000Z',
    },
  ],
  expenses: [
    {
      id: 'exp-1',
      coupleId: 'c1',
      paidBy: 'u2',
      payerRole: 'partner',
      payerName: 'Thúy Hà',
      title: 'Bạc xỉu sáng sớm',
      venueId: 'phe-la',
      venueName: 'Phê La',
      amount: 118_000,
      mode: 'treat',
      expenseDate: '2026-12-25',
      note: null,
      createdBy: 'u2',
      createdAt: '2026-12-25T07:42:00.000Z',
    },
  ],
  summary: {
    totalSaved: 4_900_000,
    myTotalSaved: 2_600_000,
    partnerTotalSaved: 2_300_000,
    jarCount: 2,
    completedJarCount: 0,
    myTreatCount: 0,
    partnerTreatCount: 1,
    splitBalanceForMe: 0,
    expenseCount: 1,
  },
  settings: {
    bankAccount: {
      bankBin: '970422',
      bankCode: 'MB',
      bankName: 'MB Bank',
      accountNumber: '0987654321',
      accountName: 'NGUYEN DUC THIEN',
    },
    transferPrefix: 'HEO',
    strictPrefix: true,
    defaultJarId: 'jar-open',
    myMemberTag: 'A',
    partnerMemberTag: 'B',
    mySenderHints: [],
    partnerSenderHints: [],
    webhookEnabled: true,
    webhookUrl: 'https://api.couple.io.vn/api/webhooks/piggy/tok123',
    webhookSecret: 'sec123',
    androidNotiEnabled: false,
  },
  recentSyncEvents: [],
};

describe('Piggy Bank VietQR & Auto-Sync page (/app/piggy-bank)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    document.body.innerHTML = '';
    mocks.getPiggyBank.mockResolvedValue(sampleData);
    mocks.createPiggyJar.mockResolvedValue(sampleData.jars[1]);
    mocks.updatePiggyJar.mockResolvedValue(sampleData.jars[0]);
    mocks.updatePiggySettings.mockResolvedValue(sampleData.settings);
    mocks.addPiggyContribution.mockResolvedValue(sampleData.jars[0]);
    mocks.updatePiggyContribution.mockResolvedValue(sampleData.jars[0]);
    mocks.deletePiggyContribution.mockResolvedValue(sampleData.jars[0]);
  });

  it('renders Home piggy strip with live jar progress and navigates on click', async () => {
    const { renderHomePiggyBanner } = await import('./piggy-bank');
    const strip = renderHomePiggyBanner();
    document.body.appendChild(strip);
    await new Promise((r) => setTimeout(r, 15));

    expect(strip.textContent).toContain('Đà Lạt săn mây 3N2Đ');
    expect(strip.textContent).toContain('78%');
    strip.querySelector('button')?.click();
    expect(mocks.navigate).toHaveBeenCalledWith('/app/piggy-bank');
  });

  it('renders open-ended jar badge, couple bank strip, and Sổ đi chơi tab without MoMo-specific UI', async () => {
    const { renderPiggyBankPage } = await import('./piggy-bank');
    const route = renderPiggyBankPage();
    document.body.appendChild(route.element);
    await new Promise((r) => setTimeout(r, 15));

    expect(route.element.textContent).toContain('4.900.000');
    expect(route.element.textContent).toContain('Góp tự do');
    expect(route.element.textContent).toContain('MB Bank · 0987654321');
    expect(route.element.textContent).toContain('Auto: Webhook');
    expect(route.element.textContent).not.toContain('Quỹ MoMo');

    const tabs = route.element.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    expect(tabs.length).toBe(2);
    tabs[1]?.click();
    expect(route.element.textContent).toContain('Bạc xỉu sáng sớm');
    route.destroy?.();
  });

  it('runs 2-step VietQR top-up flow, generates offline SVG QR, opens dl.vietqr.io, and auto-resolves waiting banner on SSE', async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const { renderPiggyBankPage } = await import('./piggy-bank');
    const route = renderPiggyBankPage();
    document.body.appendChild(route.element);
    await new Promise((r) => setTimeout(r, 15));

    // Open topup sheet on jar-1
    const topupBtn = Array.from(route.element.querySelectorAll<HTMLButtonElement>('.p-jar-footer__actions button')).find(
      (b) => b.textContent?.includes('Bỏ ống'),
    );
    topupBtn?.click();

    // Step 1 -> submit to go to Step 2 (VietQR + bank launcher)
    const form = document.querySelector<HTMLFormElement>('.c-sheet form');
    expect(form).not.toBeNull();
    form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    // Step 2 renders offline SVG QR & 1-tap Open Bank button
    expect(document.querySelector('.p-vietqr-svg svg')).not.toBeNull();
    const openBankBtn = document.querySelector<HTMLButtonElement>('.p-vietqr-open-btn');
    expect(openBankBtn?.textContent).toContain('Mở MB Bank chuyển 200.000 ₫');

    openBankBtn?.click();
    expect(clickSpy).toHaveBeenCalledOnce();

    // Pending waiting banner appears because webhookEnabled = true
    expect(route.element.querySelector('.p-piggy-pending-transfer')?.textContent).toContain(
      'Đang chờ ngân hàng báo về',
    );

    // Simulate real-time SSE piggy.updated from webhook -> clears banner & celebrates
    window.dispatchEvent(
      new CustomEvent('lovecheck:realtime-event', {
        detail: { type: 'piggy.updated', autoSynced: true, jarId: 'jar-1', amount: 200_000 },
      }),
    );
    await new Promise((r) => setTimeout(r, 15));
    expect(route.element.querySelector('.p-piggy-pending-transfer')).toBeNull();
    expect(route.element.querySelector('.p-piggy-celebrate')?.textContent).toContain('tự động nhận');

    clickSpy.mockRestore();
    route.destroy?.();
  });

  it('creates an open-ended jar by default, swaps contributor, and undoes contribution', async () => {
    const { renderPiggyBankPage } = await import('./piggy-bank');
    const route = renderPiggyBankPage();
    document.body.appendChild(route.element);
    await new Promise((r) => setTimeout(r, 15));

    // Create new open-ended jar
    const addBtn = Array.from(route.element.querySelectorAll<HTMLButtonElement>('header button')).find((b) =>
      b.textContent?.includes('Ống mới'),
    );
    addBtn?.click();
    const sheetForm = document.querySelector<HTMLFormElement>('.c-sheet form');
    const titleInput = sheetForm?.querySelector<HTMLInputElement>('input[type="text"]');
    titleInput!.value = 'Quỹ café cuối tuần';
    sheetForm?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 15));

    expect(mocks.createPiggyJar).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Quỹ café cuối tuần',
        targetAmount: null,
      }),
    );

    // Expand history -> swap contributor & undo
    route.element.querySelector<HTMLButtonElement>('.p-jar-history-toggle')?.click();
    route.element.querySelector<HTMLButtonElement>('.p-swap-btn')?.click();
    await new Promise((r) => setTimeout(r, 15));
    expect(mocks.updatePiggyContribution).toHaveBeenCalledWith('jar-1', 'ct-1', { contributor: 'me' });

    route.element.querySelector<HTMLButtonElement>('[aria-label^="Hoàn tác lượt bỏ ống"]')?.click();
    const dialogConfirm = Array.from(document.querySelectorAll<HTMLButtonElement>('.c-dialog button')).find(
      (b) => b.textContent?.trim() === 'Hoàn tác',
    );
    dialogConfirm?.click();
    await new Promise((r) => setTimeout(r, 15));
    expect(mocks.deletePiggyContribution).toHaveBeenCalledWith('jar-1', 'ct-1');

    route.destroy?.();
  });
});
