export type ItemStatus = 'INBOX' | 'SAVED' | 'DONE' | 'ARCHIVED';
export type FieldType = 'string' | 'number' | 'url' | 'list' | 'boolean';

export interface UserProfile {
  id: number;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: UserProfile;
}

export interface FieldDefinition {
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  placeholder?: string;
}

export interface Category {
  id: number;
  slug: string;
  name: string;
  icon: string;
  accentColor: string;
  description?: string;
  fieldSchema: FieldDefinition[];
  isSystem: boolean;
  itemCount: number;
  createdAt: string;
}

export interface Item {
  id: number;
  ownerId: number;
  ownerUsername: string;
  ownerAvatarUrl?: string | null;
  categoryId: number;
  categorySlug: string;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  title: string;
  status: ItemStatus;
  isPrivate: boolean;
  summary?: string;
  imageUrl?: string;
  sourceUrl?: string;
  metadata: Record<string, unknown>;
  tags: string[];
  rawInput?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ItemPayload {
  categoryId: number;
  title: string;
  status: ItemStatus;
  isPrivate: boolean;
  summary?: string;
  imageUrl?: string;
  sourceUrl?: string;
  metadata: Record<string, unknown>;
  tags: string[];
  rawInput?: string;
}

export interface AnalyzeDraft {
  categoryId: number;
  categorySlug: string;
  title: string;
  summary: string;
  imageUrl?: string;
  sourceUrl?: string;
  metadata: Record<string, unknown>;
  tags: string[];
  rawInput?: string;
  aiUsed: boolean;
  aiModel: string;
  aiNote: string;
  pipelineSteps: string[];
}

export interface AiStatus {
  available: boolean;
  baseUrl: string;
  model: string;
  visionModel: string;
  webSearchEnabled: boolean;
  message: string;
  youtubeCookiesConfigured: boolean;
  whisperAvailable: boolean;
  canManageCookies: boolean;
}

export interface FriendEntry {
  friendshipId: number;
  userId: number;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  status: 'PENDING' | 'ACCEPTED' | 'BLOCKED';
  incoming: boolean;
  publicItemCount: number;
  since: string;
}

export interface FriendsOverview {
  friends: FriendEntry[];
  incomingRequests: FriendEntry[];
  outgoingRequests: FriendEntry[];
}

export interface UserSearchResult {
  id: number;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  relation: 'NONE' | 'FRIEND' | 'PENDING_OUT' | 'PENDING_IN';
}

export interface TelegramStatus {
  botConfigured: boolean;
  botUsername: string;
  linked: boolean;
  telegramUserId?: number | null;
  telegramUsername?: string | null;
  linkedAt?: string | null;
}

export interface TelegramCodeResponse {
  code: string;
  expiresAt: string;
  expiresInSeconds: number;
  alreadyLinked: boolean;
  botUsername: string;
}
