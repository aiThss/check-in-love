import '../../styles/20-pages/chat-layout.css';
import '../../styles/20-pages/chat-bubbles.css';
import '../../styles/20-pages/chat-menus.css';
import { getSharedChatBackground, updateSharedChatBackground } from '../../api/chat-background';
import { createCheckin } from '../../api/checkins';
import { enqueueMessage, flushMessageOutbox, type QueuedMessage } from '../../api/message-outbox';
import {
  createMessage,
  createVoiceMessage,
  getMessageContext,
  getMessages,
  mapChatMessage,
  type MessageSearchResult,
  type PartnerPresenceState,
} from '../../api/messages';
import type { ChatBackgroundSnapshot, ChatMessage } from '../../api/types';
import { openCamera, processImage, revokePreviewUrl } from '../../components/camera';
import { openMessageImageViewer } from '../../components/message-image-viewer';
import { closeModal } from '../../components/modal';
import { showToast } from '../../components/toast';
import type { RoutePage } from '../../router';
import { store } from '../../store/index';
import { createSkeleton } from '../../ui/feedback';
import { triggerHaptic } from '../../ui/haptics';
import { iconMarkup } from '../../ui/icons/icons';
import { isReducedMotionActive } from '../../ui/theme/index';
import { createAvatar } from '../../ui/primitives';
import { enhanceSendButton } from '../../ui/send-button';
import { createVnDishArt } from '../../ui/vn-icon';
import { createVoiceRecorderBar, type VoiceRecorderController } from '../../ui/voice-recorder';
import { stopActiveVoicePlayback } from '../../ui/voice-player';
import {
  extractImageFromDataTransfer,
} from '../../utils/message-sticker-input';
import {
  readChatBackground,
  saveChatBackground,
  type ChatBackgroundSelection,
} from '../../utils/message-background';
import {
  createMessageView,
  optionalMessageApiFunction,
  patchView,
  renderReadStatus,
  updateDeliveryIcon,
  wasReadByPartner,
  type BubbleFactoryContext,
  type MessageView,
} from './bubble';
import {
  decorateThreadGrouping,
  escapeHtml,
  formatMessageTime,
  getLatestActivityTime,
  replySummary,
} from './format';
import { createTypingIndicator } from './typing';
import {
  applyChatBackground,
  openChatBackgroundModal,
  selectionFromSharedBackground,
} from './wallpaper';
import { createChatStickerPicker } from './sticker-picker';

export { formatMessageTime };

function createMessagesEmptyState(): HTMLElement {
  const empty = document.createElement('div');
  empty.className = 'messages-empty';

  const artWrap = document.createElement('div');
  artWrap.className = 'messages-empty-art';
  artWrap.appendChild(
    createVnDishArt('ca-phe-trung', {
      size: 64,
      alt: 'Tách cà phê trứng Hà Nội',
      fallbackIcon: 'chat',
    }),
  );

  const title = document.createElement('strong');
  title.className = 'messages-empty-title';
  title.textContent = 'Bắt đầu câu chuyện hôm nay';

  const copy = document.createElement('p');
  copy.className = 'messages-empty-copy';
  copy.textContent = 'Gửi một điều nhỏ đầu tiên hoặc thả con dấu món ngon cho người ấy nhé.';

  empty.append(artWrap, title, copy);
  return empty;
}

const NEAR_BOTTOM_DISTANCE = 80;
const POLL_INTERVAL = 10_000;

function formatLastSeenLabel(lastSeenAt: string | null): string {
  if (!lastSeenAt) return '';
  const ts = Date.parse(lastSeenAt);
  if (Number.isNaN(ts)) return '';
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60_000));
  if (diffMin < 1) return 'Vừa mới hoạt động';
  if (diffMin < 60) return `Hoạt động ${diffMin} phút trước`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `Hoạt động ${diffHours} giờ trước`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Hoạt động hôm qua';
  return `Hoạt động ${diffDays} ngày trước`;
}

interface PendingReply {
  messageId: string;
  senderName: string;
  type: ChatMessage['type'];
  textSnippet?: string;
  mediaThumbnailUrl?: string;
}

interface ScrollState {
  initialized: boolean;
  isNearBottom: boolean;
  pendingIncomingCount: number;
  isLoadingOlder: boolean;
}

interface PendingShare {
  text?: string;
  files?: Array<{ blob: Blob; name?: string; type?: string }>;
}

interface AndroidPendingShare {
  text?: string;
  images?: Array<{ dataUrl: string; name?: string; type?: string }>;
}

function readAndroidPendingShare(): AndroidPendingShare | null {
  try {
    const raw = window.LoveCheckAndroid?.getPendingShareData?.();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AndroidPendingShare;
    return parsed.text || parsed.images?.length ? parsed : null;
  } catch {
    return null;
  }
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob | null> {
  try {
    const response = await fetch(dataUrl);
    return await response.blob();
  } catch {
    return null;
  }
}

async function consumePendingShare(): Promise<PendingShare | null> {
  if (!new URLSearchParams(window.location.search).has('share')) return null;
  if (!('serviceWorker' in navigator)) return null;
  try {
    const registration = await navigator.serviceWorker.ready;
    const worker = navigator.serviceWorker.controller ?? registration.active;
    if (!worker) return null;
    return await new Promise<PendingShare | null>((resolve) => {
      const channel = new MessageChannel();
      const timeout = window.setTimeout(() => resolve(null), 2_000);
      channel.port1.onmessage = (event) => {
        window.clearTimeout(timeout);
        resolve((event.data as PendingShare | null) ?? null);
      };
      worker.postMessage({ type: 'GET_PENDING_SHARE' }, [channel.port2]);
    });
  } catch {
    return null;
  }
}

export function renderMessagesPage(): RoutePage {
  const page = document.createElement('div');
  page.className = 'page messages-page animate-fade-in';

  if (document.documentElement.classList.contains('android-wrapper')) {
    const stableViewportHeight = 'var(--app-viewport-height, 100vh)';
    page.style.minHeight = stableViewportHeight;
    page.style.height = stableViewportHeight;
    page.style.maxHeight = stableViewportHeight;
  }

  const stateUser = store.get().user;
  const partnerName = stateUser?.partnerName || 'Người ấy';

  page.innerHTML = `
    <div class="messages-wallpaper-layer" aria-hidden="true"></div>
    <header class="messages-header">
      <div class="messages-header-identity">
        <span class="messages-partner-avatar-slot"></span>
        <div class="messages-header-copy">
          <strong class="messages-eyebrow">${escapeHtml(partnerName)}</strong>
          <span class="messages-presence" aria-live="polite"></span>
        </div>
      </div>
      <div class="messages-header-actions">
        <button
          class="messages-header-action-btn"
          type="button"
          data-messages-action="background"
          aria-label="Đổi nền chat"
          title="Đổi nền chat"
        >
          ${iconMarkup('palette', { size: 20 })}
        </button>
        <button
          class="messages-header-action-btn"
          type="button"
          data-messages-action="search"
          aria-label="Tìm kiếm tin nhắn"
          aria-expanded="false"
          title="Tìm kiếm tin nhắn"
        >
          ${iconMarkup('search', { size: 20 })}
        </button>
      </div>
    </header>
    <div class="messages-search-bar" hidden role="search" aria-label="Tìm kiếm trong cuộc trò chuyện">
      <div class="messages-search-input-wrap">
        <span class="messages-search-icon" aria-hidden="true">${iconMarkup('search', { size: 16 })}</span>
        <input
          type="search"
          class="messages-search-input"
          placeholder="Tìm tin nhắn..."
          aria-label="Từ khóa tìm kiếm tin nhắn"
          autocomplete="off"
          spellcheck="false"
        />
        <span class="messages-search-count" hidden></span>
        <button type="button" class="messages-search-close" aria-label="Đóng tìm kiếm">
          ${iconMarkup('close', { size: 16 })}
        </button>
      </div>
      <div class="messages-search-results" hidden role="listbox" aria-label="Kết quả tìm kiếm tin nhắn"></div>
    </div>
    <main class="messages-thread" aria-live="polite" aria-label="Cuộc trò chuyện"></main>
    <button class="messages-new-indicator" type="button" hidden aria-live="polite" aria-label="Đến tin nhắn mới nhất"></button>
    <div class="messages-attach-backdrop" hidden></div>
    <form class="messages-composer" autocomplete="off">
      <div class="messages-boi-suggest" hidden>
        <button type="button" class="messages-boi-chip" data-insert-boi>
          ${iconMarkup('sparkle', { size: 16 })}
          <span><strong>boi</strong> — Gọi Boi AI (hỏi thời tiết, ăn gì, vẽ ảnh...)</span>
        </button>
      </div>
      <div class="messages-reply-preview" hidden></div>
      <div class="messages-attach-menu" hidden role="dialog" aria-label="Tùy chọn đính kèm">
        <button type="button" class="messages-attach-item" data-attach="camera">
          <span class="messages-attach-icon">${iconMarkup('camera', { size: 20 })}</span>
          <div class="messages-attach-info">
            <strong>Chụp check-in</strong>
            <small>Mở máy ảnh chụp khoảnh khắc</small>
          </div>
        </button>
        <button type="button" class="messages-attach-item" data-attach="gallery">
          <span class="messages-attach-icon">${iconMarkup('gallery', { size: 20 })}</span>
          <div class="messages-attach-info">
            <strong>Chọn ảnh</strong>
            <small>Từ thư viện ảnh chất lượng 2K</small>
          </div>
        </button>
      </div>
      <div class="messages-composer-row">
        <input id="message-photo" type="file" accept="image/*" hidden />
        <button class="messages-photo-button" type="button" aria-label="Mở tùy chọn đính kèm" aria-expanded="false">
          ${iconMarkup('attach', { size: 20 })}
        </button>
        <div class="messages-input-wrap">
          <div class="messages-photo-preview" hidden></div>
          <textarea
            id="message-input"
            name="chat_message_input"
            rows="1"
            maxlength="1000"
            placeholder="Nhắn điều nhỏ bé cho người ấy..."
            aria-label="Nội dung tin nhắn"
            autocomplete="off"
            autocorrect="off"
            autocapitalize="sentences"
            spellcheck="false"
          ></textarea>
        </div>
        <span class="messages-sticker-button-slot"></span>
        <button class="messages-voice-button" type="button" aria-label="Ghi âm lời nhắn giọng nói" title="Ghi âm tối đa 60 giây">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="9" y="3" width="6" height="11" rx="3"/>
            <path d="M5 11a7 7 0 0 0 14 0"/>
            <path d="M12 18v3M8.5 21h7"/>
          </svg>
        </button>
        <button class="messages-send" type="submit" aria-label="Gửi tin nhắn">
          ${iconMarkup('send', { size: 20 })}
        </button>
      </div>
      <div class="messages-voice-slot" hidden></div>
    </form>
  `;

  const avatarSlot = page.querySelector<HTMLElement>('.messages-partner-avatar-slot')!;
  const partnerAvatarEl = createAvatar({
    name: partnerName,
    src: stateUser?.partnerAvatarUrl ?? null,
    size: 'sm',
    presence: 'offline',
  });
  const partnerPresenceDot = partnerAvatarEl.querySelector<HTMLElement>('.c-avatar__presence');
  if (partnerPresenceDot) partnerPresenceDot.hidden = true;
  avatarSlot.replaceWith(partnerAvatarEl);

  const thread = page.querySelector<HTMLElement>('.messages-thread')!;
  const indicator = page.querySelector<HTMLButtonElement>('.messages-new-indicator')!;
  const form = page.querySelector<HTMLFormElement>('.messages-composer')!;
  const replyPreview = page.querySelector<HTMLElement>('.messages-reply-preview')!;
  const messageInput = page.querySelector<HTMLTextAreaElement>('#message-input')!;
  const photoInput = page.querySelector<HTMLInputElement>('#message-photo')!;
  const photoButton = page.querySelector<HTMLButtonElement>('.messages-photo-button')!;
  const attachBackdrop = page.querySelector<HTMLElement>('.messages-attach-backdrop')!;
  const attachMenu = page.querySelector<HTMLElement>('.messages-attach-menu')!;
  const preview = page.querySelector<HTMLElement>('.messages-photo-preview')!;
  const sendButton = page.querySelector<HTMLButtonElement>('.messages-send')!;
  const voiceButton = page.querySelector<HTMLButtonElement>('.messages-voice-button')!;
  const voiceSlot = page.querySelector<HTMLElement>('.messages-voice-slot')!;
  const composerRow = page.querySelector<HTMLElement>('.messages-composer-row')!;
  let activeVoiceRecorder: VoiceRecorderController | null = null;

  const closeVoiceRecorder = (): void => {
    activeVoiceRecorder?.destroy();
    activeVoiceRecorder = null;
    voiceSlot.replaceChildren();
    voiceSlot.hidden = true;
    composerRow.hidden = false;
  };

  voiceButton.addEventListener('click', () => {
    if (activeVoiceRecorder) return;
    stickerPicker.close();
    attachMenu.hidden = true;
    attachBackdrop.hidden = true;
    composerRow.hidden = true;
    voiceSlot.hidden = false;
    activeVoiceRecorder = createVoiceRecorderBar({
      maxDurationSec: 60,
      confirmLabel: 'Gửi',
      onCancel: () => closeVoiceRecorder(),
      onConfirm: async (clip) => {
        try {
          const sent = await createVoiceMessage({
            audio: clip.file,
            durationMs: clip.durationMs,
            waveform: clip.waveform,
            replyToMessageId: pendingReply?.messageId,
            clientMutationId: `voice-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
          });
          pendingReply = null;
          replyPreview.hidden = true;
          replyPreview.replaceChildren();
          closeVoiceRecorder();
          mergeMessages([sent], 'refresh');
          scrollToBottom('send');
          triggerHaptic('confirm');
        } catch (err) {
          showToast((err as Error).message || 'Không gửi được tin nhắn giọng nói', 'error');
          throw err;
        }
      },
    });
    voiceSlot.replaceChildren(activeVoiceRecorder.element);
  });
  const sendCtrl = enhanceSendButton(sendButton, {
    size: 'md',
    shakeTarget: form.querySelector<HTMLElement>('.messages-composer-row'),
    flightArc: true,
  });
  const stickerPicker = createChatStickerPicker({
    onOpen: () => {
      photoButton.setAttribute('aria-expanded', 'false');
      attachMenu.hidden = true;
      attachBackdrop.hidden = false;
    },
    onClose: () => {
      if (attachMenu.hidden) {
        attachBackdrop.hidden = true;
      }
    },
    onInsertEmoji: (emoji) => {
      const start = messageInput.selectionStart ?? messageInput.value.length;
      const end = messageInput.selectionEnd ?? messageInput.value.length;
      const before = messageInput.value.slice(0, start);
      const after = messageInput.value.slice(end);
      messageInput.value = `${before}${emoji}${after}`;
      const nextCaret = start + emoji.length;
      if (typeof messageInput.setSelectionRange === 'function') {
        messageInput.setSelectionRange(nextCaret, nextCaret);
      }
      messageInput.dispatchEvent(new Event('input', { bubbles: true }));
    },
  });
  form.insertBefore(stickerPicker.popover, form.querySelector('.messages-composer-row'));
  page.querySelector('.messages-sticker-button-slot')?.replaceWith(stickerPicker.button);
  const presence = page.querySelector<HTMLElement>('.messages-presence')!;
  const backgroundActionButton = page.querySelector<HTMLButtonElement>('[data-messages-action="background"]')!;
  const searchActionButton = page.querySelector<HTMLButtonElement>('[data-messages-action="search"]')!;
  const searchBar = page.querySelector<HTMLElement>('.messages-search-bar')!;
  const searchInput = page.querySelector<HTMLInputElement>('.messages-search-input')!;
  const searchCount = page.querySelector<HTMLElement>('.messages-search-count')!;
  const searchCloseButton = page.querySelector<HTMLButtonElement>('.messages-search-close')!;
  const searchResults = page.querySelector<HTMLElement>('.messages-search-results')!;
  const boiSuggestWrap = page.querySelector<HTMLElement>('.messages-boi-suggest')!;
  const boiInsertButton = page.querySelector<HTMLButtonElement>('[data-insert-boi]')!;

  applyChatBackground(page, readChatBackground());

  const typingIndicator = createTypingIndicator();
  const bottomSentinel = document.createElement('div');
  bottomSentinel.dataset.messageBottomSentinel = '';
  bottomSentinel.className = 'messages-bottom-sentinel';

  const scrollState: ScrollState = {
    initialized: false,
    isNearBottom: true,
    pendingIncomingCount: 0,
    isLoadingOlder: false,
  };
  const messageViews = new Map<string, MessageView>();
  const messages = new Map<string, ChatMessage>();
  const pickerStates = new WeakMap<MessageView, { ignoreNextClick: boolean }>();

  let selectedPhoto: File | null = null;
  let previewUrl: string | null = null;
  const pendingPreviewUrls = new Set<string>();
  let pendingReply: PendingReply | null = null;
  let beforeCursor: string | null = null;
  let afterCursor: string | null = null;
  let hasMoreOlder = false;
  let active = false;
  let pollTimer: number | null = null;
  let scrollFrame: number | null = null;
  let bottomPinFrame: number | null = null;
  let bottomPinFrame2: number | null = null;
  let bottomPinTimer: number | null = null;
  let bottomPinActive = false;
  let userScrollIntent = false;
  let lastKnownScrollTop = 0;
  let lastKnownScrollHeight = 0;
  let observer: IntersectionObserver | null = null;
  let typingTimer: number | null = null;
  let typingStopTimer: number | null = null;
  let lastTypingSentAt = 0;
  let sendChain: Promise<void> = Promise.resolve();
  let pendingSends = 0;
  let lastSentAt = 0;
  let lastReadMessageId: string | null = null;
  let partnerOnline = false;
  let partnerLastSeenAt: string | null = null;
  let activeTypingLabel: string | null = null;
  let presenceRefreshTimer: number | null = null;
  let searchDebounceTimer: number | null = null;
  let searchSeq = 0;
  let latestRefreshInFlight: Promise<void> | null = null;
  let refreshInFlight: Promise<void> | null = null;
  let indicatorContent = '';
  let sharedBackgroundSyncInFlight: Promise<void> | null = null;

  function renderPresenceUi(): void {
    if (partnerPresenceDot) {
      partnerPresenceDot.hidden = !partnerOnline;
      partnerPresenceDot.classList.toggle('c-avatar__presence--online', partnerOnline);
    }
    if (activeTypingLabel) {
      presence.textContent = activeTypingLabel;
      presence.classList.add('typing');
      presence.classList.remove('is-online');
      return;
    }
    presence.classList.remove('typing');
    if (partnerOnline) {
      presence.textContent = 'Đang hoạt động';
      presence.classList.add('is-online');
    } else {
      presence.textContent = formatLastSeenLabel(partnerLastSeenAt);
      presence.classList.remove('is-online');
    }
  }

  async function syncPartnerPresence(): Promise<void> {
    const fetchPresence = optionalMessageApiFunction('getPartnerPresence');
    if (!fetchPresence) return;
    try {
      const state = (await fetchPresence()) as PartnerPresenceState | undefined;
      if (!active || !state) return;
      partnerOnline = Boolean(state.online);
      partnerLastSeenAt = state.lastSeenAt ?? partnerLastSeenAt;
      renderPresenceUi();
    } catch {
      // Keep current presence state
    }
  }

  const isReducedMotion = (): boolean => (
    isReducedMotionActive() || (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  );

  async function commitChatBackground(selection: ChatBackgroundSelection, successMessage: string): Promise<void> {
    const persisted = saveChatBackground(selection);
    applyChatBackground(page, selection);
    closeModal();
    showToast(
      persisted
        ? successMessage
        : `${successMessage} (chỉ áp dụng cho phiên này vì bộ nhớ thiết bị đầy)`,
      persisted ? 'success' : 'info',
    );

    try {
      const response = await updateSharedChatBackground(selection);
      const sharedSelection = selectionFromSharedBackground(response.background);
      if (sharedSelection) {
        saveChatBackground(sharedSelection);
        applyChatBackground(page, sharedSelection);
      }
      if (response.message) {
        mergeMessages([mapChatMessage(response.message)], 'refresh');
      }
    } catch {
      if (persisted) {
        showToast(`${successMessage}; chưa đồng bộ được với người ấy`, 'info');
      }
    }
  }

  async function syncSharedChatBackground(): Promise<void> {
    if (sharedBackgroundSyncInFlight) return sharedBackgroundSyncInFlight;
    sharedBackgroundSyncInFlight = (async () => {
      try {
        const response = await getSharedChatBackground();
        if (!active) return;
        const sharedSelection = selectionFromSharedBackground(response.background);
        if (!sharedSelection) return;
        saveChatBackground(sharedSelection);
        applyChatBackground(page, sharedSelection);
      } catch {
        // Keep local wallpaper fallback.
      } finally {
        sharedBackgroundSyncInFlight = null;
      }
    })();
    return sharedBackgroundSyncInFlight;
  }

  const safePresence = (online: boolean): Promise<void> => (
    optionalMessageApiFunction('setMessagePresence')?.(online) ?? Promise.resolve()
  );
  const safeTyping = (isTyping: boolean): Promise<void> => (
    optionalMessageApiFunction('setMessageTyping')?.(isTyping) ?? Promise.resolve()
  );
  const safeRead = (options: { upTo: string }): Promise<void> => (
    optionalMessageApiFunction('markMessagesRead')?.(options) ?? Promise.resolve()
  );

  async function sendQueuedMessage(queued: QueuedMessage): Promise<ChatMessage> {
    if (queued.file) {
      const formData = new FormData();
      formData.append('file', queued.file, queued.fileName || 'shared-image.jpg');
      if (queued.text) formData.append('text', queued.text);
      if (queued.replyToMessageId) formData.append('replyToMessageId', queued.replyToMessageId);
      formData.append('clientMutationId', queued.clientMutationId);
      return createMessage(formData);
    }
    return createMessage({
      type: 'text',
      text: queued.text,
      ...(queued.replyToMessageId ? { replyToMessageId: queued.replyToMessageId } : {}),
      clientMutationId: queued.clientMutationId,
    });
  }

  function flushOutbox(): void {
    void flushMessageOutbox(sendQueuedMessage, (message) => {
      replaceTemporaryMessage(`optimistic-${message.clientMutationId}`, message);
    });
  }

  function ensureAnchors(): void {
    if (!typingIndicator.element.isConnected) thread.appendChild(typingIndicator.element);
    if (!bottomSentinel.isConnected) thread.appendChild(bottomSentinel);
  }

  function distanceFromBottom(): number {
    return thread.scrollHeight - thread.scrollTop - thread.clientHeight;
  }

  function cancelBottomPin(): void {
    bottomPinActive = false;
    if (bottomPinFrame !== null) {
      window.cancelAnimationFrame(bottomPinFrame);
      bottomPinFrame = null;
    }
    if (bottomPinFrame2 !== null) {
      window.cancelAnimationFrame(bottomPinFrame2);
      bottomPinFrame2 = null;
    }
    if (bottomPinTimer !== null) {
      window.clearTimeout(bottomPinTimer);
      bottomPinTimer = null;
    }
  }

  function scrollToMessage(element: HTMLElement): void {
    cancelBottomPin();
    const threadRect = thread.getBoundingClientRect();
    const messageRect = element.getBoundingClientRect();
    const top = thread.scrollTop + messageRect.top - threadRect.top
      - Math.max(0, (thread.clientHeight - messageRect.height) / 2);
    const boundedTop = Math.max(0, Math.min(top, thread.scrollHeight - thread.clientHeight));
    if (typeof thread.scrollTo === 'function') {
      thread.scrollTo({
        top: boundedTop,
        behavior: isReducedMotion() ? 'auto' : 'smooth',
      });
    } else {
      thread.scrollTop = boundedTop;
    }
  }

  function updateIndicator(): void {
    if (scrollState.isNearBottom && scrollState.pendingIncomingCount === 0) {
      indicator.hidden = true;
      return;
    }

    const count = scrollState.pendingIncomingCount;
    const isScrolledUp = !scrollState.isNearBottom && distanceFromBottom() > NEAR_BOTTOM_DISTANCE;
    const nextContent = count > 0 ? String(count) : isScrolledUp ? 'latest' : '';
    indicator.hidden = !nextContent;
    if (nextContent === indicatorContent) return;
    indicatorContent = nextContent;
    indicator.setAttribute('aria-label', count > 0 ? `${count} tin nhắn mới` : 'Đến tin nhắn mới nhất');

    if (count > 0) {
      indicator.hidden = false;
      indicator.classList.add('has-badge');
      indicator.innerHTML = `
        <span class="indicator-badge">${count}</span>
        <span class="indicator-text">${count === 1 ? '1 tin nhắn mới' : `${count} tin nhắn mới`}</span>
        ${iconMarkup('chevron-down', { size: 16 })}
      `;
    } else if (isScrolledUp && !scrollState.isNearBottom) {
      indicator.hidden = false;
      indicator.classList.remove('has-badge');
      indicator.innerHTML = iconMarkup('chevron-down', { size: 20 });
    } else {
      indicator.hidden = true;
    }
  }

  function setNearBottom(nextValue: boolean): void {
    scrollState.isNearBottom = nextValue;
    if (nextValue) scrollState.pendingIncomingCount = 0;
    updateIndicator();
  }

  function snapScrollToBottomNow(): void {
    const targetTop = thread.scrollHeight;
    thread.scrollTop = targetTop;
    lastKnownScrollHeight = targetTop;
    lastKnownScrollTop = thread.scrollTop;
  }

  function scrollToBottom(mode: 'initial' | 'follow' | 'send' | 'jump' = 'follow'): void {
    userScrollIntent = false;
    setNearBottom(true);
    indicator.hidden = true;
    if (mode === 'jump' || mode === 'send') {
      pinThreadToBottom();
      return;
    }
    snapScrollToBottomNow();
  }

  function pinThreadToBottom(): void {
    cancelBottomPin();
    userScrollIntent = false;
    bottomPinActive = true;
    setNearBottom(true);
    indicator.hidden = true;
    snapScrollToBottomNow();
    let frame1Done = false;
    bottomPinFrame = window.requestAnimationFrame(() => {
      frame1Done = true;
      bottomPinFrame = null;
      if (!active || !bottomPinActive) return;
      snapScrollToBottomNow();
      setNearBottom(true);
      let frame2Done = false;
      bottomPinFrame2 = window.requestAnimationFrame(() => {
        frame2Done = true;
        bottomPinFrame2 = null;
        if (!active || !bottomPinActive) return;
        snapScrollToBottomNow();
        setNearBottom(true);
      });
      if (frame2Done) bottomPinFrame2 = null;
    });
    if (frame1Done) bottomPinFrame = null;
    bottomPinTimer = window.setTimeout(() => {
      bottomPinTimer = null;
      bottomPinActive = false;
    }, 3500);
  }

  function beginReply(item: ChatMessage): void {
    pendingReply = {
      messageId: item.id,
      senderName: item.senderName,
      type: item.type,
      textSnippet: replySummary(item),
      mediaThumbnailUrl: item.imageUrl,
    };
    replyPreview.hidden = false;
    replyPreview.innerHTML = `
      <span class="messages-reply-copy"><strong>Trả lời ${escapeHtml(pendingReply.senderName)}</strong><span>${escapeHtml(pendingReply.textSnippet || 'Tin nhắn')}</span></span>
      <button type="button" class="messages-reply-cancel" aria-label="Hủy trả lời tin nhắn">${iconMarkup('close', { size: 16 })}</button>
    `;
    replyPreview.querySelector('button')?.addEventListener('click', clearPendingReply);
    window.requestAnimationFrame(() => messageInput.focus());
  }

  function clearPendingReply(): void {
    pendingReply = null;
    replyPreview.hidden = true;
    replyPreview.replaceChildren();
  }

  const bubbleCtx: BubbleFactoryContext = {
    isActive: () => active,
    isNearBottom: () => scrollState.isNearBottom,
    scrollToBottom,
    scrollToMessage,
    beginReply,
    messages,
    messageViews,
  };

  function insertMessage(item: ChatMessage, position: 'append' | 'prepend' = 'append'): MessageView {
    const view = createMessageView(item, bubbleCtx, pickerStates);
    messageViews.set(item.id, view);
    messages.set(item.id, item);
    ensureAnchors();
    const firstMessage = thread.querySelector<HTMLElement>('[data-message-id]');
    if (position === 'prepend' && firstMessage) {
      thread.insertBefore(view.element, firstMessage);
    } else {
      thread.insertBefore(view.element, typingIndicator.element);
    }
    return view;
  }

  function replaceTemporaryMessage(tempId: string, item: ChatMessage): void {
    const view = messageViews.get(tempId);
    if (!view) {
      const existing = messageViews.get(item.id);
      if (existing) {
        messages.set(item.id, item);
        patchView(existing, item, bubbleCtx);
        return;
      }
      insertMessage(item);
      decorateThreadGrouping(thread);
      return;
    }
    messageViews.delete(tempId);
    messages.delete(tempId);
    messageViews.set(item.id, view);
    messages.set(item.id, item);
    patchView(view, item, bubbleCtx);
    decorateThreadGrouping(thread);
  }

  function refreshReadStatuses(): void {
    let latestReadMessage: ChatMessage | undefined;
    for (const item of messages.values()) {
      if (
        !item.systemEvent
        && wasReadByPartner(item)
        && (!latestReadMessage || getLatestActivityTime(item) > getLatestActivityTime(latestReadMessage))
      ) {
        latestReadMessage = item;
      }
    }
    for (const view of messageViews.values()) {
      renderReadStatus(view, view.item, view.item.id === latestReadMessage?.id);
    }
  }

  function mergeMessages(incoming: ChatMessage[], source: 'initial' | 'refresh' | 'older'): number {
    const wasNearBottom = scrollState.isNearBottom;
    let newIncoming = 0;
    let structureChanged = false;
    if (incoming.length === 0) return 0;
    thread.querySelector('.messages-empty')?.remove();
    const sorted = [...incoming].sort((a, b) => getLatestActivityTime(a) - getLatestActivityTime(b));
    if (source === 'older') sorted.reverse();
    sorted.forEach((item) => {
      const existing = messageViews.get(item.id);
      if (existing) {
        patchView(existing, item, bubbleCtx);
        messages.set(item.id, item);
        return;
      }
      const temporary = item.clientMutationId
        ? [...messageViews.entries()].find(([id, view]) => id.startsWith('optimistic-') && view.item.clientMutationId === item.clientMutationId)
        : undefined;
      if (temporary) {
        replaceTemporaryMessage(temporary[0], item);
        structureChanged = true;
        return;
      }
      insertMessage(item, source === 'older' ? 'prepend' : 'append');
      structureChanged = true;
      if (source === 'refresh' && !item.isOwn && !item.systemEvent) newIncoming++;
    });

    if (structureChanged) {
      decorateThreadGrouping(thread);
      // Prioritize eager loading for recent chat images near the bottom so thread height settles immediately
      const msgNodes = thread.querySelectorAll<HTMLElement>(':scope > [data-message-id]');
      const startIdx = Math.max(0, msgNodes.length - 8);
      for (let i = startIdx; i < msgNodes.length; i += 1) {
        msgNodes[i]?.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
          img.loading = 'eager';
          if ('fetchPriority' in img) {
            (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'high';
          }
        });
      }
    }
    refreshReadStatuses();

    if (source === 'initial') {
      pinThreadToBottom();
    } else if (source === 'refresh' && newIncoming > 0) {
      typingIndicator.setPartnerTyping(false);
      if (wasNearBottom || bottomPinActive) pinThreadToBottom();
      else {
        scrollState.pendingIncomingCount += newIncoming;
        updateIndicator();
      }
    } else if (source === 'refresh' && structureChanged && (wasNearBottom || bottomPinActive)) {
      snapScrollToBottomNow();
      setNearBottom(true);
    }

    if (source !== 'older' && scrollState.isNearBottom) {
      const latest = sorted.at(-1);
      if (latest && !latest.isOwn && !latest.systemEvent && latest.id !== lastReadMessageId) {
        lastReadMessageId = latest.id;
        void safeRead({ upTo: latest.id }).catch(() => {
          lastReadMessageId = null;
        });
      }
    }
    return newIncoming;
  }

  async function focusReplyFromQuery(): Promise<void> {
    const messageId = new URLSearchParams(window.location.search).get('replyTo');
    if (!messageId || !active) return;

    let target = messages.get(messageId);
    if (!target) {
      try {
        const context = await getMessageContext(messageId);
        if (active && context.length > 0) {
          mergeMessages(context, 'older');
          target = messages.get(messageId);
        }
      } catch {}
    }

    if (target) {
      beginReply(target);
      const view = messageViews.get(messageId);
      if (view) scrollToMessage(view.element);
    } else {
      showToast('Không tìm thấy tin nhắn cần trả lời', 'info');
    }

    const url = new URL(window.location.href);
    url.searchParams.delete('replyTo');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }

  async function loadInitialMessages(): Promise<void> {
    const skelWrap = document.createElement('div');
    skelWrap.className = 'messages-loading u-stack-2';
    skelWrap.append(
      createSkeleton({ width: '58%', height: '42px' }),
      createSkeleton({ width: '68%', height: '48px' }),
      createSkeleton({ width: '48%', height: '42px' }),
    );
    thread.replaceChildren(skelWrap);

    try {
      const response = await getMessages({ limit: 50, force: true });
      if (!active) return;
      thread.replaceChildren();
      ensureAnchors();
      if (response.data.length === 0) {
        thread.insertBefore(createMessagesEmptyState(), typingIndicator.element);
      } else {
        mergeMessages(response.data, 'initial');
      }
      beforeCursor = response.beforeCursor;
      afterCursor = response.afterCursor;
      hasMoreOlder = response.hasMore;
      scrollState.initialized = true;
    } catch {
      thread.replaceChildren();
      const empty = document.createElement('p');
      empty.className = 'messages-empty';
      empty.textContent = 'Chưa tải được tin nhắn.\nHãy thử lại nhé.';
      thread.append(empty);
      ensureAnchors();
    }
  }

  async function refreshMessages(): Promise<void> {
    if (!scrollState.initialized || !active) return;
    if (latestRefreshInFlight) return latestRefreshInFlight;
    if (refreshInFlight) return refreshInFlight;
    refreshInFlight = (async () => {
      try {
        const response = await getMessages({ limit: 50, after: afterCursor ?? undefined, force: true });
        if (active) {
          mergeMessages(response.data, 'refresh');
          afterCursor = response.afterCursor ?? afterCursor;
        }
      } catch {} finally {
        refreshInFlight = null;
      }
    })();
    return refreshInFlight;
  }

  async function refreshLatestMessages(): Promise<void> {
    if (!scrollState.initialized || !active) return;
    if (latestRefreshInFlight) return latestRefreshInFlight;

    latestRefreshInFlight = (async () => {
      try {
        if (refreshInFlight) await refreshInFlight;
        if (!active) return;
        const response = await getMessages({ limit: 50, force: true });
        if (!active) return;
        mergeMessages(response.data, 'refresh');
        afterCursor = response.afterCursor ?? afterCursor;
      } catch {} finally {
        latestRefreshInFlight = null;
      }
    })();

    return latestRefreshInFlight;
  }

  async function loadOlderMessages(): Promise<void> {
    if (!hasMoreOlder || !beforeCursor || scrollState.isLoadingOlder) return;
    scrollState.isLoadingOlder = true;
    const previousHeight = thread.scrollHeight;
    const previousTop = thread.scrollTop;
    try {
      const response = await getMessages({ limit: 50, before: beforeCursor, force: true });
      if (!active) return;
      mergeMessages(response.data, 'older');
      thread.scrollTop = previousTop + (thread.scrollHeight - previousHeight);
      beforeCursor = response.beforeCursor ?? beforeCursor;
      hasMoreOlder = response.hasMore;
    } catch {
      showToast('Chưa tải được tin nhắn cũ', 'error');
    } finally {
      scrollState.isLoadingOlder = false;
    }
  }

  function handleScroll(): void {
    if (!active) return;
    if (scrollFrame !== null) return;
    scrollFrame = window.requestAnimationFrame(() => {
      scrollFrame = null;
      if (!active) return;
      const curTop = thread.scrollTop;
      const curHeight = thread.scrollHeight;
      const nearBottom = distanceFromBottom() <= NEAR_BOTTOM_DISTANCE;
      const scrolledUp = curTop < lastKnownScrollTop - 4;
      const heightGrew = curHeight > lastKnownScrollHeight + 2;

      if (bottomPinActive && !userScrollIntent) {
        if (bottomPinFrame !== null || bottomPinFrame2 !== null) {
          snapScrollToBottomNow();
          setNearBottom(true);
          return;
        }
        if (lastKnownScrollHeight > 0 && heightGrew && !scrolledUp) {
          snapScrollToBottomNow();
          setNearBottom(true);
          return;
        }
      }

      lastKnownScrollTop = curTop;
      lastKnownScrollHeight = curHeight;
      if (!nearBottom) {
        cancelBottomPin();
      }
      setNearBottom(nearBottom);
      if (curTop <= 32) void loadOlderMessages();
    });
  }

  function handleUserScrollIntent(): void {
    userScrollIntent = true;
    if (bottomPinActive) cancelBottomPin();
  }

  function handleThreadMediaLoad(): void {
    if (!active || scrollState.isLoadingOlder) return;
    if (scrollState.isNearBottom || bottomPinActive) {
      snapScrollToBottomNow();
      setNearBottom(true);
    }
  }

  function startPolling(): void {
    if (pollTimer !== null || !active || document.visibilityState === 'hidden') return;
    pollTimer = window.setInterval(() => void refreshMessages(), POLL_INTERVAL);
  }

  function stopPolling(): void {
    if (pollTimer === null) return;
    window.clearInterval(pollTimer);
    pollTimer = null;
  }

  async function handlePendingShare(): Promise<void> {
    const pending = await consumePendingShare();
    const android = readAndroidPendingShare();
    if ((!pending && !android) || !active) return;
    const clientMutationId = crypto.randomUUID?.() ?? `share-${Date.now()}`;
    try {
      let result: ChatMessage;
      const nativeImage = android?.images?.[0];
      const nativeBlob = nativeImage ? await dataUrlToBlob(nativeImage.dataUrl) : null;
      const file = pending?.files?.[0] ?? (nativeBlob ? {
        blob: nativeBlob,
        name: nativeImage?.name || 'shared-image.jpg',
      } : undefined);
      const sharedText = pending?.text || android?.text || '';
      if (file?.blob) {
        const formData = new FormData();
        formData.append('file', file.blob, file.name || 'shared-image.jpg');
        if (sharedText) formData.append('text', sharedText);
        formData.append('clientMutationId', clientMutationId);
        result = await createMessage(formData);
      } else if (sharedText) {
        result = await createMessage({ type: 'text', text: sharedText, clientMutationId });
      } else {
        return;
      }
      mergeMessages([result], 'refresh');
      scrollToBottom('send');
      showToast('Đã gửi nội dung được chia sẻ', 'success');
    } catch {
      showToast('Chưa gửi được nội dung chia sẻ', 'error');
    } finally {
      const url = new URL(window.location.href);
      url.searchParams.delete('share');
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    }
  }

  function handleRealtimeEvent(event: Event): void {
    if (!active) return;
    const data = (event as CustomEvent).detail as {
      type?: string;
      isTyping?: boolean;
      online?: boolean;
      lastSeenAt?: string | null;
      senderId?: string;
      senderName?: string;
      messageId?: string;
      deleted?: boolean;
      chatBackground?: ChatBackgroundSnapshot;
    } | undefined;
    if (!data) return;

    if (data.type === 'message.typing') {
      const typing = Boolean(data.isTyping);
      const isBoiTyping = data.senderId === 'system_bot_boi' || data.senderName === 'Boi';
      activeTypingLabel = typing
        ? (isBoiTyping ? 'Boi đang suy nghĩ...' : `${data.senderName || partnerName} đang nhập...`)
        : null;
      renderPresenceUi();
      typingIndicator.setPartnerTyping(typing);
      if (typing && scrollState.isNearBottom) scrollToBottom('follow');
      return;
    }
    if (data.type === 'message.presence') {
      partnerOnline = Boolean(data.online);
      if (data.lastSeenAt) partnerLastSeenAt = data.lastSeenAt;
      else if (!partnerOnline) partnerLastSeenAt = new Date().toISOString();
      renderPresenceUi();
      return;
    }
    if (data.type === 'chat.background.updated') {
      const sharedSelection = selectionFromSharedBackground(data.chatBackground);
      if (sharedSelection) {
        saveChatBackground(sharedSelection);
        applyChatBackground(page, sharedSelection);
      }
      void refreshLatestMessages();
      return;
    }
    if (((data.type === 'message.updated' && data.deleted) || data.type === 'message.deleted') && data.messageId) {
      messageViews.get(data.messageId)?.element.remove();
      messageViews.delete(data.messageId);
      messages.delete(data.messageId);
      decorateThreadGrouping(thread);
      return;
    }
    if (data.type === 'message' || data.type === 'reply' || data.type?.startsWith('message.')) {
      void refreshLatestMessages();
    }
  }

  function detachSelectedPhoto(): { file: File | null; previewUrl: string | null } {
    const file = selectedPhoto;
    const previewSource = previewUrl;
    selectedPhoto = null;
    previewUrl = null;
    preview.hidden = true;
    preview.replaceChildren();
    photoInput.value = '';
    return { file, previewUrl: previewSource };
  }

  function clearSelectedPhoto(): void {
    const detached = detachSelectedPhoto();
    revokePreviewUrl(detached.previewUrl);
  }

  function setSelectedPhoto(file: File, previewSource: string): void {
    clearSelectedPhoto();
    selectedPhoto = file;
    previewUrl = previewSource;
    preview.innerHTML = `
      <div class="messages-photo-preview-body" role="button" tabindex="0" aria-label="Xem ảnh phóng to">
        <img src="${escapeHtml(previewSource)}" alt="Ảnh đã chọn" />
        <span>Ảnh đã chọn</span>
      </div>
      <button type="button" class="messages-photo-remove" aria-label="Bỏ chọn ảnh" title="Bỏ ảnh">${iconMarkup('close', { size: 16 })}</button>
    `;
    preview.hidden = false;
  }

  function sendMessage(event: SubmitEvent): void {
    event.preventDefault();
    const text = messageInput.value.trim();
    if (!text && !selectedPhoto) {
      if (Date.now() - lastSentAt >= 260) {
        sendCtrl.shake();
      }
      return;
    }

    triggerHaptic('tap');
    lastSentAt = Date.now();
    const replyAtSend = pendingReply;
    const { file: photoAtSend, previewUrl: photoPreviewAtSend } = detachSelectedPhoto();
    if (photoPreviewAtSend) pendingPreviewUrls.add(photoPreviewAtSend);

    // Clear composer synchronously before network I/O so continuous typing never merges or gets wiped
    messageInput.value = '';
    if (document.activeElement === messageInput) {
      messageInput.setSelectionRange?.(0, 0);
    }
    resetInputHeight();
    boiSuggestWrap.hidden = true;
    clearPendingReply();
    if (typingTimer !== null) {
      window.clearTimeout(typingTimer);
      typingTimer = null;
    }
    if (typingStopTimer !== null) {
      window.clearTimeout(typingStopTimer);
      typingStopTimer = null;
    }
    lastTypingSentAt = 0;

    const clientMutationId = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const temporaryId = `optimistic-${clientMutationId}`;
    const now = new Date().toISOString();
    const currentUser = store.get().user;
    const optimistic: ChatMessage = {
      id: temporaryId,
      senderId: currentUser?.id ?? '',
      coupleId: store.get().couple?.id ?? '',
      type: photoAtSend ? 'image' : 'text',
      imageUrl: photoAtSend ? photoPreviewAtSend ?? undefined : undefined,
      text,
      senderName: currentUser?.displayName ?? 'Bạn',
      isOwn: true,
      createdAt: now,
      updatedAt: now,
      clientMutationId,
      replyTo: replyAtSend ? {
        messageId: replyAtSend.messageId,
        senderId: '',
        senderName: replyAtSend.senderName,
        type: replyAtSend.type,
        textSnippet: replyAtSend.textSnippet,
        mediaUrl: replyAtSend.mediaThumbnailUrl,
      } : undefined,
    };

    thread.querySelector('.messages-empty')?.remove();
    insertMessage(optimistic);
    decorateThreadGrouping(thread);
    scrollToBottom('send');

    const wasIdle = pendingSends === 0;
    pendingSends += 1;
    sendCtrl.startFly();

    const dispatchTask = async (): Promise<void> => {
      try {
        if (photoAtSend) {
          const formData = new FormData();
          formData.append('type', 'photo');
          formData.append('file', photoAtSend, photoAtSend.name || 'checkin-photo.jpg');
          if (text) formData.append('caption', text);
          if (replyAtSend) formData.append('chatReplyToMessageId', replyAtSend.messageId);
          const result = await createCheckin(formData);
          if (!result.chatMessage) throw new Error('Photo topic was not created');
          replaceTemporaryMessage(temporaryId, result.chatMessage);
          if (photoPreviewAtSend) {
            window.setTimeout(() => {
              if (pendingPreviewUrls.delete(photoPreviewAtSend)) {
                revokePreviewUrl(photoPreviewAtSend);
              }
            }, 1_500);
          }
        } else {
          const result = await createMessage({
            type: 'text',
            text,
            clientMutationId,
            ...(replyAtSend ? { replyToMessageId: replyAtSend.messageId } : {}),
          });
          replaceTemporaryMessage(temporaryId, result);
        }
        pendingSends = Math.max(0, pendingSends - 1);
        if (pendingSends === 0) {
          sendCtrl.succeed();
        }
      } catch {
        pendingSends = Math.max(0, pendingSends - 1);
        sendCtrl.fail();
        const failedView = messageViews.get(temporaryId);
        if (failedView) {
          failedView.element.classList.add('message-send-failed');
          updateDeliveryIcon(failedView);
        }
        if (navigator.onLine === false) {
          await enqueueMessage({
            text,
            file: photoAtSend ?? undefined,
            fileName: photoAtSend?.name,
            replyToMessageId: replyAtSend?.messageId,
            clientMutationId,
          });
          showToast('Đã lưu tin nhắn, sẽ tự gửi khi có mạng', 'info');
        } else {
          showToast('Không gửi được tin nhắn, thử lại nhé', 'error');
        }
      }
    };

    if (wasIdle) {
      sendChain = dispatchTask();
    } else {
      sendChain = sendChain.then(dispatchTask, dispatchTask);
    }
  }

  async function jumpToMessageById(targetId: string): Promise<void> {
    let target = messageViews.get(targetId);
    if (!target) {
      try {
        mergeMessages(await getMessageContext(targetId), 'older');
        target = messageViews.get(targetId);
      } catch {
        // Ignore fetch errors
      }
    }
    if (!target) {
      showToast('Tin nhắn gốc chưa được tải', 'info');
      return;
    }
    scrollToMessage(target.element);
    target.element.classList.add('message-highlight');
    window.setTimeout(() => target?.element.classList.remove('message-highlight'), 1_500);
  }

  async function onQuoteClick(event: MouseEvent): Promise<void> {
    const quote = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-reply-to-message-id]');
    if (!quote) return;
    const replyToMessageId = quote.dataset.replyToMessageId ?? '';
    await jumpToMessageById(replyToMessageId);
  }

  const onThreadClick = (event: MouseEvent) => void onQuoteClick(event);
  thread.addEventListener('scroll', handleScroll, { passive: true });
  thread.addEventListener('wheel', handleUserScrollIntent, { passive: true });
  thread.addEventListener('touchstart', handleUserScrollIntent, { passive: true });
  thread.addEventListener('pointerdown', handleUserScrollIntent, { passive: true });
  thread.addEventListener('load', handleThreadMediaLoad, true);
  thread.addEventListener('click', onThreadClick);
  indicator.addEventListener('click', () => {
    scrollState.pendingIncomingCount = 0;
    updateIndicator();
    scrollToBottom('jump');
  });

  const preserveComposerFocus = (event: MouseEvent) => {
    if (event.button === 0 && document.activeElement === messageInput) {
      event.preventDefault();
    }
  };
  sendButton.addEventListener('pointerdown', preserveComposerFocus);
  sendButton.addEventListener('mousedown', preserveComposerFocus);
  form.addEventListener('submit', sendMessage);

  async function attachPastedPhoto(file: File): Promise<void> {
    try {
      photoButton.disabled = true;
      const processed = await processImage(file, { maxSize: 2560, quality: 0.92 });
      setSelectedPhoto(processed.file, processed.preview);
      window.requestAnimationFrame(() => messageInput.focus());
    } catch {
      const fallbackPreview = typeof URL?.createObjectURL === 'function' ? URL.createObjectURL(file) : '';
      if (fallbackPreview) {
        setSelectedPhoto(file, fallbackPreview);
        window.requestAnimationFrame(() => messageInput.focus());
      } else {
        showToast('Không xử lý được ảnh vừa dán', 'error');
      }
    } finally {
      photoButton.disabled = false;
    }
  }

  const onPagePaste = (event: ClipboardEvent): void => {
    if (event.defaultPrevented) return;
    const image = extractImageFromDataTransfer(event.clipboardData);
    if (!image) return;
    event.preventDefault();
    void attachPastedPhoto(image);
  };
  page.addEventListener('paste', onPagePaste);

  const handlePastedPhotoEvent = (event: Event): void => {
    if (!active) return;
    const detail = (event as CustomEvent<{ file?: File }>).detail;
    if (detail?.file) void attachPastedPhoto(detail.file);
  };

  const handleStickerCreatedEvent = (event: Event): void => {
    if (!active) return;
    const detail = (event as CustomEvent<{ message?: ChatMessage }>).detail;
    if (detail?.message) {
      mergeMessages([detail.message], 'refresh');
      scrollToBottom('send');
    } else {
      void refreshLatestMessages();
    }
  };

  // Drag & Drop image support onto page/composer
  page.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types.includes('Files')) {
      e.preventDefault();
      form.classList.add('is-drag-over');
    }
  });
  page.addEventListener('dragleave', () => form.classList.remove('is-drag-over'));
  page.addEventListener('drop', async (e) => {
    form.classList.remove('is-drag-over');
    const file = Array.from(e.dataTransfer?.files ?? []).find((f) => f.type.startsWith('image/'));
    if (!file) return;
    e.preventDefault();
    await attachPastedPhoto(file);
  });

  window.addEventListener('lovecheck:realtime-event', handleRealtimeEvent);
  window.addEventListener('lovecheck:chat-paste-photo', handlePastedPhotoEvent);
  window.addEventListener('lovecheck:sticker-created', handleStickerCreatedEvent);
  const handleAndroidShare = () => { void handlePendingShare(); };
  window.addEventListener('lovecheck:android-share', handleAndroidShare);
  const handleOnline = () => {
    flushOutbox();
    if (active) {
      void refreshLatestMessages();
      void syncSharedChatBackground();
    }
  };
  const handleVisibilityChange = () => {
    if (document.visibilityState !== 'visible') {
      stopPolling();
      return;
    }
    if (!active) return;
    startPolling();
    void refreshLatestMessages();
    void syncSharedChatBackground();
    flushOutbox();
  };
  window.addEventListener('online', handleOnline);
  document.addEventListener('visibilitychange', handleVisibilityChange);

  let inputResizeFrame: number | null = null;
  const autoExpandInput = () => {
    if (inputResizeFrame !== null) return;
    inputResizeFrame = window.requestAnimationFrame(() => {
      inputResizeFrame = null;
      messageInput.style.height = 'auto';
      const contentHeight = messageInput.scrollHeight;
      const nextHeight = Math.min(contentHeight, 120);
      messageInput.style.height = `${Math.max(34, nextHeight)}px`;
      messageInput.style.overflowY = contentHeight > 120 ? 'auto' : 'hidden';
    });
  };
  const resetInputHeight = () => {
    if (inputResizeFrame !== null) {
      window.cancelAnimationFrame(inputResizeFrame);
      inputResizeFrame = null;
    }
    messageInput.style.height = '';
    messageInput.style.overflowY = 'hidden';
  };

  let composerResizeObserver: ResizeObserver | null = null;
  let threadResizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    composerResizeObserver = new ResizeObserver(([entry]) => {
      const borderBoxHeight = entry?.borderBoxSize?.[0]?.blockSize;
      const height = Math.ceil(
        borderBoxHeight || form.getBoundingClientRect().height || entry?.contentRect.height || 0,
      );
      if (height > 0) {
        page.style.setProperty('--messages-composer-height', `${height}px`);
        if (active && !scrollState.isLoadingOlder && (scrollState.isNearBottom || bottomPinActive)) {
          snapScrollToBottomNow();
        }
      }
    });
    composerResizeObserver.observe(form);

    threadResizeObserver = new ResizeObserver(() => {
      if (active && !scrollState.isLoadingOlder && (scrollState.isNearBottom || bottomPinActive)) {
        snapScrollToBottomNow();
      }
    });
    threadResizeObserver.observe(thread);
  }

  const handleViewportResize = () => {
    if (active && !scrollState.isLoadingOlder && (scrollState.isNearBottom || bottomPinActive)) {
      snapScrollToBottomNow();
    }
  };
  window.visualViewport?.addEventListener('resize', handleViewportResize);

  const isTouchDevice = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
  messageInput.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && !e.shiftKey && !isTouchDevice) {
      e.preventDefault();
      form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    } else if (e.key === 'Backspace' && messageInput.value === '' && selectedPhoto) {
      clearSelectedPhoto();
      triggerHaptic('tap');
    }
  });

  const updateBoiSuggestion = () => {
    const val = messageInput.value;
    const shouldShow = /(?:^|\s)(?:@(?:b|bo|boi)?|boi)$/i.test(val);
    boiSuggestWrap.hidden = !shouldShow;
  };

  boiInsertButton.addEventListener('click', () => {
    triggerHaptic('tap');
    messageInput.value = messageInput.value.replace(/(?:^|\s)(?:@(?:b|bo|boi)?|boi)$/i, (match) =>
      match.startsWith(' ') ? ' boi ' : 'boi ',
    );
    boiSuggestWrap.hidden = true;
    autoExpandInput();
    messageInput.focus();
  });

  messageInput.addEventListener('input', () => {
    autoExpandInput();
    updateBoiSuggestion();
    if (!active) return;
    if (typingStopTimer !== null) window.clearTimeout(typingStopTimer);
    if (messageInput.value.trim().length > 0) {
      if (typingTimer === null && Date.now() - lastTypingSentAt >= 2_500) {
        typingTimer = window.setTimeout(() => {
          typingTimer = null;
          lastTypingSentAt = Date.now();
          void safeTyping(true).catch(() => {});
        }, 250);
      }
      typingStopTimer = window.setTimeout(() => {
        typingStopTimer = null;
        lastTypingSentAt = 0;
        void safeTyping(false).catch(() => {});
      }, 2_000);
    } else {
      if (typingTimer !== null) {
        window.clearTimeout(typingTimer);
        typingTimer = null;
      }
      if (lastTypingSentAt > 0) {
        lastTypingSentAt = 0;
        void safeTyping(false).catch(() => {});
      }
    }
  });
  messageInput.addEventListener('focus', () => {
    window.setTimeout(() => {
      scrollToBottom('follow');
    }, 280);
  });

  const closeSearchBar = () => {
    searchBar.hidden = true;
    searchResults.hidden = true;
    searchResults.replaceChildren();
    searchCount.hidden = true;
    searchInput.value = '';
    searchActionButton.setAttribute('aria-expanded', 'false');
    if (searchDebounceTimer !== null) {
      window.clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
    }
  };

  const openSearchBar = () => {
    searchBar.hidden = false;
    searchActionButton.setAttribute('aria-expanded', 'true');
    window.requestAnimationFrame(() => searchInput.focus());
  };

  const renderSearchResults = (items: MessageSearchResult[], query: string) => {
    searchResults.replaceChildren();
    if (!query.trim()) {
      searchResults.hidden = true;
      searchCount.hidden = true;
      return;
    }
    searchCount.hidden = false;
    searchCount.textContent = `${items.length} kết quả`;
    searchResults.hidden = false;

    if (items.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'messages-search-empty';
      empty.textContent = `Không tìm thấy tin nhắn nào chứa "${query}"`;
      searchResults.appendChild(empty);
      return;
    }

    items.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'messages-search-item';
      btn.setAttribute('role', 'option');
      const snippetText = item.text.length > 110 ? `${item.text.slice(0, 110)}…` : item.text;
      btn.innerHTML = `
        <div class="messages-search-item__head">
          <strong>${escapeHtml(item.isAi ? 'Boi · AI' : item.senderName)}</strong>
          <time>${escapeHtml(formatMessageTime(item.createdAt))}</time>
        </div>
        <p class="messages-search-item__text">${escapeHtml(snippetText)}</p>
      `;
      btn.addEventListener('click', () => {
        triggerHaptic('tap');
        closeSearchBar();
        void jumpToMessageById(item.id);
      });
      searchResults.appendChild(btn);
    });
  };

  const onSearchInput = () => {
    const query = searchInput.value.trim();
    if (searchDebounceTimer !== null) window.clearTimeout(searchDebounceTimer);
    if (!query) {
      searchResults.hidden = true;
      searchResults.replaceChildren();
      searchCount.hidden = true;
      return;
    }
    searchDebounceTimer = window.setTimeout(() => {
      searchDebounceTimer = null;
      const reqSeq = ++searchSeq;
      const searchFn = optionalMessageApiFunction('searchMessages');
      if (!searchFn) return;
      void (searchFn(query, 30) as Promise<MessageSearchResult[]>)
        .then((items) => {
          if (reqSeq !== searchSeq || searchBar.hidden) return;
          renderSearchResults(items, query);
        })
        .catch(() => {
          if (reqSeq !== searchSeq) return;
          showToast('Chưa tìm được tin nhắn, thử lại nhé', 'error');
        });
    }, 240);
  };

  const onBackgroundButtonClick = () => {
    triggerHaptic('tap');
    closeSearchBar();
    openChatBackgroundModal(commitChatBackground);
  };
  const onSearchButtonClick = () => {
    triggerHaptic('tap');
    if (searchBar.hidden) openSearchBar();
    else closeSearchBar();
  };
  const onPageKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    if (!searchBar.hidden) closeSearchBar();
    closeComposerPopovers();
    if (pendingReply) clearPendingReply();
  };
  backgroundActionButton.addEventListener('click', onBackgroundButtonClick);
  searchActionButton.addEventListener('click', onSearchButtonClick);
  searchCloseButton.addEventListener('click', closeSearchBar);
  searchInput.addEventListener('input', onSearchInput);
  page.addEventListener('keydown', onPageKeyDown);

  const openAttachMenu = () => {
    stickerPicker.close();
    photoButton.setAttribute('aria-expanded', 'true');
    attachBackdrop.hidden = false;
    attachMenu.hidden = false;
    triggerHaptic('tap');
  };
  const closeAttachMenu = () => {
    photoButton.setAttribute('aria-expanded', 'false');
    attachMenu.hidden = true;
    if (!stickerPicker.isOpen()) {
      attachBackdrop.hidden = true;
    }
  };
  const closeComposerPopovers = () => {
    stickerPicker.close();
    photoButton.setAttribute('aria-expanded', 'false');
    attachMenu.hidden = true;
    attachBackdrop.hidden = true;
  };

  photoButton.addEventListener('click', () => {
    if (attachMenu.hidden) openAttachMenu();
    else closeAttachMenu();
  });
  attachBackdrop.addEventListener('click', closeComposerPopovers);

  preview.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('.messages-photo-remove')) {
      event.stopPropagation();
      clearSelectedPhoto();
      triggerHaptic('tap');
      return;
    }
    if (!previewUrl) return;
    openMessageImageViewer(previewUrl, 'Ảnh đã chọn');
  });

  attachMenu.querySelector('[data-attach="gallery"]')?.addEventListener('click', () => {
    closeAttachMenu();
    photoInput.click();
  });
  attachMenu.querySelector('[data-attach="camera"]')?.addEventListener('click', () => {
    closeAttachMenu();
    openCamera((result) => {
      void (async () => {
        try {
          const processed = await processImage(result.file, { maxSize: 2560, quality: 0.92 });
          revokePreviewUrl(result.preview);
          setSelectedPhoto(processed.file, processed.preview);
        } catch {
          showToast('Không xử lý được ảnh này', 'error');
        }
      })();
    });
  });

  photoInput.addEventListener('change', async () => {
    const source = photoInput.files?.[0];
    if (!source) return;
    try {
      photoButton.disabled = true;
      const processed = await processImage(source, { maxSize: 2560, quality: 0.92 });
      setSelectedPhoto(processed.file, processed.preview);
    } catch {
      showToast('Không xử lý được ảnh này, thử ảnh khác nhé', 'error');
    } finally {
      photoButton.disabled = false;
    }
  });

  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(([entry]) => {
      if (!active) return;
      if (!entry.isIntersecting && bottomPinActive) {
        if (!userScrollIntent) {
          snapScrollToBottomNow();
        }
        return;
      }
      setNearBottom(entry.isIntersecting);
    }, {
      root: thread,
      threshold: 0,
    });
    observer.observe(bottomSentinel);
  }

  return {
    element: page,
    activate: () => {
      active = true;
      const hasReplyTarget = Boolean(new URLSearchParams(window.location.search).get('replyTo'));
      void syncSharedChatBackground();
      void safePresence(true).catch(() => {});
      void syncPartnerPresence();
      if (presenceRefreshTimer === null) {
        presenceRefreshTimer = window.setInterval(() => {
          if (active && !partnerOnline && partnerLastSeenAt) renderPresenceUi();
        }, 60_000);
      }
      if (!scrollState.initialized) {
        void loadInitialMessages().then(() => focusReplyFromQuery());
      } else {
        if (!hasReplyTarget) {
          pinThreadToBottom();
        }
        startPolling();
        void refreshLatestMessages().then(() => {
          if (active && (bottomPinActive || scrollState.isNearBottom) && !hasReplyTarget) {
            snapScrollToBottomNow();
            setNearBottom(true);
          }
        });
        void focusReplyFromQuery();
      }
      startPolling();
      void handlePendingShare();
      flushOutbox();
    },
    deactivate: () => {
      active = false;
      cancelBottomPin();
      stopPolling();
      closeSearchBar();
      closeComposerPopovers();
      closeVoiceRecorder();
      stopActiveVoicePlayback();
      boiSuggestWrap.hidden = true;
      activeTypingLabel = null;
      renderPresenceUi();
      typingIndicator.setPartnerTyping(false);
      if (presenceRefreshTimer !== null) {
        window.clearInterval(presenceRefreshTimer);
        presenceRefreshTimer = null;
      }
      if (typingTimer !== null) window.clearTimeout(typingTimer);
      if (typingStopTimer !== null) window.clearTimeout(typingStopTimer);
      typingTimer = typingStopTimer = null;
      void safeTyping(false).catch(() => {});
      void safePresence(false).catch(() => {});
    },
    destroy: () => {
      active = false;
      stopPolling();
      closeSearchBar();
      closeComposerPopovers();
      closeVoiceRecorder();
      stopActiveVoicePlayback();
      stickerPicker.destroy();
      typingIndicator.destroy();
      window.removeEventListener('lovecheck:realtime-event', handleRealtimeEvent);
      window.removeEventListener('lovecheck:chat-paste-photo', handlePastedPhotoEvent);
      window.removeEventListener('lovecheck:sticker-created', handleStickerCreatedEvent);
      window.removeEventListener('lovecheck:android-share', handleAndroidShare);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (presenceRefreshTimer !== null) window.clearInterval(presenceRefreshTimer);
      if (searchDebounceTimer !== null) window.clearTimeout(searchDebounceTimer);
      if (typingTimer !== null) window.clearTimeout(typingTimer);
      if (typingStopTimer !== null) window.clearTimeout(typingStopTimer);
      cancelBottomPin();
      if (scrollFrame !== null) window.cancelAnimationFrame(scrollFrame);
      if (inputResizeFrame !== null) window.cancelAnimationFrame(inputResizeFrame);
      composerResizeObserver?.disconnect();
      threadResizeObserver?.disconnect();
      window.visualViewport?.removeEventListener('resize', handleViewportResize);
      observer?.disconnect();
      thread.removeEventListener('scroll', handleScroll);
      thread.removeEventListener('wheel', handleUserScrollIntent);
      thread.removeEventListener('touchstart', handleUserScrollIntent);
      thread.removeEventListener('pointerdown', handleUserScrollIntent);
      thread.removeEventListener('load', handleThreadMediaLoad, true);
      thread.removeEventListener('click', onThreadClick);
      form.removeEventListener('submit', sendMessage);
      sendButton.removeEventListener('pointerdown', preserveComposerFocus);
      sendButton.removeEventListener('mousedown', preserveComposerFocus);
      backgroundActionButton.removeEventListener('click', onBackgroundButtonClick);
      searchActionButton.removeEventListener('click', onSearchButtonClick);
      searchCloseButton.removeEventListener('click', closeSearchBar);
      searchInput.removeEventListener('input', onSearchInput);
      page.removeEventListener('keydown', onPageKeyDown);
      page.removeEventListener('paste', onPagePaste);
      clearSelectedPhoto();
      pendingPreviewUrls.forEach((url) => revokePreviewUrl(url));
      pendingPreviewUrls.clear();
    },
  };
}
