// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EMOJI_CATALOG,
  RECENT_EMOJIS_STORAGE_KEY,
  readRecentEmojis,
  searchEmojiCatalog,
} from '../data/emoji-catalog';
import { createEmojiPicker, flyEmojiToTarget } from './emoji-picker';
import { openMessageActionSheet } from '../pages/messages/action-sheet';
import { createChatStickerPicker } from '../pages/messages/sticker-picker';
import type { ChatMessage } from '../api/types';

describe('Emoji Picker (#477 Lucian MIT) & 3-site integration', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.replaceChildren();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    });
  });

  it('provides 160 curated emojis with Vietnamese accent-insensitive search', () => {
    expect(EMOJI_CATALOG.length).toBe(160);

    const boba = searchEmojiCatalog('tra sua').map((e) => e.emoji);
    expect(boba).toContain('🧋');

    const heartHands = searchEmojiCatalog('ban tim').map((e) => e.emoji);
    expect(heartHands).toContain('🫶');

    const cry = searchEmojiCatalog('khoc').map((e) => e.emoji);
    expect(cry).toContain('😭');
  });

  it('persists recently used emojis under lovecheck_ui_v2_recent_emojis and supports custom out-of-catalog emojis', () => {
    const picked: string[] = [];
    const picker = createEmojiPicker({
      mode: 'reaction',
      onSelect: (emoji) => picked.push(emoji),
    });
    document.body.appendChild(picker.element);

    // Switch to Hearts tab and pick 🫶? Hearts tab index 2 -> 💌
    const tabs = picker.element.querySelectorAll<HTMLButtonElement>('.c-ep__tab');
    expect(tabs).toHaveLength(5);
    tabs[2]!.click();
    expect(tabs[2]!.getAttribute('aria-selected')).toBe('true');

    const letterCell = Array.from(picker.element.querySelectorAll<HTMLButtonElement>('.c-ep__cell'))
      .find((btn) => btn.dataset.emoji === '💌');
    expect(letterCell).toBeDefined();
    letterCell!.click();
    expect(picked).toEqual(['💌']);
    expect(readRecentEmojis()[0]).toBe('💌');
    expect(localStorage.getItem(RECENT_EMOJIS_STORAGE_KEY)).toContain('💌');

    // Type an out-of-catalog emoji directly in search -> quick custom action button appears
    const queryInput = picker.element.querySelector<HTMLInputElement>('.c-ep__query')!;
    queryInput.value = '🦖';
    queryInput.dispatchEvent(new Event('input', { bubbles: true }));

    const customBtn = picker.element.querySelector<HTMLButtonElement>('.c-ep__custom-btn');
    expect(customBtn).not.toBeNull();
    expect(customBtn?.textContent).toContain('Thả 🦖');
    customBtn!.click();
    expect(picked).toEqual(['💌', '🦖']);

    picker.destroy();
  });

  it('runs flyEmojiToTarget gracefully even without Web Animations API', () => {
    const target = document.createElement('div');
    document.body.appendChild(target);
    const onLand = vi.fn();
    flyEmojiToTarget('🫶', new DOMRect(10, 10, 24, 24), target, onLand);
    expect(onLand).toHaveBeenCalledTimes(1);
    expect(target.classList.contains('is-emoji-bump')).toBe(true);
  });

  it('adds a "+" button on Chat Long-Press Action Sheet that expands the full Emoji Picker', () => {
    const onReact = vi.fn();
    const fakeMessage: ChatMessage = {
      id: 'm1',
      coupleId: 'c1',
      senderId: 'u2',
      senderName: 'Người ấy',
      type: 'text',
      text: 'Tối nay đi ăn không?',
      isOwn: false,
      reactions: [],
      createdAt: '2026-12-10T10:00:00.000Z',
      updatedAt: '2026-12-10T10:00:00.000Z',
    };

    const sheet = openMessageActionSheet({
      item: fakeMessage,
      isSticker: false,
      onReact,
      onReply: vi.fn(),
    });

    const moreBtn = document.querySelector<HTMLButtonElement>('.c-msg-sheet-react-more');
    expect(moreBtn).not.toBeNull();
    moreBtn!.click();
    expect(moreBtn!.getAttribute('aria-expanded')).toBe('true');

    const slot = document.querySelector<HTMLElement>('.c-msg-sheet-emoji-slot');
    expect(slot?.hidden).toBe(false);
    const cell = slot!.querySelector<HTMLButtonElement>('.c-ep__cell');
    expect(cell).not.toBeNull();
    const expectedEmoji = cell!.dataset.emoji!;
    cell!.click();

    expect(onReact).toHaveBeenCalledWith(expectedEmoji);
    sheet.close();
  });

  it('adds an Emoji tab next to Món ngon in the Chat Sticker Popover that inserts emojis', () => {
    const inserted: string[] = [];
    const ctrl = createChatStickerPicker({
      onInsertEmoji: (emoji) => inserted.push(emoji),
    });
    document.body.append(ctrl.button, ctrl.popover);
    ctrl.open();

    const tabs = Array.from(ctrl.popover.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    expect(tabs.map((t) => t.textContent?.trim())).toEqual(['Món ngon36', 'Emoji']);

    tabs[1]!.click();
    expect(tabs[1]!.getAttribute('aria-selected')).toBe('true');

    const emojiCell = ctrl.popover.querySelector<HTMLButtonElement>('#chat-sticker-panel-emoji .c-ep__cell');
    expect(emojiCell).not.toBeNull();
    emojiCell!.click();
    expect(inserted).toEqual([emojiCell!.dataset.emoji!]);
    // Keeps popover open for multi-emoji insertion
    expect(ctrl.isOpen()).toBe(true);

    ctrl.destroy();
  });
});
