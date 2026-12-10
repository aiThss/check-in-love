import type {
  CheckInType as SharedCheckInType,
  MoodType as SharedMoodType,
  User as SharedUser,
} from '@checkinlove/shared';

export type CheckInType = SharedCheckInType;
export type ReactionType = string;

export type MoodType =
  | SharedMoodType
  | 'love'
  | 'excited'
  | 'calm';

export interface User extends Omit<SharedUser, 'role' | 'status'> {
  deviceId: string;
  googleId?: string;
}

export interface Couple {
  id: string;
  code: string;
  loveStartDate?: string;
  streak: number;
  totalDays: number;
  createdAt: string;
}

export type ChatBackgroundKind = 'preset' | 'custom';

export interface ChatBackgroundSnapshot {
  kind: ChatBackgroundKind;
  id?: string;
  imageUrl?: string;
  label: string;
  updatedAt?: string;
}

export interface Reaction {
  type: ReactionType;
  count: number;
  reactedByMe: boolean;
}

export interface CheckInReply {
  userId: string;
  userName: string;
  message: string;
  isOwn: boolean;
  createdAt: string;
}

export interface MessageReplyReference {
  messageId: string;
  senderId: string;
  senderName: string;
  type: CheckInType;
  textSnippet?: string;
  mediaUrl?: string;
}

export interface CheckInVenue {
  id: string;
  name: string;
}

export interface CheckIn {
  id: string;
  userId: string;
  coupleId: string;
  type: CheckInType;
  photoUrl?: string;
  audioUrl?: string;
  audioDurationMs?: number;
  audioWaveform?: number[];
  caption?: string;
  includeScratch?: boolean;
  surpriseText?: string;
  mood?: MoodType;
  venue?: CheckInVenue | null;
  reactions: Reaction[];
  replies: CheckInReply[];
  replyTo?: MessageReplyReference;
  ownerName: string;
  ownerAvatarUrl?: string;
  isOwn: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ChatMessageType = 'text' | 'image' | 'checkin_reply' | 'voice';

export interface ChatMessageReplyReference {
  messageId: string;
  senderId: string;
  senderName: string;
  type: ChatMessageType;
  textSnippet?: string;
  mediaUrl?: string;
}

export interface ChatMessageReaction {
  type: string;
  count: number;
  reactedByMe: boolean;
}

export interface ChatMessageAttachment {
  url: string;
  storagePath?: string;
  mimeType: string;
  width?: number;
  height?: number;
  sizeBytes?: number;
}

export interface ReferencedCheckin {
  checkinId: string;
  ownerId: string;
  ownerName: string;
  type: CheckInType;
  caption?: string;
  mood?: MoodType;
  imageUrl?: string;
  createdAt: string;
}

export type ChatSystemEvent =
  | {
      kind: 'background_changed';
      backgroundKind: ChatBackgroundKind;
      backgroundId?: string;
      backgroundLabel: string;
      backgroundImageUrl?: string;
    }
  | {
      kind: 'ai_boi';
      model?: string;
      triggeredByUserId?: string;
    };

export interface ChatMessage {
  id: string;
  coupleId: string;
  senderId: string;
  senderName: string;
  isAi?: boolean;
  type: ChatMessageType;
  text?: string;
  imageUrl?: string;
  audioUrl?: string;
  audioDurationMs?: number;
  audioWaveform?: number[];
  attachments?: ChatMessageAttachment[];
  replyTo?: ChatMessageReplyReference;
  referencedCheckin?: ReferencedCheckin;
  systemEvent?: ChatSystemEvent;
  reactions?: ChatMessageReaction[];
  readBy?: string[];
  editedAt?: string;
  editHistory?: ChatMessageEditHistoryEntry[];
  deletedAt?: string;
  clientMutationId?: string;
  isOwn: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessageEditHistoryEntry {
  text: string;
  editedAt: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface RandomCategory {
  category: string;
  icon: string;
  label: string;
  description: string;
  usageCount: number;
}

export interface RandomItem {
  category: string;
  prompt: string;
  detail: string | null;
  event?: {
    id: string;
    coupleId: string;
    userId: string;
    category: string;
    prompt: string;
    detail?: string;
    createdAt: string;
  };
}

export interface RandomHistoryItem {
  _id: string;
  coupleId: string;
  userId: string;
  category: string;
  prompt: string;
  detail?: string;
  createdAt: string;
}
