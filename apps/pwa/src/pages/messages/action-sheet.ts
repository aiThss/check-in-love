import { addAlbumItems, createAlbum, listAlbums, type AlbumDto } from '../../api/albums';
import { ensureMessageCheckin } from '../../api/messages';
import type { ChatMessage } from '../../api/types';
import { showToast } from '../../components/toast';
import { createField } from '../../ui/forms';
import { createEmojiPicker, flyEmojiToTarget, type EmojiPickerController } from '../../ui/emoji-picker';
import { triggerHaptic } from '../../ui/haptics';
import { iconMarkup, type IconName } from '../../ui/icons/icons';
import { openDialog, openSheet } from '../../ui/overlays';
import { createButton } from '../../ui/primitives';
import { isLiquidGlassStyle } from '../../ui/style-theme';
import { openGlassLongPressMenu } from '../../ui/liquid-glass-bridge/enhance';
import type { GlassMenuItemOption } from '../../ui/liquid-glass-bridge/index';
import { downloadPrivateMedia } from '../../utils/media-download';
import { messageText } from './format';

export const SHEET_REACTION_ITEMS: ReadonlyArray<{ key: string; label: string }> = [
  { key: '❤️', label: 'Thả tim' },
  { key: '😂', label: 'Haha' },
  { key: '🥹', label: 'Xúc động' },
  { key: '🔥', label: 'Cháy quá' },
  { key: '👍', label: 'Thích' },
  { key: '😮', label: 'Bất ngờ' },
];

export interface MessageActionSheetOptions {
  item: ChatMessage;
  isSticker: boolean;
  flyTargetEl?: HTMLElement | null;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onEdit?: (nextText: string) => Promise<void>;
  onDelete?: () => Promise<void>;
}

async function openAddChatPhotoToAlbumSheet(item: ChatMessage): Promise<void> {
  const container = document.createElement('div');
  container.className = 'c-msg-album-picker';
  container.innerHTML = `<p class="c-msg-album-picker__hint">Đang tải danh sách Album chung...</p>`;

  const sheet = openSheet({
    title: 'Thêm vào Album chung',
    content: container,
  });

  let checkinId = item.referencedCheckin?.checkinId ?? '';
  try {
    if (!checkinId) {
      const ensured = await ensureMessageCheckin(item.id);
      checkinId = ensured.checkinId;
    }
    const albums = await listAlbums();
    renderAlbumOptions(container, albums, checkinId, () => sheet.close());
  } catch (err) {
    const errEl = document.createElement('p');
    errEl.className = 'c-msg-album-picker__hint';
    errEl.textContent = (err as Error).message || 'Không tải được danh sách Album';
    container.replaceChildren(errEl);
  }
}

function renderAlbumOptions(
  container: HTMLElement,
  albums: AlbumDto[],
  checkinId: string,
  closeSheet: () => void,
): void {
  container.replaceChildren();

  const list = document.createElement('div');
  list.className = 'c-msg-album-list';

  if (albums.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'c-msg-album-picker__hint';
    empty.textContent = 'Chưa có album chung nào. Hãy tạo nhanh album đầu tiên bên dưới nhé.';
    list.appendChild(empty);
  } else {
    albums.forEach((album) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'c-msg-sheet-row';
      btn.innerHTML = `
        <span class="c-msg-sheet-row__icon">${iconMarkup('gallery', { size: 20 })}</span>
        <span class="c-msg-sheet-row__label"></span>
        <span class="c-msg-album-count"></span>
      `;
      btn.querySelector<HTMLElement>('.c-msg-sheet-row__label')!.textContent = album.name;
      btn.querySelector<HTMLElement>('.c-msg-album-count')!.textContent = `${album.itemCount} ảnh`;
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        triggerHaptic('tap');
        try {
          await addAlbumItems(album.id, [checkinId]);
          showToast(`Đã thêm ảnh vào "${album.name}"`, 'success');
          closeSheet();
        } catch (err) {
          btn.disabled = false;
          showToast((err as Error).message || 'Chưa thêm được ảnh vào album', 'error');
        }
      });
      list.appendChild(btn);
    });
  }

  const createForm = document.createElement('form');
  createForm.className = 'c-msg-album-create';
  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.className = 'c-input';
  nameInput.maxLength = 40;
  nameInput.placeholder = 'Hoặc tạo album mới...';
  nameInput.setAttribute('aria-label', 'Tên album mới');

  const createBtn = createButton({
    label: 'Tạo & thêm',
    variant: 'primary',
    size: 'sm',
    pill: true,
    type: 'submit',
  });

  createForm.append(nameInput, createBtn.element);
  createForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = nameInput.value.trim();
    if (!name) {
      nameInput.focus();
      return;
    }
    createBtn.setLoading(true, 'Đang lưu...');
    try {
      const created = await createAlbum({ name, coverCheckinId: checkinId });
      await addAlbumItems(created.id, [checkinId]);
      showToast(`Đã tạo album "${created.name}" và lưu ảnh!`, 'success');
      closeSheet();
    } catch (err) {
      createBtn.setLoading(false);
      showToast((err as Error).message || 'Không tạo được album mới', 'error');
    }
  });

  container.append(list, createForm);
}

function createActionRow(
  iconName: IconName,
  label: string,
  options: { danger?: boolean; actionKey: string; onClick: () => void },
): HTMLButtonElement {
  const row = document.createElement('button');
  row.type = 'button';
  row.className = `c-msg-sheet-row${options.danger ? ' is-danger' : ''}`;
  row.dataset.msgAction = options.actionKey;
  row.setAttribute('role', 'menuitem');
  row.innerHTML = `
    <span class="c-msg-sheet-row__icon" aria-hidden="true">${iconMarkup(iconName, { size: 20 })}</span>
    <span class="c-msg-sheet-row__label">${label}</span>
  `;
  row.addEventListener('click', (event) => {
    event.stopPropagation();
    options.onClick();
  });
  return row;
}

let activeActionSheetClose: (() => void) | null = null;

export function openMessageActionSheet(options: MessageActionSheetOptions): { close: () => void } {
  const { item, isSticker, flyTargetEl, onReact, onReply, onEdit, onDelete } = options;
  if (activeActionSheetClose) {
    const prevClose = activeActionSheetClose;
    activeActionSheetClose = null;
    prevClose();
  }
  triggerHaptic('select');

  if (isLiquidGlassStyle()) {
    const copyableText = messageText(item).trim();
    const canEdit = Boolean(
      onEdit && item.isOwn && !item.isAi && (item.type === 'text' || item.type === 'checkin_reply'),
    );
    const isRegularPhoto = Boolean(item.imageUrl && !isSticker);
    const canDelete = Boolean(onDelete && (item.isOwn || item.isAi));

    const menuItems: GlassMenuItemOption[] = [
      {
        label: 'Thả tim ❤️',
        icon: 'heart',
        onSelect: () => onReact('❤️'),
      },
      {
        label: 'Trả lời tin nhắn',
        icon: 'reply',
        onSelect: () => onReply(),
      },
    ];
    if (copyableText) {
      menuItems.push({
        label: 'Sao chép tin nhắn',
        icon: 'copy',
        onSelect: () => {
          void navigator.clipboard?.writeText(copyableText)
            .then(() => showToast('Đã sao chép tin nhắn', 'success'))
            .catch(() => showToast('Không thể sao chép lúc này', 'error'));
        },
      });
    }
    if (canEdit && onEdit) {
      menuItems.push({
        label: 'Chỉnh sửa tin nhắn',
        icon: 'edit',
        onSelect: () => {
          const field = createField({
            label: 'Nội dung tin nhắn',
            multiline: true,
            rows: 3,
            value: messageText(item),
          });
          openDialog({
            title: 'Chỉnh sửa tin nhắn',
            description: field.element,
            confirmLabel: 'Lưu',
            onConfirm: async () => {
              const nextText = field.getValue().trim();
              if (!nextText) return;
              await onEdit(nextText);
            },
          });
        },
      });
    }
    if (isRegularPhoto && item.imageUrl) {
      const photoUrl = item.imageUrl;
      menuItems.push({
        label: 'Thêm vào Album chung',
        icon: 'gallery',
        onSelect: () => void openAddChatPhotoToAlbumSheet(item),
      });
      menuItems.push({
        label: 'Lưu ảnh chất lượng gốc',
        icon: 'download',
        onSelect: () => {
          showToast('Đang tải ảnh chất lượng gốc...', 'info');
          void downloadPrivateMedia(photoUrl, {
            fileName: `check-in-love-chat-${item.id.slice(-8)}.jpg`,
          })
            .then(() => showToast('Đã lưu ảnh về thiết bị!', 'success'))
            .catch(() => showToast('Không thể lưu ảnh lúc này, thử lại nhé', 'error'));
        },
      });
    }
    if (canDelete && onDelete) {
      menuItems.push({
        label: 'Thu hồi tin nhắn',
        icon: 'delete',
        destructive: true,
        separatorBefore: true,
        onSelect: () => {
          openDialog({
            title: 'Thu hồi tin nhắn?',
            description: item.isAi
              ? 'Tin nhắn trả lời này của Boi sẽ được gỡ khỏi cuộc trò chuyện.'
              : 'Tin nhắn này sẽ được thu hồi khỏi cuộc trò chuyện của hai đứa.',
            confirmLabel: 'Thu hồi',
            danger: true,
            onConfirm: async () => {
              await onDelete();
            },
          });
        },
      });
    }

    const menuHandle = openGlassLongPressMenu(flyTargetEl ?? null, 'Tùy chọn tin nhắn', menuItems, () => {
      if (activeActionSheetClose === closeMenu) activeActionSheetClose = null;
    });
    const closeMenu = () => {
      if (activeActionSheetClose === closeMenu) activeActionSheetClose = null;
      menuHandle.close();
    };
    activeActionSheetClose = closeMenu;
    return { close: closeMenu };
  }

  const content = document.createElement('div');
  content.className = 'c-msg-sheet-wrap';

  // 1. Floating 6-emoji sticker reaction bar (matching Image 1)
  const reactionBar = document.createElement('div');
  reactionBar.className = 'c-msg-sheet-reacts';
  reactionBar.setAttribute('role', 'group');
  reactionBar.setAttribute('aria-label', 'Thả cảm xúc nhanh');

  const myReacted = new Set(
    (item.reactions ?? []).filter((r) => r.reactedByMe).map((r) => r.type),
  );

  let closeSheet = () => {};
  let expandedPicker: EmojiPickerController | null = null;

  for (const reaction of SHEET_REACTION_ITEMS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `c-msg-sheet-react-btn${myReacted.has(reaction.key) ? ' is-selected' : ''}`;
    btn.dataset.reactionKey = reaction.key;
    btn.setAttribute('aria-label', reaction.label);
    btn.setAttribute('aria-pressed', String(myReacted.has(reaction.key)));
    btn.textContent = reaction.key;
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      const fromRect = btn.getBoundingClientRect();
      closeSheet();
      flyEmojiToTarget(reaction.key, fromRect, flyTargetEl ?? null);
      onReact(reaction.key);
    });
    reactionBar.appendChild(btn);
  }

  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'c-msg-sheet-react-more';
  moreBtn.dataset.msgAction = 'more-emojis';
  moreBtn.setAttribute('aria-label', 'Chọn thêm biểu tượng cảm xúc');
  moreBtn.setAttribute('aria-expanded', 'false');
  moreBtn.innerHTML =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  reactionBar.appendChild(moreBtn);
  content.appendChild(reactionBar);

  const emojiSlot = document.createElement('div');
  emojiSlot.className = 'c-msg-sheet-emoji-slot';
  emojiSlot.hidden = true;
  content.appendChild(emojiSlot);

  moreBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    triggerHaptic('select');
    const willOpen = emojiSlot.hidden;
    emojiSlot.hidden = !willOpen;
    actionList.hidden = willOpen;
    moreBtn.setAttribute('aria-expanded', String(willOpen));
    if (willOpen && !expandedPicker) {
      expandedPicker = createEmojiPicker({
        mode: 'reaction',
        compact: true,
        selectedEmojis: myReacted,
        onSelect: (emoji, meta) => {
          const fromRect = meta.sourceRect;
          closeSheet();
          flyEmojiToTarget(emoji, fromRect, flyTargetEl ?? null);
          onReact(emoji);
        },
      });
      emojiSlot.appendChild(expandedPicker.element);
    }
  });

  // 2. Smart contextual action list
  const actionList = document.createElement('div');
  actionList.className = 'c-msg-sheet-list';
  actionList.setAttribute('role', 'menu');

  // Always available: Trả lời tin nhắn
  actionList.appendChild(
    createActionRow('reply', 'Trả lời tin nhắn', {
      actionKey: 'reply',
      onClick: () => {
        closeSheet();
        onReply();
      },
    }),
  );

  // Text messages: Sao chép tin nhắn
  const copyableText = messageText(item).trim();
  if (copyableText) {
    actionList.appendChild(
      createActionRow('copy', 'Sao chép tin nhắn', {
        actionKey: 'copy',
        onClick: () => {
          closeSheet();
          void navigator.clipboard?.writeText(copyableText)
            .then(() => showToast('Đã sao chép tin nhắn', 'success'))
            .catch(() => showToast('Không thể sao chép lúc này', 'error'));
        },
      }),
    );
  }

  // Own editable text message: Chỉnh sửa tin nhắn
  const canEdit = Boolean(
    onEdit
    && item.isOwn
    && !item.isAi
    && (item.type === 'text' || item.type === 'checkin_reply'),
  );
  if (canEdit && onEdit) {
    actionList.appendChild(
      createActionRow('edit', 'Chỉnh sửa tin nhắn', {
        actionKey: 'edit',
        onClick: () => {
          closeSheet();
          const field = createField({
            label: 'Nội dung tin nhắn',
            multiline: true,
            rows: 3,
            value: messageText(item),
          });
          openDialog({
            title: 'Chỉnh sửa tin nhắn',
            description: field.element,
            confirmLabel: 'Lưu',
            onConfirm: async () => {
              const nextText = field.getValue().trim();
              if (!nextText) return;
              await onEdit(nextText);
            },
          });
        },
      }),
    );
  }

  // Photo messages (non-sticker): Thêm vào Album chung + Lưu ảnh chất lượng gốc
  const isRegularPhoto = Boolean(item.imageUrl && !isSticker);
  if (isRegularPhoto && item.imageUrl) {
    const photoUrl = item.imageUrl;
    actionList.appendChild(
      createActionRow('gallery', 'Thêm vào Album chung', {
        actionKey: 'album',
        onClick: () => {
          closeSheet();
          void openAddChatPhotoToAlbumSheet(item);
        },
      }),
    );

    actionList.appendChild(
      createActionRow('download', 'Lưu ảnh chất lượng gốc', {
        actionKey: 'download',
        onClick: () => {
          closeSheet();
          showToast('Đang tải ảnh chất lượng gốc...', 'info');
          void downloadPrivateMedia(photoUrl, {
            fileName: `check-in-love-chat-${item.id.slice(-8)}.jpg`,
          })
            .then(() => showToast('Đã lưu ảnh về thiết bị!', 'success'))
            .catch(() => showToast('Không thể lưu ảnh lúc này, thử lại nhé', 'error'));
        },
      }),
    );
  }

  // Own messages OR @boi AI messages: Thu hồi tin nhắn
  const canDelete = Boolean(onDelete && (item.isOwn || item.isAi));
  if (canDelete && onDelete) {
    actionList.appendChild(
      createActionRow('delete', 'Thu hồi tin nhắn', {
        actionKey: 'delete',
        danger: true,
        onClick: () => {
          closeSheet();
          openDialog({
            title: 'Thu hồi tin nhắn?',
            description: item.isAi
              ? 'Tin nhắn trả lời này của Boi sẽ được gỡ khỏi cuộc trò chuyện.'
              : 'Tin nhắn này sẽ được thu hồi khỏi cuộc trò chuyện của hai đứa.',
            confirmLabel: 'Thu hồi',
            danger: true,
            onConfirm: async () => {
              await onDelete();
            },
          });
        },
      }),
    );
  }

  content.appendChild(actionList);

  const sheet = openSheet({
    content,
    onClose: () => {
      expandedPicker?.destroy();
      expandedPicker = null;
      if (activeActionSheetClose === closeSheet) {
        activeActionSheetClose = null;
      }
    },
  });
  sheet.element.classList.add('c-msg-action-sheet');
  closeSheet = () => {
    if (activeActionSheetClose === closeSheet) {
      activeActionSheetClose = null;
    }
    sheet.close();
  };
  activeActionSheetClose = closeSheet;

  return { close: closeSheet };
}
