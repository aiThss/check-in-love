import '../styles/20-pages/secondary.css';
import '../styles/20-pages/random-food.css';
import { navigate } from '../router';
import {
  getCategories,
  drawRandom,
  getHistory,
  type RandomDrawResult,
  type RandomHistoryEntry,
} from '../api/random';
import { showToast } from '../components/toast';
import { getDishById } from '../data/vn-assets';
import { icon, iconMarkup, type IconName } from '../ui/icons/icons';
import { createBadge, createButton, createIconButton } from '../ui/primitives';
import { createListGroup, createListRow } from '../ui/feedback';
import { triggerHaptic } from '../ui/haptics';
import { upgradeGlassCard } from '../ui/liquid-glass-bridge/enhance';
import { createVnDishArt } from '../ui/vn-icon';
import type { RandomCategory } from '../api/types';

const CATEGORY_ICONS: Record<string, IconName> = {
  questions: 'help',
  snap: 'camera',
  today: 'calendar',
  food: 'gift',
  universe: 'sparkle',
};

const CATEGORY_LABELS: Record<string, string> = {
  questions: 'Câu hỏi',
  snap: 'Chụp hình',
  today: 'Hôm nay',
  food: 'Món ăn',
  universe: 'Vũ trụ',
};

function createFoodUtensilsBadge(): HTMLElement {
  const badge = document.createElement('div');
  badge.className = 'p-random-food-fallback';
  badge.dataset.foodFallback = 'utensils';
  badge.setAttribute('aria-hidden', 'true');
  badge.innerHTML = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
      <path d="M5 3v6a3 3 0 0 0 3 3v9" />
      <path d="M8 3v6" />
      <path d="M11 3v6a3 3 0 0 1-3 3" />
      <path d="M17.5 3c-1.9 0-3.5 1.8-3.5 4.2 0 1.9 1 3.5 2.5 4V21" />
      <path d="M16.5 11.2c1.5-.5 2.5-2.1 2.5-4C19 4.8 18.2 3 17.5 3" />
    </svg>
  `;
  return badge;
}

export function renderRandomPage(): HTMLElement {
  const root = document.createElement('div');
  root.className = 'page random-page p-secondary animate-fade-in';

  // Header
  const header = document.createElement('header');
  header.className = 'p-sec-header';
  header.appendChild(
    createIconButton({
      icon: 'back',
      ariaLabel: 'Quay lại',
      onClick: () => navigate('/app/checkin'),
    }),
  );
  const headCopy = document.createElement('div');
  headCopy.innerHTML = `
    <span class="p-sec-header__eyebrow">Hộp bất ngờ</span>
    <h1 class="p-sec-header__title">Thử chút điều mới</h1>
    <p class="p-sec-header__sub">Để vũ trụ chọn giúp hoạt động cho hai đứa hôm nay</p>
  `;
  header.appendChild(headCopy);
  root.appendChild(header);

  let selectedCategory: string | undefined = undefined;
  let categories: RandomCategory[] = [];

  const grid = document.createElement('div');
  grid.className = 'random-category-grid p-random-grid';
  root.appendChild(grid);

  const drawBtnCtrl = createButton({
    label: 'Rút thẻ ngẫu nhiên',
    variant: 'sticker',
    size: 'lg',
    pill: true,
    block: true,
    leadingIcon: 'dice',
  });
  root.appendChild(drawBtnCtrl.element);

  const resultContainer = document.createElement('div');
  resultContainer.hidden = true;
  root.appendChild(resultContainer);

  const historyWrapper = document.createElement('section');
  historyWrapper.style.cssText = 'display:flex;flex-direction:column;gap:10px;margin-top:4px;';
  historyWrapper.innerHTML = `
    <span class="p-sec-header__eyebrow">Những thẻ vừa rút</span>
    <div id="history-list"></div>
  `;
  root.appendChild(historyWrapper);

  async function loadCategories(): Promise<void> {
    try {
      categories = await getCategories();
    } catch {
      categories = [
        { category: 'questions', label: 'Câu hỏi tình yêu', description: 'Hỏi đáp thấu hiểu', icon: 'help', usageCount: 0 },
        { category: 'snap', label: 'Thử thách ảnh', description: 'Thử thách chụp ảnh', icon: 'camera', usageCount: 0 },
        { category: 'today', label: 'Hôm nay của bạn', description: 'Hoạt động trong ngày', icon: 'calendar', usageCount: 0 },
        { category: 'food', label: 'Ăn gì hôm nay?', description: 'Hôm nay ăn gì', icon: 'gift', usageCount: 0 },
        { category: 'universe', label: 'Vũ trụ nói gì', description: 'Lời nhắn ngẫu nhiên', icon: 'sparkle', usageCount: 0 },
      ];
    }
    renderCategories();
  }

  function buildCategoryTile(
    catKey: string | undefined,
    label: string,
    iconName: IconName,
    usageCount = 0,
  ): HTMLButtonElement {
    const isSelected = selectedCategory === catKey;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `p-random-cat${isSelected ? ' is-selected' : ''}`;
    btn.setAttribute('aria-pressed', String(isSelected));
    btn.innerHTML = `
      <span class="p-random-cat__icon">${iconMarkup(iconName, { size: 20, variant: isSelected ? 'filled' : 'outline' })}</span>
      <span class="p-random-cat__label"></span>
      ${usageCount > 0 ? `<span class="p-random-cat__meta">Rút ${usageCount} lần</span>` : ''}
    `;
    const labelEl = btn.querySelector('.p-random-cat__label');
    if (labelEl) labelEl.textContent = label;
    btn.addEventListener('click', () => {
      selectedCategory = catKey;
      triggerHaptic('select');
      renderCategories();
    });
    return btn;
  }

  function renderCategories(): void {
    grid.replaceChildren();
    grid.appendChild(buildCategoryTile(undefined, 'Bất kỳ', 'dice'));
    categories.forEach((cat) => {
      const iconName = CATEGORY_ICONS[cat.category] ?? 'sparkle';
      grid.appendChild(buildCategoryTile(cat.category, cat.label, iconName, cat.usageCount));
    });
  }

  drawBtnCtrl.element.addEventListener('click', async () => {
    drawBtnCtrl.setLoading(true, 'Đang xào thẻ...');
    triggerHaptic('tap');

    try {
      const res = await drawRandom(selectedCategory);
      triggerHaptic('confirm');
      renderResultCard(res);
      showToast('Đã rút được một gợi ý mới!', 'success');
      void loadHistory();
      void loadCategories();
    } catch (err) {
      showToast('Không rút được thẻ: ' + (err as Error).message, 'error');
    } finally {
      drawBtnCtrl.setLoading(false);
    }
  });

  function renderResultCard(res: RandomDrawResult): void {
    resultContainer.hidden = false;
    resultContainer.replaceChildren();

    const card = document.createElement('article');
    card.className = 'p-random-draw-card u-grain-surface';
    queueMicrotask(() => upgradeGlassCard(card, { ariaLabel: 'Kết quả hộp bất ngờ' }));

    const catLabel = CATEGORY_LABELS[res.category] || res.category;
    card.appendChild(createBadge(`Chủ đề · ${catLabel}`, 'gold'));

    const dishId = res.dishId?.trim() || res.event?.dishId?.trim() || undefined;
    const dish = dishId ? getDishById(dishId) : undefined;
    const dishPlace = (res.dishPlace?.trim() || res.event?.dishPlace?.trim() || dish?.place || '').trim();

    if (dishId && dish) {
      const hero = document.createElement('div');
      hero.className = 'p-random-dish-hero';
      if (dish.background) {
        hero.style.setProperty('--vn-dish-tint', dish.background);
      }
      hero.appendChild(
        createVnDishArt(dish.id, {
          size: 108,
          alt: dish.name,
          fallbackIcon: 'gift',
        }),
      );
      card.appendChild(hero);
    } else if (res.category === 'food') {
      card.appendChild(createFoodUtensilsBadge());
    }

    if (dishPlace) {
      const originPill = document.createElement('span');
      originPill.className = 'p-random-dish-origin';
      originPill.appendChild(icon('location-pin', { size: 16 }));
      const originText = document.createElement('span');
      originText.textContent = `Quê: ${dishPlace}`;
      originPill.appendChild(originText);
      card.appendChild(originPill);
    }

    const promptEl = document.createElement('h2');
    promptEl.className = 'p-random-draw-card__prompt';
    promptEl.textContent = res.prompt;
    card.appendChild(promptEl);

    if (res.detail) {
      const detailEl = document.createElement('p');
      detailEl.className = 'p-random-draw-card__detail';
      detailEl.textContent = res.detail;
      card.appendChild(detailEl);
    }

    const actions = document.createElement('div');
    actions.className = 'p-random-draw-card__actions';
    const againBtn = createButton({
      label: 'Rút lại',
      variant: 'secondary',
      size: 'sm',
      pill: true,
      leadingIcon: 'refresh',
      onClick: () => drawBtnCtrl.element.click(),
    });
    againBtn.element.id = 'btn-draw-again';

    const checkinBtn = createButton({
      label: 'Check-in ngay',
      variant: 'primary',
      size: 'sm',
      pill: true,
      leadingIcon: 'camera',
      onClick: () => {
        navigate('/app/checkin');
        setTimeout(() => {
          const textInput = document.querySelector<HTMLTextAreaElement>('#text-input');
          if (textInput) {
            textInput.value = `[Thử thách ${catLabel}] ${res.prompt}\n`;
            textInput.focus();
          }
          const captionInput = document.querySelector<HTMLInputElement>('#caption-input');
          if (captionInput) {
            captionInput.value = `[Thử thách ${catLabel}] ${res.prompt}`;
          }
        }, 280);
      },
    });
    checkinBtn.element.id = 'btn-checkin-draw';

    actions.append(againBtn.element, checkinBtn.element);
    card.appendChild(actions);
    resultContainer.appendChild(card);
    resultContainer.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }

  async function loadHistory(): Promise<void> {
    const list = historyWrapper.querySelector<HTMLElement>('#history-list');
    if (!list) return;

    try {
      const items = await getHistory();
      renderHistory(items, list);
    } catch {
      list.innerHTML = '<p class="u-text-secondary" style="font-size:12px;">Chưa tải được lịch sử rút thẻ.</p>';
    }
  }

  function renderHistory(items: RandomHistoryEntry[], container: HTMLElement): void {
    container.replaceChildren();
    if (items.length === 0) {
      container.innerHTML = '<p class="u-text-secondary" style="font-size:12px;">Chưa rút thẻ bài nào.</p>';
      return;
    }

    const rows = items.slice(0, 5).map((item) => {
      const timeStr = new Date(item.createdAt).toLocaleDateString('vi-VN', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
      const dish = item.dishId ? getDishById(item.dishId) : undefined;
      const dishPlace = (item.dishPlace?.trim() || dish?.place || '').trim();

      let leadingNode: HTMLElement | undefined;
      if (dish) {
        leadingNode = document.createElement('span');
        leadingNode.className = 'p-random-history-dish';
        if (dish.background) {
          leadingNode.style.setProperty('--vn-dish-tint', dish.background);
        }
        leadingNode.appendChild(
          createVnDishArt(dish.id, {
            size: 30,
            alt: dish.name,
            fallbackIcon: 'gift',
          }),
        );
      }

      return createListRow({
        title: item.prompt,
        subtitle: dishPlace ? `Quê: ${dishPlace} · ${timeStr}` : timeStr,
        ...(leadingNode
          ? { leadingNode }
          : { leadingIcon: CATEGORY_ICONS[item.category] ?? 'sparkle' }),
        chevron: true,
        onClick: () => {
          renderResultCard({
            category: item.category,
            prompt: item.prompt,
            detail: item.detail ?? null,
            dishId: item.dishId,
            dishPlace: item.dishPlace,
          });
        },
      });
    });

    container.appendChild(createListGroup(rows));
  }

  void loadCategories();
  void loadHistory();

  return root;
}
