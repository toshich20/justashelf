package dev.justashelf.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;

public class AdminDtos {

    public record AdminOverview(
        SummaryStats summary,
        Map<String, Long> itemsByStatus,
        List<TopCategoryStat> topCategories,
        List<DailyActivityPoint> dailyActivity,
        DatabaseStats database,
        StorageStats storage,
        List<AdminUserRow> users,
        SystemStats system
    ) {}

    public record SummaryStats(
        long totalUsers,
        long newUsersLast7Days,
        long newUsersLast30Days,
        long activeUsersLast7Days,
        long telegramLinkedUsers,
        long totalItems,
        long publicItems,
        long privateItems,
        long itemsWithImages,
        long itemsWithSourceUrl,
        long newItemsLast24h,
        long newItemsLast7Days,
        long newItemsLast30Days,
        long totalCategories,
        long acceptedFriendships,
        long pendingFriendships
    ) {}

    public record TopCategoryStat(
        String slug,
        String name,
        String icon,
        String accentColor,
        long userCount,
        long itemCount
    ) {}

    public record DailyActivityPoint(
        String date,
        long itemsCreated,
        long usersRegistered
    ) {}

    public record DatabaseStats(
        String databaseName,
        String postgresVersion,
        long totalSizeBytes,
        int activeConnections,
        int maxConnections,
        double cacheHitRatio,
        List<TableStat> tables
    ) {}

    public record TableStat(
        String tableName,
        long rowCount,
        long totalBytes,
        long tableBytes,
        long indexBytes,
        long toastBytes
    ) {}

    public record StorageStats(
        String uploadDir,
        long fileCount,
        long totalBytes,
        long orphanedFileCount,
        long orphanedBytes,
        long cleanableOrphanCount,
        long cleanableOrphanBytes,
        long diskTotalBytes,
        long diskUsableBytes,
        long diskUsedBytes,
        List<ExtensionStat> byExtension,
        boolean orphanCleanupEnabled,
        String orphanCleanupCron,
        String orphanCleanupZone,
        Instant lastAutoCleanupAt,
        long lastAutoCleanupFiles,
        long lastAutoCleanupBytes
    ) {}

    public record ExtensionStat(
        String extension,
        long fileCount,
        long totalBytes
    ) {}

    public record AdminUserRow(
        Long id,
        String username,
        String displayName,
        String avatarUrl,
        Instant createdAt,
        boolean isAdmin,
        long totalItems,
        long publicItems,
        long privateItems,
        long categoryCount,
        long friendCount,
        boolean telegramLinked,
        String telegramUsername,
        Instant lastItemAt,
        long mediaBytes
    ) {}

    public record SystemStats(
        long jvmUptimeSeconds,
        long jvmHeapUsedBytes,
        long jvmHeapMaxBytes,
        String javaVersion,
        int availableProcessors,
        String aiModel,
        boolean aiCloudEnabled,
        List<String> aiCloudModels,
        boolean ruProxyEnabled,
        boolean telegramBotEnabled,
        boolean youtubeCookiesConfigured,
        Instant serverTime
    ) {}

    public record OrphanCleanupResult(
        long deletedFiles,
        long freedBytes
    ) {}
}
