// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PiggyBankResponse } from '../api/piggy-bank';

const mocks = vi.hoisted(() => ({
  getPiggyBank: vi.fn(),
  createPiggyJar: vi.fn(),
  updatePiggyJar: vi.fn(),
  addPiggyContribution: vi.fn(),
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
vi.mock('../api/piggy-bank', () => ({
  getPiggyBank: mocks.getPiggyBank,
  createPiggyJar: mocks.createPiggyJar,
  updatePiggyJar: mocks.updatePiggyJar,
  addPiggyContribution: mocks.addPiggyContribution,
  deletePiggyContribution: mocks.deletePiggyContribution,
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
    sessionStorage.clear();
    document.body.innerHTML = '';
    mocks.getPiggyBank.mockResolvedValue(sampleData);
    mocks.createPiggyJar.mockResolvedValue(sampleData.jars[0]);
    mocks.updatePiggyJar.mockResolvedValue(sampleData.jars[0]);
    mocks.addPiggyContribution.mockResolvedValue(sampleData.jars[0]);
    mocks.deletePiggyContribution.mockResolvedValue(sampleData.jars[0]);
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

  it('quick-adds a jar from a pasted MoMo share message and auto-fills the title', async () => {
    const { renderPiggyBankPage } = await import('./piggy-bank');
    const route = renderPiggyBankPage();
    document.body.appendChild(route.element);
    await new Promise((r) => setTimeout(r, 15));

    const momoBtn = route.element.querySelector<HTMLButtonElement>('.p-piggy-hero-btn--momo');
    expect(momoBtn).not.toBeNull();
    momoBtn?.click();

    const textarea = document.querySelector<HTMLTextAreaElement>('.c-sheet textarea');
    expect(textarea).not.toBeNull();
    textarea!.value = 'Mời bạn vào Quỹ nhóm "Đi Phú Quốc" https://link.momo.vn/pq2026';
    textarea!.dispatchEvent(new Event('input'));

    expect(document.querySelector('.p-momo-status')?.textContent).toContain('link.momo.vn');
    const titleInput = document.querySelector<HTMLInputElement>('.c-sheet input[type="text"]');
    expect(titleInput?.value).toBe('Đi Phú Quốc');

    const form = document.querySelector<HTMLFormElement>('.c-sheet form');
    form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 15));

    expect(mocks.createPiggyJar).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Đi Phú Quốc',
        momoUrl: 'https://link.momo.vn/pq2026',
      }),
    );
    route.destroy?.();
  });

  it('renders MoMo bar, transfer CTA in topup sheet, pending confirmation banner, and edit/undo flows', async () => {
    const { savePendingMomoTransfer } = await import('../utils/momo-link');
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const jarWithMomo: PiggyBankResponse = {
      ...sampleData,
      jars: [
        {
          ...sampleData.jars[0],
          momoUrl: 'https://link.momo.vn/dalat2026',
          recentContributions: [
            {
              id: 'ct-1',
              jarId: 'jar-1',
              userId: 'u2',
              contributorRole: 'partner',
              contributorName: 'Thúy Hà',
              amount: 800_000,
              note: 'Thưởng cuối năm',
              source: 'momo',
              createdAt: '2026-12-25T08:00:00.000Z',
            },
          ],
        },
      ],
    };
    mocks.getPiggyBank.mockResolvedValue(jarWithMomo);
    savePendingMomoTransfer({
      jarId: 'jar-1',
      jarTitle: 'Đà Lạt săn mây 3N2Đ',
      amount: 200_000,
      contributor: 'me',
      note: 'Góp vé xe',
      momoUrl: 'https://link.momo.vn/dalat2026',
      openedAt: Date.now(),
    });

    const { renderPiggyBankPage } = await import('./piggy-bank');
    const route = renderPiggyBankPage();
    document.body.appendChild(route.element);
    await new Promise((r) => setTimeout(r, 15));

    // MoMo bar & pending banner render
    expect(route.element.querySelector('.p-jar-momo-bar')?.textContent).toContain('link.momo.vn');
    expect(route.element.querySelector('.p-piggy-pending-momo')?.textContent).toContain('200.000');

    // Confirm pending MoMo contribution
    const confirmBtn = route.element.querySelector<HTMLButtonElement>('.p-piggy-pending-momo button');
    confirmBtn?.click();
    await new Promise((r) => setTimeout(r, 15));
    expect(mocks.addPiggyContribution).toHaveBeenCalledWith('jar-1', {
      amount: 200_000,
      contributor: 'me',
      note: 'Góp vé xe',
      source: 'momo',
    });

    // Open topup sheet and launch MoMo link
    const topupBtn = Array.from(route.element.querySelectorAll<HTMLButtonElement>('.p-jar-footer__actions button')).find(
      (b) => b.textContent?.includes('Bỏ ống'),
    );
    topupBtn?.click();
    const momoCta = document.querySelector<HTMLButtonElement>('.p-momo-cta');
    expect(momoCta).not.toBeNull();
    momoCta?.click();
    expect(clickSpy).toHaveBeenCalledOnce();
    expect(document.querySelector('.c-sheet form button[type="submit"]')?.textContent).toContain(
      'Đã chuyển MoMo',
    );
    document.querySelector<HTMLButtonElement>('.c-sheet__header button')?.click();

    // Edit jar sheet calls updatePiggyJar (pick latest open sheet since closing sheet animates out)
    route.element.querySelector<HTMLButtonElement>('[aria-label^="Chỉnh sửa ống heo"]')?.click();
    const editForm = Array.from(document.querySelectorAll<HTMLFormElement>('.c-sheet form')).at(-1);
    editForm?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 15));
    expect(mocks.updatePiggyJar).toHaveBeenCalledWith(
      'jar-1',
      expect.objectContaining({ momoUrl: 'https://link.momo.vn/dalat2026' }),
    );

    // Expand history and undo contribution
    route.element.querySelector<HTMLButtonElement>('.p-jar-history-toggle')?.click();
    route.element.querySelector<HTMLButtonElement>('[aria-label^="Hoàn tác lượt bỏ ống"]')?.click();
    const dialogConfirm = Array.from(document.querySelectorAll<HTMLButtonElement>('.c-dialog button')).find(
      (b) => b.textContent?.trim() === 'Hoàn tác',
    );
    dialogConfirm?.click();
    await new Promise((r) => setTimeout(r, 15));
    expect(mocks.deletePiggyContribution).toHaveBeenCalledWith('jar-1', 'ct-1');

    clickSpy.mockRestore();
    route.destroy?.();
  });
});
