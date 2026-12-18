// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessage } from '../api/types';

const mocks = vi.hoisted(() => ({
  getMessages: vi.fn(),
  createMessage: vi.fn(),
  createCheckin: vi.fn(),
  getMessageContext: vi.fn(),
  getPartnerPresence: vi.fn(),
  searchMessages: vi.fn(),
  ensureMessageCheckin: vi.fn(),
  listAlbums: vi.fn(),
  addAlbumItems: vi.fn(),
  createAlbum: vi.fn(),
  downloadPrivateMedia: vi.fn(),
  showToast: vi.fn(),
  navigate: vi.fn(),
  processImage: vi.fn(),
  revokePreviewUrl: vi.fn(),
  openPolaroidCoverModal: vi.fn(),
  openMessageImageViewer: vi.fn(),
}));

vi.mock('../components/polaroid-cover', () => ({
  openPolaroidCoverModal: mocks.openPolaroidCoverModal,
}));
vi.mock('../components/message-image-viewer', () => ({
  openMessageImageViewer: mocks.openMessageImageViewer,
}));
vi.mock('../api/messages', () => ({
  getMessages: mocks.getMessages,
  createMessage: mocks.createMessage,
  getMessageContext: mocks.getMessageContext,
  getPartnerPresence: mocks.getPartnerPresence,
  searchMessages: mocks.searchMessages,
  ensureMessageCheckin: mocks.ensureMessageCheckin,
}));
vi.mock('../api/albums', () => ({
  listAlbums: mocks.listAlbums,
  addAlbumItems: mocks.addAlbumItems,
  createAlbum: mocks.createAlbum,
}));
vi.mock('../utils/media-download', () => ({
  downloadPrivateMedia: mocks.downloadPrivateMedia,
}));
vi.mock('../api/checkins', () => ({ createCheckin: mocks.createCheckin }));
vi.mock('../components/camera', () => ({
  openCamera: vi.fn(),
  processImage: mocks.processImage,
  revokePreviewUrl: mocks.revokePreviewUrl,
}));
vi.mock('../components/toast', () => ({ showToast: mocks.showToast }));
vi.mock('../router', () => ({
  navigate: mocks.navigate,
  openHistoryLayer: vi.fn().mockReturnValue('wallpaper-test-layer'),
  closeHistoryLayer: vi.fn(),
}));
vi.mock('../store/index', () => ({
  store: {
    get: () => ({
      user: { id: 'me', displayName: 'Me' },
      couple: { id: 'couple' },
    }),
  },
}));

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

function message(id: string, own = false, text = id): ChatMessage {
  return {
    id,
    senderId: own ? 'me' : 'partner',
    coupleId: 'couple',
    type: 'text',
    text,
    senderName: own ? 'Me' : 'Partner',
    isOwn: own,
    createdAt: `2026-07-17T10:0${id.length}:00.000Z`,
    updatedAt: `2026-07-17T10:0${id.length}:00.000Z`,
  };
}

function response(data: ChatMessage[], hasMore = false) {
  return { data, hasMore, beforeCursor: data[0]?.id ?? null, afterCursor: data.at(-1)?.id ?? null };
}

function pointer(type: string, x: number, y: number, id = 1): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    pointerId: { value: id },
    clientX: { value: x },
    clientY: { value: y },
    button: { value: 0 },
  });
  return event;
}

describe('Messages scroll and reply behavior', () => {
  const mountedPages: Array<{ destroy?: () => void }> = [];
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    document.body.replaceChildren();
    localStorage.clear();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({ matches: false }),
    });
    Object.defineProperty(window, 'requestAnimationFrame', {
      configurable: true,
      value: (callback: FrameRequestCallback) => { callback(0); return 1; },
    });
    Object.defineProperty(window, 'cancelAnimationFrame', { configurable: true, value: vi.fn() });
    mocks.getMessages.mockReset();
    mocks.createMessage.mockReset();
    mocks.createCheckin.mockReset();
    mocks.getMessageContext.mockReset();
    mocks.getPartnerPresence.mockReset().mockResolvedValue({ online: false, lastSeenAt: null, partnerName: 'Partner' });
    mocks.searchMessages.mockReset().mockResolvedValue([]);
    mocks.ensureMessageCheckin.mockReset().mockResolvedValue({ checkinId: 'chk_auto_1' });
    mocks.listAlbums.mockReset().mockResolvedValue([]);
    mocks.addAlbumItems.mockReset().mockResolvedValue({});
    mocks.createAlbum.mockReset();
    mocks.downloadPrivateMedia.mockReset().mockResolvedValue(undefined);
    mocks.showToast.mockReset();
    mocks.navigate.mockReset();
    mocks.processImage.mockReset();
    mocks.revokePreviewUrl.mockReset();
    mocks.openMessageImageViewer.mockReset();
  });

  afterEach(() => {
    mountedPages.splice(0).forEach((page) => page.destroy?.());
    vi.useRealTimers();
  });

  it('shows the date and year for messages from another day', async () => {
    const { formatMessageTime } = await import('./messages');
    const now = new Date('2026-08-08T08:00:00.000Z');

    expect(formatMessageTime('2026-08-08T07:25:00.000Z', now)).toMatch(/14:25$/);
    expect(formatMessageTime('2026-08-07T07:25:00.000Z', now)).toMatch(/07\/08\/2026 14:25$/);
  });

  it('renders the partner header with live presence, palette, and search actions (no back button)', async () => {
    mocks.getPartnerPresence.mockResolvedValue({ online: true, lastSeenAt: '2026-07-17T10:00:00.000Z', partnerName: 'Partner' });
    const routePage = await mount([]);
    await flush();

    expect(routePage.element.querySelector('.messages-eyebrow')?.textContent).toBe('Người ấy');
    expect(routePage.element.querySelector('h1')).toBeNull();
    expect(routePage.element.querySelector('.messages-refresh-button')).toBeNull();
    expect(routePage.element.querySelector('.messages-header-back')).toBeNull();

    const bgBtn = routePage.element.querySelector<HTMLButtonElement>('[data-messages-action="background"]')!;
    const searchBtn = routePage.element.querySelector<HTMLButtonElement>('[data-messages-action="search"]')!;
    expect(bgBtn).not.toBeNull();
    expect(searchBtn).not.toBeNull();

    const presenceEl = routePage.element.querySelector<HTMLElement>('.messages-presence')!;
    expect(presenceEl.textContent).toBe('Đang hoạt động');
    expect(presenceEl.classList.contains('is-online')).toBe(true);
    const presenceDot = routePage.element.querySelector<HTMLElement>('.c-avatar__presence')!;
    expect(presenceDot.hidden).toBe(false);
    expect(presenceDot.classList.contains('c-avatar__presence--online')).toBe(true);
  });

  it('renders a stable two-column wallpaper list with bundled photo previews', async () => {
    const routePage = await mount([]);
    routePage.element.querySelector<HTMLButtonElement>('[data-messages-action="background"]')?.click();

    const options = document.querySelectorAll<HTMLButtonElement>('.messages-wallpaper-option');
    expect(options).toHaveLength(6);
    expect(options[0].style.backgroundImage).toContain('linear-gradient');
    expect(options[1].style.backgroundImage).toContain('rose-bloom.jpg');
    expect(options[2].style.backgroundImage).toContain('sunset-ocean.jpg');
    expect(options[0].style.getPropertyValue('--wallpaper-preview')).toBe('');
  });

  it('leaves the album button background to theme CSS instead of an inline light gradient', async () => {
    const routePage = await mount([]);
    routePage.element.querySelector<HTMLButtonElement>('[data-messages-action="background"]')?.click();

    const customButton = document.querySelector<HTMLButtonElement>('.messages-wallpaper-custom')!;
    expect(customButton.style.backgroundImage).toBe('');
    expect(customButton.style.getPropertyValue('--wallpaper-custom-image')).toBe('');
  });

  it('applies a selected preset immediately and persists it for the active chat page', async () => {
    const routePage = await mount([]);
    routePage.element.querySelector<HTMLButtonElement>('[data-messages-action="background"]')?.click();

    const option = document.querySelectorAll<HTMLButtonElement>('.messages-wallpaper-option')[2];
    option.click();

    expect(JSON.parse(localStorage.getItem('lovecheck_chat_background_v1') ?? '{}')).toEqual({
      kind: 'preset',
      id: 'sunset-horizon',
    });
    expect(routePage.element.classList.contains('has-chat-wallpaper')).toBe(true);
    expect(routePage.element.dataset.chatBackground).toBe('sunset-horizon');
    const layer = routePage.element.querySelector<HTMLElement>('.messages-wallpaper-layer')!;
    expect(layer.style.backgroundImage).toContain('sunset-ocean.jpg');
    expect(layer.style.position).toBe('absolute');
    expect(layer.style.display).toBe('block');
    expect(layer.style.top).toBe('0px');
    expect(layer.style.bottom).toBe('0px');
  });

  it('still applies a preset when device storage is unavailable', async () => {
    const routePage = await mount([]);
    routePage.element.querySelector<HTMLButtonElement>('[data-messages-action="background"]')?.click();

    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    try {
      document.querySelectorAll<HTMLButtonElement>('.messages-wallpaper-option')[1]?.click();
      expect(routePage.element.dataset.chatBackground).toBe('rose-garden');
      expect(routePage.element.querySelector<HTMLElement>('.messages-wallpaper-layer')?.style.backgroundImage)
        .toContain('rose-bloom.jpg');
      expect(mocks.showToast).toHaveBeenCalledWith(expect.stringContaining('chỉ áp dụng cho phiên này'), 'info');
    } finally {
      setItem.mockRestore();
    }
  });

  it('restores a selected wallpaper from local device storage', async () => {
    localStorage.setItem(
      'lovecheck_chat_background_v1',
      JSON.stringify({ kind: 'preset', id: 'sunset-horizon' }),
    );

    const routePage = await mount([]);
    expect(routePage.element.dataset.chatBackground).toBe('sunset-horizon');
    expect(routePage.element.classList.contains('has-chat-wallpaper')).toBe(true);
    expect(routePage.element.querySelector<HTMLElement>('.messages-wallpaper-layer')?.style.backgroundImage)
      .toContain('sunset-ocean.jpg');
  });

  it('refreshes immediately from realtime events and when Android resumes the WebView', async () => {
    const first = message('first');
    const incoming = message('incoming');
    const routePage = await mount([first]);

    mocks.getMessages.mockResolvedValue(response([first, incoming]));
    const callsBeforeRealtime = mocks.getMessages.mock.calls.length;
    window.dispatchEvent(new CustomEvent('lovecheck:realtime-event', {
      detail: { type: 'message', messageId: incoming.id },
    }));
    await flush();

    expect(routePage.element.querySelector('[data-message-id="incoming"]')).not.toBeNull();
    const callsAfterRealtime = mocks.getMessages.mock.calls.length;
    expect(callsAfterRealtime).toBeGreaterThan(callsBeforeRealtime);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    mocks.getMessages.mockResolvedValue(response([first, incoming, message('resumed')]));
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();

    expect(routePage.element.querySelector('[data-message-id="resumed"]')).not.toBeNull();
    expect(mocks.getMessages.mock.calls.length).toBeGreaterThan(callsAfterRealtime);
  });

  it('renders a background change as a compact system event and applies remote wallpaper sync', async () => {
    const themeEvent = message('theme-event', true, 'Thúy Hà đã đổi chủ đề thành Đồi lavender');
    themeEvent.systemEvent = {
      kind: 'background_changed',
      backgroundKind: 'preset',
      backgroundId: 'lavender-stars',
      backgroundLabel: 'Đồi lavender',
    };
    const routePage = await mount([themeEvent]);

    const systemEvent = routePage.element.querySelector<HTMLElement>('[data-message-id="theme-event"]')!;
    expect(systemEvent.className).toBe('message-system-event');
    expect(systemEvent.textContent).toContain('Thúy Hà đã đổi chủ đề thành Đồi lavender');
    expect(systemEvent.querySelector('.chat-text-bubble')).toBeNull();

    window.dispatchEvent(new CustomEvent('lovecheck:realtime-event', {
      detail: {
        type: 'chat.background.updated',
        chatBackground: {
          kind: 'preset',
          id: 'sunset-horizon',
          label: 'Hoàng hôn biển',
        },
      },
    }));
    await flush();
    expect(routePage.element.dataset.chatBackground).toBe('sunset-horizon');
  });

  async function mount(data: ChatMessage[], hasMore = false) {
    mocks.getMessages.mockResolvedValue(response(data, hasMore));
    const { renderMessagesPage } = await import('./messages');
    const routePage = renderMessagesPage();
    mountedPages.push(routePage);
    document.body.appendChild(routePage.element);
    routePage.activate?.();
    await flush();
    return routePage;
  }

  it('does not mutate unchanged message content on a realtime reconciliation', async () => {
    const first = message('first');
    const routePage = await mount([first]);
    const bubble = routePage.element.querySelector('.chat-text-bubble')!;
    const records: MutationRecord[] = [];
    const monitor = new MutationObserver((changes) => records.push(...changes));
    monitor.observe(bubble, { childList: true, subtree: true, attributes: true });
    mocks.getMessages.mockResolvedValue(response([{ ...first }]));
    window.dispatchEvent(new CustomEvent('lovecheck:realtime-event', { detail: { type: 'message' } }));
    await flush();
    expect(records).toHaveLength(0);
    monitor.disconnect();
    routePage.destroy?.();
  });

  it('ignores realtime refresh and polling while the route is inactive', async () => {
    const routePage = await mount([message('first')]);
    routePage.deactivate?.();
    const calls = mocks.getMessages.mock.calls.length;
    window.dispatchEvent(new CustomEvent('lovecheck:realtime-event', { detail: { type: 'message' } }));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(mocks.getMessages).toHaveBeenCalledTimes(calls);
    routePage.destroy?.();
  });

  it('coalesces slow polling requests', async () => {
    const routePage = await mount([message('first')]);
    let resolve!: (value: ReturnType<typeof response>) => void;
    mocks.getMessages.mockReturnValue(new Promise((done) => { resolve = done; }));
    const calls = mocks.getMessages.mock.calls.length;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(mocks.getMessages).toHaveBeenCalledTimes(calls + 1);
    resolve(response([]));
    await flush();
    routePage.destroy?.();
  });

  it('preserves chronological order when an older page contains multiple messages', async () => {
    const routePage = await mount([{ ...message('newest'), createdAt: '2026-08-08T10:00:00Z' }], true);
    mocks.getMessages.mockResolvedValue(response([
      { ...message('oldest'), createdAt: '2026-08-08T08:00:00Z' },
      { ...message('middle'), createdAt: '2026-08-08T09:00:00Z' },
    ]));
    const thread = routePage.element.querySelector<HTMLElement>('.messages-thread')!;
    setScrollMetrics(thread, 0);
    thread.dispatchEvent(new Event('scroll'));
    await flush();
    expect(Array.from(thread.querySelectorAll<HTMLElement>('[data-message-id]'), (node) => node.dataset.messageId))
      .toEqual(['oldest', 'middle', 'newest']);
    routePage.destroy?.();
  });

  it('does not submit the same draft twice while sending', async () => {
    const routePage = await mount([]);
    mocks.createMessage.mockReturnValue(new Promise(() => {}));
    routePage.element.querySelector<HTMLTextAreaElement>('#message-input')!.value = 'Chờ mình nhé';
    const form = routePage.element.querySelector('form')!;
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(mocks.createMessage).toHaveBeenCalledTimes(1);
    routePage.destroy?.();
  });

  it('keeps the composer focused through successive sends without cancelling clicks', async () => {
    const routePage = await mount([]);
    const input = routePage.element.querySelector<HTMLTextAreaElement>('#message-input')!;
    const send = routePage.element.querySelector<HTMLButtonElement>('.messages-send')!;
    input.focus();

    for (const text of ['Tin thứ nhất', 'Tin thứ hai']) {
      input.value = text;
      mocks.createMessage.mockResolvedValue(message(text, true, text));
      for (const type of ['pointerdown', 'mousedown']) {
        const down = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 });
        send.dispatchEvent(down);
        expect(down.defaultPrevented).toBe(true);
      }
      send.click();
      expect(document.activeElement).toBe(input);
      await flush();
      expect(document.activeElement).toBe(input);
      expect(input.value).toBe('');
    }
    expect(mocks.createMessage).toHaveBeenCalledTimes(2);
  });

  it('leaves send-button focus behavior alone when the composer is not focused', async () => {
    const routePage = await mount([]);
    const send = routePage.element.querySelector<HTMLButtonElement>('.messages-send')!;
    send.focus();
    const down = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 });
    send.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(send);
  });

  it('does not reopen the keyboard when a pending send finishes after the user leaves the input', async () => {
    const routePage = await mount([]);
    const input = routePage.element.querySelector<HTMLTextAreaElement>('#message-input')!;
    const send = routePage.element.querySelector<HTMLButtonElement>('.messages-send')!;
    let finish!: (value: ChatMessage) => void;
    mocks.createMessage.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    input.value = 'Đang gửi';
    input.focus();
    send.click();
    input.blur();
    finish(message('sent', true));
    await flush();
    expect(document.activeElement).not.toBe(input);
  });

  function setScrollMetrics(thread: HTMLElement, scrollTop: number, scrollHeight = 1000, clientHeight = 200) {
    Object.defineProperties(thread, {
      scrollTop: { configurable: true, writable: true, value: scrollTop },
      scrollHeight: { configurable: true, value: scrollHeight },
      clientHeight: { configurable: true, value: clientHeight },
    });
  }

  it('opens at the bottom once, keeps existing bubble identity, and does not pull a reader down for incoming messages', async () => {
    const first = message('first');
    const routePage = await mount([first]);
    const thread = routePage.element.querySelector<HTMLElement>('.messages-thread')!;
    const original = thread.querySelector<HTMLElement>('[data-message-id="first"]')!;
    setScrollMetrics(thread, 0);
    thread.dispatchEvent(new Event('scroll'));

    const incoming = message('incoming');
    mocks.getMessages.mockResolvedValue(response([first, incoming]));
    await vi.advanceTimersByTimeAsync(10_000);

    expect(thread.querySelector('[data-message-id="first"]')).toBe(original);
    expect(thread.scrollTop).toBe(0);
    const indicator = routePage.element.querySelector<HTMLButtonElement>('.messages-new-indicator')!;
    expect(indicator.hidden).toBe(false);
    expect(indicator.textContent).toContain('1');

    indicator.click();
    expect(indicator.hidden).toBe(true);
    expect(thread.scrollTop).toBe(1000);
  });

  it('follows incoming messages while pinned near the bottom and scrolls back to the latest message on route re-activation', async () => {
    const first = message('first');
    const routePage = await mount([first]);
    const thread = routePage.element.querySelector<HTMLElement>('.messages-thread')!;
    setScrollMetrics(thread, 760);
    thread.dispatchEvent(new Event('scroll'));
    mocks.getMessages.mockResolvedValue(response([first, message('incoming')]));

    await vi.advanceTimersByTimeAsync(10_000);
    expect(thread.scrollTop).toBe(1000);

    // Simulate user scrolling up before leaving the chat tab
    setScrollMetrics(thread, 321);
    thread.dispatchEvent(new Event('scroll'));
    expect(thread.scrollTop).toBe(321);

    // Re-entering the cached chat tab must snap directly to the bottom instead of floating at cached scrollTop
    routePage.deactivate?.();
    routePage.activate?.();
    await flush();
    expect(thread.scrollTop).toBe(1000);
    const indicator = routePage.element.querySelector<HTMLButtonElement>('.messages-new-indicator')!;
    expect(indicator.hidden).toBe(true);
  });

  it('keeps chat pinned to the bottom when media finishes loading right after entering chat', async () => {
    const first = message('first');
    const routePage = await mount([first]);
    const thread = routePage.element.querySelector<HTMLElement>('.messages-thread')!;
    setScrollMetrics(thread, 321, 1000, 200);
    routePage.deactivate?.();
    routePage.activate?.();
    expect(thread.scrollTop).toBe(1000);

    // Image/sticker loads and expands thread height during initial pin window
    setScrollMetrics(thread, 1000, 1420, 200);
    const img = document.createElement('img');
    thread.appendChild(img);
    img.dispatchEvent(new Event('load'));
    expect(thread.scrollTop).toBe(1420);
  });

  it('shows the read receipt only on the latest own message read by the partner', async () => {
    const olderRead = message('older-read', true);
    olderRead.readBy = ['me', 'partner'];
    const newerUnread = message('newer-unread', true);
    newerUnread.readBy = ['me'];
    const routePage = await mount([olderRead, newerUnread]);

    expect(routePage.element.querySelector('[data-message-id="older-read"] .message-read-status')?.textContent)
      .toBe('Đã đọc');
    expect(routePage.element.querySelector('[data-message-id="newer-unread"] .message-read-status')?.textContent)
      .toBe('');
    expect(routePage.element.querySelector('[data-message-id="newer-unread"] .message-read-status')?.hasAttribute('hidden'))
      .toBe(true);
  });

  it('prepends older messages without moving the reader away from the visible anchor', async () => {
    const newest = message('newest');
    mocks.getMessages.mockResolvedValueOnce(response([newest], true))
      .mockResolvedValueOnce(response([message('older')], false));
    const { renderMessagesPage } = await import('./messages');
    const routePage = renderMessagesPage();
    document.body.appendChild(routePage.element);
    routePage.activate?.();
    await flush();
    const thread = routePage.element.querySelector<HTMLElement>('.messages-thread')!;
    Object.defineProperties(thread, {
      scrollTop: { configurable: true, writable: true, value: 0 },
      scrollHeight: {
        configurable: true,
        get: () => 100 + (thread.querySelectorAll('[data-message-id]').length - 1) * 50,
      },
      clientHeight: { configurable: true, value: 80 },
    });

    thread.dispatchEvent(new Event('scroll'));
    await flush();

    expect(thread.querySelector('[data-message-id]')?.getAttribute('data-message-id')).toBe('older');
    expect(thread.scrollTop).toBe(50);
  });

  it('only activates reply on a horizontal swipe past the threshold and resets the bubble on cancel', async () => {
    const routePage = await mount([message('first')]);
    const bubble = routePage.element.querySelector<HTMLElement>('.chat-text-bubble')!;

    bubble.dispatchEvent(pointer('pointerdown', 80, 100));
    bubble.dispatchEvent(pointer('pointermove', 83, 170));
    bubble.dispatchEvent(pointer('pointerup', 83, 170));
    expect(routePage.element.querySelector('.messages-reply-preview')?.hasAttribute('hidden')).toBe(true);

    bubble.dispatchEvent(pointer('pointerdown', 80, 100));
    bubble.dispatchEvent(pointer('pointermove', 145, 102));
    bubble.dispatchEvent(pointer('pointercancel', 145, 102));
    expect(bubble.style.transform).toBe('');
    expect(routePage.element.querySelector('.messages-reply-preview')?.hasAttribute('hidden')).toBe(true);

    bubble.dispatchEvent(pointer('pointerdown', 80, 100));
    bubble.dispatchEvent(pointer('pointermove', 145, 102));
    bubble.dispatchEvent(pointer('pointerup', 145, 102));
    expect(routePage.element.querySelector('.messages-reply-preview')?.hasAttribute('hidden')).toBe(false);
    expect(bubble.style.transform).toBe('');
  });

  it('sends replyToMessageId, renders the quoted optimistic bubble, and lets the user cancel a reply', async () => {
    const original = message('original');
    const routePage = await mount([original]);
    const bubble = routePage.element.querySelector<HTMLElement>('.chat-text-bubble')!;
    expect(routePage.element.querySelector('.message-reply-action')).toBeNull();
    bubble.dispatchEvent(pointer('pointerdown', 80, 100));
    bubble.dispatchEvent(pointer('pointermove', 145, 102));
    bubble.dispatchEvent(pointer('pointerup', 145, 102));
    expect(routePage.element.querySelector('.messages-reply-preview')?.textContent).toContain('Partner');

    const input = routePage.element.querySelector<HTMLInputElement>('#message-input')!;
    input.value = 'Đúng rồi';
    const sent = message('sent', true, 'Đúng rồi');
    sent.replyTo = {
      messageId: 'original', senderId: 'partner', senderName: 'Partner', type: 'text', textSnippet: 'original',
    };
    mocks.createMessage.mockResolvedValue(sent);
    routePage.element.querySelector<HTMLFormElement>('.messages-composer')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await flush();

    expect(mocks.createMessage).toHaveBeenCalledWith(expect.objectContaining({ replyToMessageId: 'original' }));
    expect(routePage.element.querySelector('[data-message-id="sent"] .message-quote')).not.toBeNull();
    expect(routePage.element.querySelector('.messages-reply-preview')?.hasAttribute('hidden')).toBe(true);

    bubble.dispatchEvent(pointer('pointerdown', 80, 100));
    bubble.dispatchEvent(pointer('pointermove', 145, 102));
    bubble.dispatchEvent(pointer('pointerup', 145, 102));
    routePage.element.querySelector<HTMLButtonElement>('.messages-reply-cancel')?.click();
    expect(routePage.element.querySelector('.messages-reply-preview')?.hasAttribute('hidden')).toBe(true);
  });

  it('opens the Glass Bottom Sheet with 6 reactions and contextual actions on long press', async () => {
    const routePage = await mount([message('own-message', true, 'Tin nhắn của mình')]);
    const bubble = routePage.element.querySelector<HTMLElement>('.chat-text-bubble')!;

    bubble.dispatchEvent(pointer('pointerdown', 80, 100));
    await vi.advanceTimersByTimeAsync(520);
    // Android WebView fires contextmenu right after 480ms long-press; must not double-stack sheets
    bubble.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    const sheets = document.querySelectorAll('.c-msg-action-sheet');
    expect(sheets).toHaveLength(1);
    const sheet = sheets[0] as HTMLElement;
    const sheetBody = sheet.querySelector<HTMLElement>('.c-sheet__body')!;
    expect(sheet.style.display).toBe('block');
    expect(sheet.style.maxHeight).toMatch(/^\d+px$/);
    expect(sheetBody.style.display).toBe('block');
    expect(sheetBody.style.maxHeight).toMatch(/^\d+px$/);
    expect(sheet.querySelectorAll('.c-msg-sheet-react-btn')).toHaveLength(6);
    expect(sheet.querySelector('[data-msg-action="reply"]')?.textContent).toContain('Trả lời tin nhắn');
    expect(sheet.querySelector('[data-msg-action="copy"]')?.textContent).toContain('Sao chép tin nhắn');
    expect(sheet.querySelector('[data-msg-action="edit"]')?.textContent).toContain('Chỉnh sửa tin nhắn');
    expect(sheet.querySelector('[data-msg-action="delete"]')?.textContent).toContain('Thu hồi tin nhắn');

    bubble.dispatchEvent(pointer('pointerup', 80, 100));
    bubble.click();
    expect(document.querySelectorAll('.c-msg-action-sheet')).toHaveLength(1);
  });

  it('shows an edited tag and reveals the previous text history on demand', async () => {
    const edited = message('edited', true, 'Phiên bản hiện tại');
    edited.editedAt = '2026-08-20T10:05:00.000Z';
    edited.editHistory = [{ text: 'Phiên bản trước', editedAt: '2026-08-20T10:00:00.000Z' }];
    const routePage = await mount([edited]);

    const tag = routePage.element.querySelector<HTMLButtonElement>('.message-edited-tag')!;
    const history = routePage.element.querySelector<HTMLElement>('.message-edit-history')!;
    expect(tag.hidden).toBe(false);
    expect(history.hidden).toBe(true);

    tag.click();
    expect(history.hidden).toBe(false);
    expect(history.textContent).toContain('Lịch sử chỉnh sửa');
    expect(history.textContent).toContain('Phiên bản trước');
    expect(history.textContent).toContain('Ẩn lịch sử chỉnh sửa');
  });

  it('renders a thumbnail when replying to an image message', async () => {
    const photo = message('photo', false);
    photo.type = 'image';
    photo.imageUrl = '/uploads/photo.jpg';
    const reply = message('reply', true, 'Xem này');
    reply.replyTo = {
      messageId: photo.id,
      senderId: photo.senderId,
      senderName: photo.senderName,
      type: 'image',
      mediaUrl: photo.imageUrl,
    };
    const routePage = await mount([photo, reply]);

    const thumbnail = routePage.element.querySelector<HTMLImageElement>('[data-message-id="reply"] .message-quote-thumb');
    expect(thumbnail?.getAttribute('src')).toBe('/uploads/photo.jpg');
    expect(thumbnail?.getAttribute('alt')).toBe('Ảnh được trả lời');
  });

  it('opens the full-size viewer when a message photo is clicked', async () => {
    const photo = message('photo', false);
    photo.type = 'image';
    photo.imageUrl = '/uploads/photo.jpg';
    const routePage = await mount([photo]);
    routePage.element.querySelector<HTMLImageElement>('[data-message-id="photo"] .chat-bubble.has-photo > img')?.click();

    expect(mocks.openMessageImageViewer).toHaveBeenCalledWith('/uploads/photo.jpg', 'photo');
  });

  it('keeps photo reactions outside the media frame so they cannot change its aspect ratio', async () => {
    const photo = message('reacted-photo', false);
    photo.type = 'image';
    photo.imageUrl = '/uploads/photo.jpg';
    photo.reactions = [{ type: '❤️', count: 1, reactedByMe: false }];
    const routePage = await mount([photo]);

    const mediaFrame = routePage.element.querySelector<HTMLElement>('[data-message-id="reacted-photo"] .chat-bubble.has-photo')!;
    const reactions = routePage.element.querySelector<HTMLElement>('[data-message-id="reacted-photo"] .message-reactions')!;
    expect(mediaFrame.contains(reactions)).toBe(false);
    expect(reactions.parentElement?.classList.contains('chat-checkin')).toBe(true);
  });

  it('scrolls to an already loaded quoted original and cleans polling on destroy', async () => {
    const original = message('original');
    const reply = message('reply', true, 'reply');
    reply.replyTo = {
      messageId: 'original', senderId: 'partner', senderName: 'Partner', type: 'text', textSnippet: 'original',
    };
    const routePage = await mount([original, reply]);
    const thread = routePage.element.querySelector<HTMLElement>('.messages-thread')!;
    const originalElement = routePage.element.querySelector<HTMLElement>('[data-message-id="original"]')!;
    setScrollMetrics(thread, 0);
    thread.scrollTo = vi.fn();
    vi.spyOn(thread, 'getBoundingClientRect').mockReturnValue({ top: 0, height: 200 } as DOMRect);
    vi.spyOn(originalElement, 'getBoundingClientRect').mockReturnValue({ top: 300, height: 40 } as DOMRect);
    routePage.element.querySelector<HTMLButtonElement>('[data-message-id="reply"] .message-quote')?.click();
    expect(thread.scrollTo).toHaveBeenCalledWith({ top: 220, behavior: 'smooth' });

    routePage.destroy?.();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(mocks.getMessages).toHaveBeenCalledTimes(1);
  });

  it('renders a referenced memory card and scrolls to chat photo when it is selected', async () => {
    const photoMsg = message('photo-msg');
    photoMsg.type = 'image';
    photoMsg.imageUrl = '/photo.jpg';

    const shared = message('shared');
    shared.referencedCheckin = {
      checkinId: 'memory-1', ownerId: 'partner', ownerName: 'Partner', type: 'photo', caption: 'Ngày đầu tiên', imageUrl: '/photo.jpg', createdAt: shared.createdAt,
    };
    const routePage = await mount([photoMsg, shared]);
    const thread = routePage.element.querySelector<HTMLElement>('.messages-thread')!;
    const photoElement = routePage.element.querySelector<HTMLElement>('[data-message-id="photo-msg"]')!;
    setScrollMetrics(thread, 100, 1200, 300);
    thread.scrollTo = vi.fn();
    vi.spyOn(thread, 'getBoundingClientRect').mockReturnValue({ top: 0, height: 300 } as DOMRect);
    vi.spyOn(photoElement, 'getBoundingClientRect').mockReturnValue({ top: 400, height: 120 } as DOMRect);

    const card = routePage.element.querySelector<HTMLButtonElement>('.message-referenced-checkin')!;
    expect(card.textContent).toContain('Kỷ niệm');
    expect(card.querySelector('img')?.getAttribute('src')).toBe('/photo.jpg');
    card.click();
    expect(thread.scrollTo).toHaveBeenCalledWith({ top: 410, behavior: 'smooth' });
  });

  it('sends a chat photo through CheckIn so the returned topic appears in both domains', async () => {
    const routePage = await mount([]);
    const file = new File(['photo'], 'photo.jpg', { type: 'image/jpeg' });
    mocks.processImage.mockResolvedValue({ file, preview: 'blob:photo' });
    const photoInput = routePage.element.querySelector<HTMLInputElement>('#message-photo')!;
    Object.defineProperty(photoInput, 'files', { configurable: true, value: [file] });
    photoInput.dispatchEvent(new Event('change'));
    await flush();
    expect(mocks.processImage).toHaveBeenCalledWith(file, { maxSize: 2560, quality: 0.92 });

    const sent = {
      ...message('photo-topic', true, 'Đi chơi nhé'),
      type: 'image' as const,
      imageUrl: '/uploads/photo.jpg',
      referencedCheckin: {
        checkinId: 'checkin-photo', ownerId: 'me', ownerName: 'Me', type: 'photo' as const, imageUrl: '/uploads/photo.jpg', createdAt: '2026-07-17T10:00:00.000Z',
      },
    };
    mocks.createCheckin.mockResolvedValue({ checkIn: {}, chatMessage: sent });
    routePage.element.querySelector<HTMLInputElement>('#message-input')!.value = 'Đi chơi nhé';
    routePage.element.querySelector<HTMLFormElement>('.messages-composer')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await flush();

    const payload = mocks.createCheckin.mock.calls[0][0] as FormData;
    expect(payload.get('type')).toBe('photo');
    expect(payload.get('caption')).toBe('Đi chơi nhé');
    expect(routePage.element.querySelector('[data-message-id="photo-topic"] img')?.getAttribute('src')).toBe('/uploads/photo.jpg');
  });

  it('groups consecutive sender messages, marks emoji-only messages, renders bespoke SVG reaction picker, and toggles typing bubble', async () => {
    const m1 = { ...message('g1', false, 'Chào em'), createdAt: '2026-08-08T10:00:00.000Z', updatedAt: '2026-08-08T10:00:00.000Z' };
    const m2 = { ...message('g2', false, 'Ăn tối chưa?'), createdAt: '2026-08-08T10:01:00.000Z', updatedAt: '2026-08-08T10:01:00.000Z' };
    const m3 = { ...message('g3', true, '❤️❤️'), createdAt: '2026-08-08T10:02:00.000Z', updatedAt: '2026-08-08T10:02:00.000Z' };
    const routePage = await mount([m1, m2, m3]);

    expect(routePage.element.querySelector('[data-message-id="g1"]')?.classList.contains('is-group-first')).toBe(true);
    expect(routePage.element.querySelector('[data-message-id="g2"]')?.classList.contains('is-group-last')).toBe(true);
    expect(routePage.element.querySelector('[data-message-id="g3"]')?.classList.contains('is-emoji-only')).toBe(true);

    const bubble = routePage.element.querySelector<HTMLElement>('[data-message-id="g1"] .chat-text-bubble')!;
    bubble.dispatchEvent(pointer('pointerdown', 80, 100));
    await vi.advanceTimersByTimeAsync(520);
    const reactionButtons = document.querySelectorAll('.c-msg-action-sheet .c-msg-sheet-react-btn');
    expect(reactionButtons.length).toBe(6);

    const typingBubble = routePage.element.querySelector<HTMLElement>('.messages-typing-bubble')!;
    expect(typingBubble.hidden).toBe(true);
    window.dispatchEvent(new CustomEvent('lovecheck:realtime-event', {
      detail: { type: 'message.typing', isTyping: true, senderName: 'Partner' },
    }));
    expect(typingBubble.hidden).toBe(false);
    await vi.advanceTimersByTimeAsync(5_100);
    expect(typingBubble.hidden).toBe(true);
  });

  it('attaches a pasted screenshot to composer preview and renders sticker bubbles at frame 0', async () => {
    const stickerMsg: ChatMessage = {
      ...message('sticker-1', false, ''),
      type: 'image',
      imageUrl: '/uploads/stickers/love-hug.webp',
    };
    const routePage = await mount([stickerMsg]);

    const stickerRow = routePage.element.querySelector<HTMLElement>('[data-message-id="sticker-1"]')!;
    expect(stickerRow.classList.contains('chat-sticker-message')).toBe(true);
    expect(stickerRow.querySelector('.chat-bubble.is-sticker')).not.toBeNull();

    const screenshot = new File(['png-bytes'], 'Screenshot_20261128.png', { type: 'image/png' });
    mocks.processImage.mockResolvedValue({ file: screenshot, preview: 'blob:pasted-screenshot' });

    const input = routePage.element.querySelector<HTMLTextAreaElement>('#message-input')!;
    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: {
        files: [screenshot],
        items: [],
        getData: () => '',
      },
    });
    input.dispatchEvent(pasteEvent);
    await flush();

    expect(mocks.processImage).toHaveBeenCalledWith(screenshot, { maxSize: 2560, quality: 0.92 });
    const preview = routePage.element.querySelector<HTMLElement>('.messages-photo-preview')!;
    expect(preview.hidden).toBe(false);
    expect(preview.querySelector('img')?.getAttribute('src')).toBe('blob:pasted-screenshot');

    const liveSticker: ChatMessage = {
      ...message('sticker-live', true, ''),
      type: 'image',
      imageUrl: '/uploads/stickers/kiss.webp',
    };
    window.dispatchEvent(new CustomEvent('lovecheck:sticker-created', { detail: { message: liveSticker } }));
    await flush();

    const liveRow = routePage.element.querySelector<HTMLElement>('[data-message-id="sticker-live"]')!;
    expect(liveRow).not.toBeNull();
    expect(liveRow.classList.contains('chat-sticker-message')).toBe(true);
    expect(liveRow.querySelector('.chat-bubble.is-sticker')).not.toBeNull();
  });

  it('toggles collapsible message search, queries backend, and jumps to selected match', async () => {
    const targetMsg = message('m-found', false, 'Hẹn nhau ở Hồ Tây lúc 7 giờ');
    const routePage = await mount([message('m-1', true, 'Chào em'), targetMsg]);
    mocks.searchMessages.mockResolvedValue([
      {
        id: targetMsg.id,
        senderId: targetMsg.senderId,
        senderName: targetMsg.senderName,
        text: targetMsg.text ?? '',
        createdAt: targetMsg.createdAt,
      },
    ]);

    const searchBtn = routePage.element.querySelector<HTMLButtonElement>('[data-messages-action="search"]')!;
    const searchBar = routePage.element.querySelector<HTMLElement>('.messages-search-bar')!;
    const searchInput = routePage.element.querySelector<HTMLInputElement>('.messages-search-input')!;

    expect(searchBar.hidden).toBe(true);
    searchBtn.click();
    expect(searchBar.hidden).toBe(false);

    searchInput.value = 'hồ tây';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(320);
    await flush();

    expect(mocks.searchMessages).toHaveBeenCalledWith('hồ tây', 30);
    const resultBtn = routePage.element.querySelector<HTMLButtonElement>('.messages-search-item')!;
    expect(resultBtn).not.toBeNull();
    expect(resultBtn.textContent).toContain('Hồ Tây');

    const thread = routePage.element.querySelector<HTMLElement>('.messages-thread')!;
    thread.scrollTo = vi.fn();
    resultBtn.click();
    expect(searchBar.hidden).toBe(true);
  });

  it('shows @boi badge on AI replies, suggests @boi chip on @, and offers photo album/download actions in Glass Bottom Sheet', async () => {
    const aiReply: ChatMessage = {
      ...message('ai-1', false, 'Hai đứa đi ăn lẩu bò đi nha!'),
      senderId: 'system_bot_boi',
      senderName: 'Boi',
      isAi: true,
    };
    const photoMsg: ChatMessage = {
      ...message('photo-2', false, ''),
      type: 'image',
      imageUrl: 'https://api.couple.io.vn/api/media/s/1999999999/abc/messages/2026-12/pic.jpg?sc=c%3Acouple',
    };
    const routePage = await mount([aiReply, photoMsg]);

    // @boi bubble badge
    const aiRow = routePage.element.querySelector<HTMLElement>('[data-message-id="ai-1"]')!;
    expect(aiRow.classList.contains('is-ai-boi')).toBe(true);
    expect(aiRow.querySelector('.chat-ai-badge')?.textContent).toContain('Boi · AI');

    // @ mention quick-insert chip
    const input = routePage.element.querySelector<HTMLTextAreaElement>('#message-input')!;
    const boiSuggest = routePage.element.querySelector<HTMLElement>('.messages-boi-suggest')!;
    expect(boiSuggest.hidden).toBe(true);
    input.value = '@b';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(boiSuggest.hidden).toBe(false);
    routePage.element.querySelector<HTMLButtonElement>('[data-insert-boi]')!.click();
    expect(input.value).toBe('boi ');
    expect(boiSuggest.hidden).toBe(true);

    // Photo long-press sheet has "Thêm vào Album chung" + "Lưu ảnh chất lượng gốc"
    const photoFrame = routePage.element.querySelector<HTMLElement>('[data-message-id="photo-2"] .chat-bubble.has-photo')!;
    photoFrame.dispatchEvent(pointer('pointerdown', 60, 60));
    await vi.advanceTimersByTimeAsync(520);

    const sheet = document.querySelector('.c-msg-action-sheet')!;
    expect(sheet.querySelector('.c-msg-sheet-reacts')).not.toBeNull();
    expect(sheet.querySelector('.c-msg-sheet-board')).not.toBeNull();
    expect(sheet.querySelector('[data-msg-action="album"]')?.textContent).toContain('Thêm vào Album chung');
    const downloadRow = sheet.querySelector<HTMLButtonElement>('[data-msg-action="download"]')!;
    expect(downloadRow.textContent).toContain('Lưu ảnh chất lượng gốc');
    downloadRow.click();
    await flush();
    expect(mocks.downloadPrivateMedia).toHaveBeenCalledWith(
      photoMsg.imageUrl,
      expect.objectContaining({ fileName: expect.stringContaining('.jpg') }),
    );
  });

  it('clears input immediately for continuous messaging without wiping in-progress drafts and preserves FIFO send order', async () => {
    const routePage = await mount([]);
    const input = routePage.element.querySelector<HTMLTextAreaElement>('#message-input')!;
    const send = routePage.element.querySelector<HTMLButtonElement>('.messages-send')!;
    const form = routePage.element.querySelector<HTMLFormElement>('.messages-composer')!;

    const resolvers: Array<(value: ChatMessage) => void> = [];
    mocks.createMessage.mockImplementation(
      () => new Promise<ChatMessage>((resolve) => { resolvers.push(resolve); }),
    );

    // Send first message while network is slow
    input.focus();
    input.value = 'Tin 1';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    // Composer clears at 0ms and stays unlocked so user can immediately type the next message
    expect(input.value).toBe('');
    expect(send.disabled).toBe(false);
    expect(mocks.createMessage).toHaveBeenCalledTimes(1);
    expect(routePage.element.querySelectorAll('[data-message-id]').length).toBe(1);

    // User immediately types and sends a 2nd message AND starts drafting a 3rd before 1st finishes
    input.value = 'Tin 2';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(input.value).toBe('');
    expect(routePage.element.querySelectorAll('[data-message-id]').length).toBe(2);
    // Strict FIFO queue: 2nd API call waits for 1st so server timestamps never flip
    expect(mocks.createMessage).toHaveBeenCalledTimes(1);

    input.value = 'Đang gõ dở tin 3...';

    // 1st API call resolves: MUST NOT clear the in-progress draft in #message-input!
    const mut1 = mocks.createMessage.mock.calls[0][0].clientMutationId as string;
    resolvers[0]({ ...message('srv-1', true, 'Tin 1'), clientMutationId: mut1 });
    await flush();

    expect(input.value).toBe('Đang gõ dở tin 3...');
    expect(mocks.createMessage).toHaveBeenCalledTimes(2);
    expect(mocks.createMessage.mock.calls[1][0].text).toBe('Tin 2');

    // Simulate realtime refresh already reconciling 2nd message before its POST resolves -> no duplicate bubble
    const mut2 = mocks.createMessage.mock.calls[1][0].clientMutationId as string;
    const srv2: ChatMessage = { ...message('srv-2', true, 'Tin 2'), clientMutationId: mut2 };
    mocks.getMessages.mockResolvedValue(response([{ ...message('srv-1', true, 'Tin 1'), clientMutationId: mut1 }, srv2]));
    window.dispatchEvent(new CustomEvent('lovecheck:realtime-event', { detail: { type: 'message', messageId: 'srv-2' } }));
    await flush();

    resolvers[1](srv2);
    await flush();

    expect(routePage.element.querySelectorAll('[data-message-id="srv-2"]')).toHaveLength(1);
    expect(routePage.element.querySelectorAll('[data-message-id]')).toHaveLength(2);
    expect(input.value).toBe('Đang gõ dở tin 3...');
  });
});