/**
 * ui/whats-new.ts — báo "Có gì mới": hộp quà có số trên Trang chủ, một thẻ nhỏ và bảng nội dung.
 *
 * Tính là đã đọc khi: mở bảng đủ 5 giây VÀ đã lướt tới cuối, hoặc bấm "Đã hiểu" / một nút dẫn đi.
 * Đóng sớm thì chấm đỏ còn nguyên. Ghi nhớ theo từng máy.
 */
import '../styles/10-components/whats-new.css';
import { RELEASE_NOTES, type ReleaseItem } from '../data/release-notes';
import { navigate } from '../router';
import { store } from '../store/index';
import { showToast } from '../components/toast';
import { isAndroidOs } from './android-apk-cta';
import { triggerHaptic } from './haptics';
import { icon, iconMarkup } from './icons/icons';
import { openSheet } from './overlays';
import { createButton, createIconButton } from './primitives';

export const WHATS_NEW_SEEN_KEY = 'lovecheck_ui_v2_whats_new_seen';
export const WHATS_NEW_CARD_HIDDEN_KEY = 'lovecheck_ui_v2_whats_new_card_hidden';
export const WHATS_NEW_READ_MS = 5000;
const TICK_MS = 100;

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === RELEASE_NOTES.id;
  } catch {
    return false;
  }
}

function writeFlag(key: string): void {
  try {
    localStorage.setItem(key, RELEASE_NOTES.id);
  } catch {}
}

export function getReleaseItems(): ReleaseItem[] {
  return RELEASE_NOTES.items.filter((item) => !item.androidOnly || isAndroidOs());
}

export function hasUnreadRelease(): boolean {
  if (readFlag(WHATS_NEW_SEEN_KEY)) return false;
  const createdAt = store.get().user?.createdAt;
  return !(createdAt && Date.parse(createdAt) > Date.parse(RELEASE_NOTES.publishedAt));
}

/** Cuộn tới ô "Kiểu giao diện" trong Hồ sơ. Trang tải lười và vẽ lại sau khi gọi API nên phải chờ. */
function revealSkinSetting(): void {
  let found: HTMLElement | null = null;
  let ticks = 0;
  const stop = (): void => {
    window.clearInterval(timer);
    window.removeEventListener('wheel', stop);
    window.removeEventListener('touchstart', stop);
  };
  const timer = window.setInterval(() => {
    const target = document.querySelector<HTMLElement>('[data-whats-new-target="skin"]');
    if (target && target !== found && !target.closest('[aria-hidden="true"]')) {
      found = target;
      target.scrollIntoView?.({ block: 'center' });
      target.classList.add('is-whats-new-target');
      window.setTimeout(() => target.classList.remove('is-whats-new-target'), 2400);
    }
    ticks += 1;
    if (ticks >= 30) stop();
  }, TICK_MS);
  window.addEventListener('wheel', stop, { passive: true });
  window.addEventListener('touchstart', stop, { passive: true });
}

function createItem(item: ReleaseItem, onGo: (item: ReleaseItem) => void): HTMLLIElement {
  const li = document.createElement('li');
  li.className = 'c-whats-new__item';
  const tile = document.createElement('span');
  tile.className = 'c-whats-new__tile';
  tile.appendChild(icon(item.icon, { size: 24 }));

  const copy = document.createElement('div');
  const title = document.createElement('h3');
  title.textContent = item.title;
  const body = document.createElement('p');
  body.textContent = item.body;
  copy.append(title, body);
  if (item.note) {
    const note = document.createElement('small');
    note.textContent = item.note;
    copy.appendChild(note);
  }
  if (item.cta) {
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'c-whats-new__cta';
    go.textContent = `${item.cta.label} →`;
    go.addEventListener('click', () => onGo(item));
    copy.appendChild(go);
  }
  li.append(tile, copy);
  return li;
}

export function openWhatsNewSheet(onRead: () => void): void {
  let read = !hasUnreadRelease();
  let timer: number | undefined;

  const content = document.createElement('div');
  content.className = 'c-whats-new';
  content.innerHTML = `
    <div class="c-whats-new__head">
      <p class="c-whats-new__status" aria-live="polite"></p>
      <div class="c-whats-new__track" aria-hidden="true"><i></i></div>
    </div>
    <ul class="c-whats-new__list"></ul>
    <div class="c-whats-new__foot"></div>`;
  const status = content.querySelector<HTMLElement>('.c-whats-new__status')!;
  const bar = content.querySelector<HTMLElement>('.c-whats-new__track i')!;
  const dated = `cập nhật ${RELEASE_NOTES.dateLabel}`;
  const showAsRead = (): void => {
    content.classList.add('is-read');
    bar.style.transform = 'scaleX(1)';
    status.textContent = `✓ Đã xem · ${dated}`;
  };
  if (read) showAsRead();
  else status.textContent = `Cập nhật ${RELEASE_NOTES.dateLabel}`;

  const stopTimer = (): void => {
    window.clearInterval(timer);
    timer = undefined;
  };
  const markRead = (): void => {
    stopTimer();
    if (read) return;
    read = true;
    writeFlag(WHATS_NEW_SEEN_KEY);
    showAsRead();
    onRead();
  };

  const onGo = (item: ReleaseItem): void => {
    const cta = item.cta!;
    triggerHaptic('select');
    markRead();
    // navigate() tự đóng bảng; gọi close() trước sẽ lùi lịch sử đè lên trang mới.
    navigate(cta.route);
    if (cta.focus === 'skin') revealSkinSetting();
  };
  content.querySelector('ul')!.append(...getReleaseItems().map((item) => createItem(item, onGo)));

  const sheet = openSheet({
    title: 'Có gì mới',
    content,
    onClose: () => {
      stopTimer();
      if (!read) showToast('Chấm đỏ vẫn còn, lúc nào rảnh xem tiếp nhé', 'info');
    },
  });
  sheet.element.classList.add('c-whats-new-sheet');

  content.querySelector('.c-whats-new__foot')!.appendChild(
    createButton({
      label: 'Đã hiểu',
      variant: 'primary',
      size: 'lg',
      pill: true,
      block: true,
      onClick: () => {
        markRead();
        sheet.close();
      },
    }).element,
  );

  if (read) return;
  const scroller = content.parentElement!;
  let elapsed = 0;
  let sawEnd = false;
  timer = window.setInterval(() => {
    // Bảng có thể bị đóng vì chuyển trang (không gọi onClose).
    if (!content.isConnected) return stopTimer();
    if (document.hidden) return;
    elapsed += TICK_MS;
    bar.style.transform = `scaleX(${Math.min(1, elapsed / WHATS_NEW_READ_MS)})`;
    // Danh sách dài hơn màn hình thì phải lướt tới cuối, để không sót mục nào.
    sawEnd ||= scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 24;
    if (elapsed < WHATS_NEW_READ_MS) return;
    if (sawEnd) markRead();
    else status.textContent = 'Lướt xuống để xem hết nhé ↓';
  }, TICK_MS);
}

/** Hộp quà cho thanh đầu Trang chủ và thẻ nhỏ đặt ngay dưới nó; hai phần tự đồng bộ. */
export function createWhatsNewEntry(): { button: HTMLButtonElement; card: HTMLElement } {
  const open = (): void => {
    triggerHaptic('tap');
    openWhatsNewSheet(paint);
  };

  const button = createIconButton({
    icon: 'gift',
    ariaLabel: 'Có gì mới',
    size: 24,
    className: 'c-whats-new-btn',
    onClick: open,
  });
  const badge = document.createElement('span');
  badge.className = 'c-whats-new-btn__badge';
  badge.setAttribute('aria-hidden', 'true');

  const card = document.createElement('div');
  card.className = 'c-whats-new-card';
  const openCard = document.createElement('button');
  openCard.type = 'button';
  openCard.className = 'c-whats-new-card__open';
  openCard.innerHTML = `
    <span class="c-whats-new__tile">${iconMarkup('gift', { size: 24 })}</span>
    <span class="c-whats-new-card__text"><strong></strong><span></span></span>
    <span class="c-whats-new-card__go">Xem</span>`;
  openCard.addEventListener('click', open);
  const hide = createIconButton({
    icon: 'close',
    ariaLabel: 'Ẩn thẻ này',
    variant: 'ghost',
    size: 16,
    onClick: () => {
      writeFlag(WHATS_NEW_CARD_HIDDEN_KEY);
      paint();
      showToast('Đã ẩn thẻ, vẫn xem được ở hộp quà phía trên', 'info');
    },
  });
  card.append(openCard, hide);

  function paint(): void {
    const unread = hasUnreadRelease();
    const count = getReleaseItems().length;
    badge.textContent = String(count);
    if (unread) button.appendChild(badge);
    else badge.remove();
    button.classList.toggle('has-new', unread);
    const label = unread ? `Có gì mới, ${count} điều chưa xem` : 'Có gì mới';
    button.setAttribute('aria-label', label);
    button.title = label;
    openCard.querySelector('strong')!.textContent = `Có ${count} điều mới`;
    openCard.querySelector('.c-whats-new-card__text > span')!.textContent = RELEASE_NOTES.teaser;
    card.hidden = !unread || readFlag(WHATS_NEW_CARD_HIDDEN_KEY);
  }
  paint();

  return { button, card };
}
