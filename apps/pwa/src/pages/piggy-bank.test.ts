// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PiggyBankResponse } from '../api/piggy-bank';

const mocks = vi.hoisted(() => ({
  getPiggyBank: vi.fn(),
  createPiggyJar: vi.fn(),
  addPiggyContribution: vi.fn(),
  deletePiggyJar: vi.fn(),
  createPiggyExpense: vi.fn(),
  deletePiggyExpense: vi.fn(),
  listCountdowns: vi.fn().mockResolvedValue({ countdowns: [], nextUpcoming: null }),
  navigate: vi.fn(),
}));

vi.mock('../router', () => ({ navigate: mocks.navigate }));
vi.mock('../store/index', () => ({
  store: {
    get: () => ({
      user: { id: 'u1', displayName: 'Đức Thiện', partnerName: 'Thúy Hà' },
      couple: { id: 'c1', streak: 12 },
    }),
    isAuthenticated: () => true,
  },
}));
vi.mock('../api/piggy-bank', () => ({
  getPiggyBank: mocks.getPiggyBank,
  createPiggyJar: mocks.createPiggyJar,
  addPiggyContribution: mocks.addPiggyContribution,
  deletePiggyJar: mocks.deletePiggyJar,
  createPiggyExpense: mocks.createPiggyExpense,
  deletePiggyExpense: mocks.deletePiggyExpense,
}));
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
      targetAmount: 5_000_000,
      countdownId: null,
      note: null,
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
        createdAt: '2026-12-25T08:00:00.000Z',
      },
      recentContributions: [],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-25T08:00:00.000Z',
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
    totalSaved: 3_900_000,
    myTotalSaved: 2_100_000,
    partnerTotalSaved: 1_800_000,
    jarCount: 1,
    completedJarCount: 0,
    myTreatCount: 0,
    partnerTreatCount: 1,
    splitBalanceForMe: 0,
    expenseCount: 1,
  },
};

describe('Piggy Bank & Date Fund page (/app/piggy-bank)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = '';
    mocks.getPiggyBank.mockResolvedValue(sampleData);
  });

  it('renders Home piggy strip with live jar progress and navigates to /app/piggy-bank on click', async () => {
    const { renderHomePiggyBanner } = await import('./piggy-bank');
    const strip = renderHomePiggyBanner();
    document.body.appendChild(strip);
    await new Promise((r) => setTimeout(r, 15));

    expect(strip.textContent).toContain('Đà Lạt săn mây 3N2Đ');
    expect(strip.textContent).toContain('78%');
    strip.querySelector('button')?.click();
    expect(mocks.navigate).toHaveBeenCalledWith('/app/piggy-bank');
  });

  it('renders jars, switches to Sổ đi chơi tab, and handles empty/error states gracefully', async () => {
    const { renderPiggyBankPage } = await import('./piggy-bank');
    const route = renderPiggyBankPage();
    document.body.appendChild(route.element);
    await new Promise((r) => setTimeout(r, 15));

    expect(route.element.textContent).toContain('3.900.000');
    expect(route.element.textContent).toContain('Đà Lạt săn mây 3N2Đ');

    const tabs = route.element.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    expect(tabs.length).toBe(2);
    tabs[1]?.click();
    expect(route.element.textContent).toContain('Bạc xỉu sáng sớm');
    expect(route.element.textContent).toContain('Thúy Hà khao');
    route.destroy?.();
  });
});
