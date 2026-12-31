export type ActiveTab = 'shelf' | 'friends' | 'categories' | 'admin';
export type ItemStatus = 'SAVED' | 'ARCHIVED';
export type FieldType = 'string' | 'number' | 'url' | 'list' | 'boolean';
export type UiTheme = 'tui' | 'polinni_dark' | 'polinni_light';

export interface UserProfile {
  id: number;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  theme: UiTheme;
  accentColor?: string | null;
  createdAt: string;
  isAdmin: boolean;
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

export interface AdminSummaryStats {
  totalUsers: number;
  newUsersLast7Days: number;
  newUsersLast30Days: number;
  activeUsersLast7Days: number;
  telegramLinkedUsers: number;
  totalItems: number;
  publicItems: number;
  privateItems: number;
  itemsWithImages: number;
  itemsWithSourceUrl: number;
  newItemsLast24h: number;
  newItemsLast7Days: number;
  newItemsLast30Days: number;
  totalCategories: number;
  acceptedFriendships: number;
  pendingFriendships: number;
}

export interface AdminTopCategoryStat {
  slug: string;
  name: string;
  icon: string;
  accentColor: string;
  userCount: number;
  itemCount: number;
}

export interface AdminDailyActivityPoint {
  date: string;
  itemsCreated: number;
  usersRegistered: number;
}

export interface AdminTableStat {
  tableName: string;
  rowCount: number;
  totalBytes: number;
  tableBytes: number;
  indexBytes: number;
  toastBytes: number;
}

export interface AdminDatabaseStats {
  databaseName: string;
  postgresVersion: string;
  totalSizeBytes: number;
  activeConnections: number;
  maxConnections: number;
  cacheHitRatio: number;
  tables: AdminTableStat[];
}

export interface AdminExtensionStat {
  extension: string;
  fileCount: number;
  totalBytes: number;
}

export interface AdminStorageStats {
  uploadDir: string;
  fileCount: number;
  totalBytes: number;
  orphanedFileCount: number;
  orphanedBytes: number;
  cleanableOrphanCount: number;
  cleanableOrphanBytes: number;
  diskTotalBytes: number;
  diskUsableBytes: number;
  diskUsedBytes: number;
  byExtension: AdminExtensionStat[];
  orphanCleanupEnabled: boolean;
  orphanCleanupCron: string;
  orphanCleanupZone: string;
  lastAutoCleanupAt?: string | null;
  lastAutoCleanupFiles: number;
  lastAutoCleanupBytes: number;
}

export interface AdminUserRow {
  id: number;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  createdAt: string;
  isAdmin: boolean;
  totalItems: number;
  publicItems: number;
  privateItems: number;
  categoryCount: number;
  friendCount: number;
  telegramLinked: boolean;
  telegramUsername?: string | null;
  lastItemAt?: string | null;
  mediaBytes: number;
}

export interface AdminSystemStats {
  jvmUptimeSeconds: number;
  jvmHeapUsedBytes: number;
  jvmHeapMaxBytes: number;
  javaVersion: string;
  availableProcessors: number;
  aiModel: string;
  aiCloudEnabled: boolean;
  aiCloudModels: string[];
  ruProxyEnabled: boolean;
  telegramBotEnabled: boolean;
  youtubeCookiesConfigured: boolean;
  serverTime: string;
}

export interface AdminOverview {
  summary: AdminSummaryStats;
  itemsByStatus: Record<string, number>;
  topCategories: AdminTopCategoryStat[];
  dailyActivity: AdminDailyActivityPoint[];
  database: AdminDatabaseStats;
  storage: AdminStorageStats;
  users: AdminUserRow[];
  system: AdminSystemStats;
}

export interface AdminOrphanCleanupResult {
  deletedFiles: number;
  freedBytes: number;
}
