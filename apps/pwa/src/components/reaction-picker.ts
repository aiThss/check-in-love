import { addReaction } from '../api/checkins';
import { closeModal, showModal } from './modal';
import { showToast } from './toast';
import { createEmojiPicker, flyEmojiToTarget } from '../ui/emoji-picker';
import { triggerHaptic } from '../ui/haptics';
import { isEmojiOnlyTextValue } from '../data/emoji-catalog';
import { renderReactionSymbolHtml } from '../ui/reactions';
import type { CheckIn } from '../api/types';

export { BESPOKE_REACTIONS, MOOD_ICON_LOOKUP, createReactionTray, renderReactionSymbolHtml } from '../ui/reactions';

export interface OpenReactionPickerOptions {
  readonly targetEl?: HTMLElement | null;
}

export function reactionPillsHtml(checkin: CheckIn): string {
  return checkin.reactions
    .filter((reaction) => reaction.count > 0)
    .slice(0, 6)
    .map(
      (reaction) =>
        `<span class="reaction-pill${reaction.reactedByMe ? ' selected' : ''}">${renderReactionSymbolHtml(reaction.type, Boolean(reaction.reactedByMe))}${reaction.count > 1 ? `<strong>${reaction.count}</strong>` : ''}</span>`,
    )
    .join('');
}

export function isEmojiOnlyReaction(value: string): boolean {
  return isEmojiOnlyTextValue(value);
}

export function openReactionPicker(
  checkin: CheckIn,
  onUpdated?: () => void,
  options?: OpenReactionPickerOptions,
): void {
  const content = document.createElement('div');
  content.className = 'c-ep-modal';

  const selectedSet = new Set<string>(
    (checkin.reactions ?? []).filter((r) => r.reactedByMe).map((r) => r.type),
  );

  let submitting = false;
  const picker = createEmojiPicker({
    mode: 'reaction',
    selectedEmojis: selectedSet,
    onSelect: async (emoji, meta) => {
      if (submitting) return;
      submitting = true;
      const fromRect = meta.sourceRect;
      triggerHaptic('tap');
      closeModal();
      flyEmojiToTarget(emoji, fromRect, options?.targetEl ?? null);
      try {
        checkin.reactions = await addReaction(checkin.id, emoji);
        onUpdated?.();
      } catch {
        showToast('Không gửi được cảm xúc, thử lại nhé', 'error');
      } finally {
        submitting = false;
      }
    },
  });

  content.appendChild(picker.element);

  showModal({
    title: 'Thả biểu tượng cảm xúc',
    content,
    center: true,
    modalClass: 'c-ep-dialog',
    autoFocus: false,
    onCancel: () => picker.destroy(),
  });
}
