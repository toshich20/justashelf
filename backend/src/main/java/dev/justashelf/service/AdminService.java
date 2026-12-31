package dev.justashelf.service;

import dev.justashelf.config.AppProperties;
import dev.justashelf.dto.AdminDtos.*;
import dev.justashelf.model.ItemStatus;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.nio.file.FileStore;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.stream.Stream;

@Service
public class AdminService {
    private static final Logger log = LoggerFactory.getLogger(AdminService.class);
    private static final Duration ORPHAN_GRACE_PERIOD = Duration.ofHours(1);
    private static final String UPLOADS_PREFIX = "/uploads/";

    private final JdbcTemplate jdbcTemplate;
    private final AppProperties properties;
    private final MediaTranscriptService mediaTranscriptService;
    private final Path uploadRoot;

    private volatile Instant lastAutoCleanupAt;
    private volatile long lastAutoCleanupFiles;
    private volatile long lastAutoCleanupBytes;

    public AdminService(
        JdbcTemplate jdbcTemplate,
        AppProperties properties,
        MediaTranscriptService mediaTranscriptService
    ) {
        this.jdbcTemplate = jdbcTemplate;
        this.properties = properties;
        this.mediaTranscriptService = mediaTranscriptService;
        this.uploadRoot = Path.of(properties.getStorage().getUploadDir()).toAbsolutePath().normalize();
    }

    public AdminOverview getOverview() {
        UploadScanResult uploadScan = scanUploads();

        SummaryStats summary = loadSummaryStats();
        Map<String, Long> itemsByStatus = loadItemsByStatus();
        List<TopCategoryStat> topCategories = loadTopCategories();
        List<DailyActivityPoint> dailyActivity = loadDailyActivity();
        DatabaseStats database = loadDatabaseStats(summary);
        StorageStats storage = buildStorageStats(uploadScan);
        List<AdminUserRow> users = loadUsers(uploadScan.fileSizes(), uploadScan.userMediaFiles());
        SystemStats system = buildSystemStats();

        return new AdminOverview(
            summary,
            itemsByStatus,
            topCategories,
            dailyActivity,
            database,
            storage,
            users,
            system
        );
    }

    public OrphanCleanupResult cleanupOrphanedUploads() {
        UploadScanResult scan = scanUploads();
        Instant cutoff = Instant.now().minus(ORPHAN_GRACE_PERIOD);
        long deleted = 0;
        long freed = 0;

        for (Map.Entry<String, FileMeta> entry : scan.files().entrySet()) {
            String filename = entry.getKey();
            FileMeta meta = entry.getValue();
            if (scan.referencedFilenames().contains(filename)) continue;
            if (meta.lastModified().isAfter(cutoff)) continue;

            Path target = uploadRoot.resolve(filename).normalize();
            if (!target.startsWith(uploadRoot)) continue;
            try {
                if (Files.deleteIfExists(target)) {
                    deleted++;
                    freed += meta.size();
                }
            } catch (IOException e) {
                log.warn("Failed to delete orphaned upload {}: {}", filename, e.getMessage());
            }
        }

        log.info("Admin orphan cleanup removed {} files ({} bytes)", deleted, freed);
        return new OrphanCleanupResult(deleted, freed);
    }

    @Scheduled(
        cron = "${app.storage.orphan-cleanup-cron:0 0 15 * * *}",
        zone = "${app.storage.orphan-cleanup-zone:Europe/Moscow}"
    )
    public void runScheduledOrphanCleanup() {
        if (!properties.getStorage().isOrphanCleanupEnabled()) {
            return;
        }
        try {
            OrphanCleanupResult result = cleanupOrphanedUploads();
            this.lastAutoCleanupAt = Instant.now();
            this.lastAutoCleanupFiles = result.deletedFiles();
            this.lastAutoCleanupBytes = result.freedBytes();
            log.info(
                "Scheduled orphan cleanup finished: removed {} files ({} bytes)",
                result.deletedFiles(),
                result.freedBytes()
            );
        } catch (Exception e) {
            log.error("Scheduled orphan cleanup failed: {}", e.getMessage(), e);
        }
    }

    private SummaryStats loadSummaryStats() {
        return jdbcTemplate.queryForObject("""
            SELECT
              (SELECT COUNT(*) FROM users) AS total_users,
              (SELECT COUNT(*) FROM users WHERE created_at >= NOW() - INTERVAL '7 days') AS new_users_7d,
              (SELECT COUNT(*) FROM users WHERE created_at >= NOW() - INTERVAL '30 days') AS new_users_30d,
              (SELECT COUNT(DISTINCT owner_id) FROM items WHERE created_at >= NOW() - INTERVAL '7 days' OR updated_at >= NOW() - INTERVAL '7 days') AS active_users_7d,
              (SELECT COUNT(*) FROM telegram_links) AS tg_linked_users,
              (SELECT COUNT(*) FROM items) AS total_items,
              (SELECT COUNT(*) FROM items WHERE NOT is_private) AS public_items,
              (SELECT COUNT(*) FROM items WHERE is_private) AS private_items,
              (SELECT COUNT(*) FROM items WHERE image_url IS NOT NULL AND TRIM(image_url) <> '') AS items_with_images,
              (SELECT COUNT(*) FROM items WHERE source_url IS NOT NULL AND TRIM(source_url) <> '') AS items_with_source,
              (SELECT COUNT(*) FROM items WHERE created_at >= NOW() - INTERVAL '24 hours') AS new_items_24h,
              (SELECT COUNT(*) FROM items WHERE created_at >= NOW() - INTERVAL '7 days') AS new_items_7d,
              (SELECT COUNT(*) FROM items WHERE created_at >= NOW() - INTERVAL '30 days') AS new_items_30d,
              (SELECT COUNT(*) FROM categories) AS total_categories,
              (SELECT COUNT(*) FROM friendships WHERE status = 'ACCEPTED') AS accepted_friendships,
              (SELECT COUNT(*) FROM friendships WHERE status = 'PENDING') AS pending_friendships
            """,
            (rs, rowNum) -> new SummaryStats(
                rs.getLong("total_users"),
                rs.getLong("new_users_7d"),
                rs.getLong("new_users_30d"),
                rs.getLong("active_users_7d"),
                rs.getLong("tg_linked_users"),
                rs.getLong("total_items"),
                rs.getLong("public_items"),
                rs.getLong("private_items"),
                rs.getLong("items_with_images"),
                rs.getLong("items_with_source"),
                rs.getLong("new_items_24h"),
                rs.getLong("new_items_7d"),
                rs.getLong("new_items_30d"),
                rs.getLong("total_categories"),
                rs.getLong("accepted_friendships"),
                rs.getLong("pending_friendships")
            )
        );
    }

    private Map<String, Long> loadItemsByStatus() {
        Map<String, Long> result = new LinkedHashMap<>();
        for (ItemStatus st : ItemStatus.values()) {
            result.put(st.name(), 0L);
        }
        jdbcTemplate.query(
            "SELECT status, COUNT(*) AS cnt FROM items GROUP BY status",
            rs -> {
                String status = rs.getString("status");
                if (status != null && result.containsKey(status)) {
                    result.put(status, rs.getLong("cnt"));
                }
            }
        );
        return result;
    }

    private List<TopCategoryStat> loadTopCategories() {
        return jdbcTemplate.query("""
            SELECT
              LOWER(c.slug) AS slug,
              MIN(c.name) AS name,
              MIN(c.icon) AS icon,
              MIN(c.accent_color) AS accent_color,
              COUNT(DISTINCT c.owner_id) AS user_count,
              COUNT(i.id) AS item_count
            FROM categories c
            LEFT JOIN items i ON i.category_id = c.id
            GROUP BY LOWER(c.slug)
            ORDER BY item_count DESC, user_count DESC, slug ASC
            LIMIT 12
            """,
            (rs, rowNum) -> new TopCategoryStat(
                rs.getString("slug"),
                rs.getString("name"),
                rs.getString("icon"),
                rs.getString("accent_color"),
                rs.getLong("user_count"),
                rs.getLong("item_count")
            )
        );
    }

    private List<DailyActivityPoint> loadDailyActivity() {
        return jdbcTemplate.query("""
            WITH days AS (
              SELECT generate_series(
                (CURRENT_DATE - INTERVAL '13 days')::date,
                CURRENT_DATE::date,
                INTERVAL '1 day'
              )::date AS d
            ),
            ic AS (
              SELECT created_at::date AS d, COUNT(*) AS cnt
              FROM items
              WHERE created_at >= (CURRENT_DATE - INTERVAL '13 days')
              GROUP BY 1
            ),
            uc AS (
              SELECT created_at::date AS d, COUNT(*) AS cnt
              FROM users
              WHERE created_at >= (CURRENT_DATE - INTERVAL '13 days')
              GROUP BY 1
            )
            SELECT
              to_char(days.d, 'YYYY-MM-DD') AS day,
              COALESCE(ic.cnt, 0) AS items_created,
              COALESCE(uc.cnt, 0) AS users_registered
            FROM days
            LEFT JOIN ic ON ic.d = days.d
            LEFT JOIN uc ON uc.d = days.d
            ORDER BY days.d ASC
            """,
            (rs, rowNum) -> new DailyActivityPoint(
                rs.getString("day"),
                rs.getLong("items_created"),
                rs.getLong("users_registered")
            )
        );
    }

    private DatabaseStats loadDatabaseStats(SummaryStats summary) {
        Map<String, Long> exactCounts = new HashMap<>();
        exactCounts.put("users", summary.totalUsers());
        exactCounts.put("items", summary.totalItems());
        exactCounts.put("categories", summary.totalCategories());
        exactCounts.put("telegram_links", summary.telegramLinkedUsers());
        Long friendshipsTotal = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM friendships", Long.class);
        Long tgCodesTotal = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM telegram_link_codes", Long.class);
        Long flywayTotal = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM flyway_schema_history", Long.class);
        exactCounts.put("friendships", friendshipsTotal != null ? friendshipsTotal : 0L);
        exactCounts.put("telegram_link_codes", tgCodesTotal != null ? tgCodesTotal : 0L);
        exactCounts.put("flyway_schema_history", flywayTotal != null ? flywayTotal : 0L);

        List<TableStat> tables = jdbcTemplate.query("""
            SELECT
              c.relname AS table_name,
              pg_total_relation_size(c.oid) AS total_bytes,
              pg_relation_size(c.oid) AS table_bytes,
              pg_indexes_size(c.oid) AS index_bytes,
              COALESCE(s.n_live_tup, 0) AS est_rows
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
            WHERE n.nspname = 'public' AND c.relkind = 'r'
            ORDER BY pg_total_relation_size(c.oid) DESC
            """,
            (rs, rowNum) -> {
                String name = rs.getString("table_name");
                long total = rs.getLong("total_bytes");
                long table = rs.getLong("table_bytes");
                long index = rs.getLong("index_bytes");
                long toast = Math.max(0L, total - table - index);
                long rows = exactCounts.getOrDefault(name, rs.getLong("est_rows"));
                return new TableStat(name, rows, total, table, index, toast);
            }
        );

        return jdbcTemplate.queryForObject("""
            SELECT
              current_database() AS db_name,
              current_setting('server_version') AS pg_version,
              pg_database_size(current_database()) AS total_bytes,
              (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()) AS active_conns,
              current_setting('max_connections')::int AS max_conns,
              COALESCE(
                (SELECT CASE WHEN (blks_hit + blks_read) > 0
                             THEN ROUND((blks_hit::numeric / (blks_hit + blks_read)) * 100, 2)
                             ELSE 100.0 END
                 FROM pg_stat_database WHERE datname = current_database()),
                100.0
              ) AS cache_hit_ratio
            """,
            (rs, rowNum) -> new DatabaseStats(
                rs.getString("db_name"),
                rs.getString("pg_version"),
                rs.getLong("total_bytes"),
                rs.getInt("active_conns"),
                rs.getInt("max_conns"),
                rs.getDouble("cache_hit_ratio"),
                tables
            )
        );
    }

    private List<AdminUserRow> loadUsers(Map<String, Long> fileSizes, Map<Long, Set<String>> userMediaFiles) {
        Long firstUserId = jdbcTemplate.query(
            "SELECT id FROM users ORDER BY id ASC LIMIT 1",
            rs -> rs.next() ? rs.getLong("id") : null
        );

        return jdbcTemplate.query("""
            SELECT
              u.id,
              u.username,
              u.display_name,
              u.avatar_url,
              u.created_at,
              COALESCE(it.total_items, 0) AS total_items,
              COALESCE(it.public_items, 0) AS public_items,
              COALESCE(it.private_items, 0) AS private_items,
              it.last_item_at,
              COALESCE(cat.cat_count, 0) AS category_count,
              COALESCE(fr.friend_count, 0) AS friend_count,
              (tl.id IS NOT NULL) AS telegram_linked,
              tl.telegram_username
            FROM users u
            LEFT JOIN (
              SELECT
                owner_id,
                COUNT(*) AS total_items,
                COUNT(*) FILTER (WHERE NOT is_private) AS public_items,
                COUNT(*) FILTER (WHERE is_private) AS private_items,
                MAX(GREATEST(created_at, updated_at)) AS last_item_at
              FROM items
              GROUP BY owner_id
            ) it ON it.owner_id = u.id
            LEFT JOIN (
              SELECT owner_id, COUNT(*) AS cat_count
              FROM categories
              GROUP BY owner_id
            ) cat ON cat.owner_id = u.id
            LEFT JOIN (
              SELECT uid, COUNT(*) AS friend_count
              FROM (
                SELECT user_id AS uid FROM friendships WHERE status = 'ACCEPTED'
                UNION ALL
                SELECT friend_id AS uid FROM friendships WHERE status = 'ACCEPTED'
              ) x
              GROUP BY uid
            ) fr ON fr.uid = u.id
            LEFT JOIN telegram_links tl ON tl.user_id = u.id
            ORDER BY u.id ASC
            """,
            (rs, rowNum) -> {
                Long id = rs.getLong("id");
                Timestamp createdTs = rs.getTimestamp("created_at");
                Timestamp lastItemTs = rs.getTimestamp("last_item_at");

                long mediaBytes = 0L;
                Set<String> userFiles = userMediaFiles.get(id);
                if (userFiles != null) {
                    for (String fname : userFiles) {
                        mediaBytes += fileSizes.getOrDefault(fname, 0L);
                    }
                }

                return new AdminUserRow(
                    id,
                    rs.getString("username"),
                    rs.getString("display_name"),
                    rs.getString("avatar_url"),
                    createdTs != null ? createdTs.toInstant() : null,
                    Objects.equals(id, firstUserId),
                    rs.getLong("total_items"),
                    rs.getLong("public_items"),
                    rs.getLong("private_items"),
                    rs.getLong("category_count"),
                    rs.getLong("friend_count"),
                    rs.getBoolean("telegram_linked"),
                    rs.getString("telegram_username"),
                    lastItemTs != null ? lastItemTs.toInstant() : null,
                    mediaBytes
                );
            }
        );
    }

    private UploadScanResult scanUploads() {
        Map<String, FileMeta> files = new HashMap<>();
        Map<String, Long> fileSizes = new HashMap<>();

        if (Files.isDirectory(uploadRoot)) {
            try (Stream<Path> stream = Files.list(uploadRoot)) {
                stream.filter(Files::isRegularFile).forEach(p -> {
                    try {
                        String name = p.getFileName().toString();
                        long size = Files.size(p);
                        Instant mtime = Files.getLastModifiedTime(p).toInstant();
                        files.put(name, new FileMeta(size, mtime));
                        fileSizes.put(name, size);
                    } catch (IOException ignored) {}
                });
            } catch (IOException e) {
                log.warn("Failed to scan upload directory {}: {}", uploadRoot, e.getMessage());
            }
        }

        Set<String> referenced = new HashSet<>();
        Map<Long, Set<String>> userMediaFiles = new HashMap<>();

        jdbcTemplate.query(
            "SELECT owner_id, image_url FROM items WHERE image_url LIKE '/uploads/%'",
            rs -> {
                long ownerId = rs.getLong("owner_id");
                String fname = extractUploadFilename(rs.getString("image_url"));
                if (fname != null) {
                    referenced.add(fname);
                    userMediaFiles.computeIfAbsent(ownerId, k -> new HashSet<>()).add(fname);
                }
            }
        );

        jdbcTemplate.query(
            "SELECT id, avatar_url FROM users WHERE avatar_url LIKE '/uploads/%'",
            rs -> {
                long userId = rs.getLong("id");
                String fname = extractUploadFilename(rs.getString("avatar_url"));
                if (fname != null) {
                    referenced.add(fname);
                    userMediaFiles.computeIfAbsent(userId, k -> new HashSet<>()).add(fname);
                }
            }
        );

        return new UploadScanResult(files, fileSizes, referenced, userMediaFiles);
    }

    private StorageStats buildStorageStats(UploadScanResult scan) {
        long fileCount = 0L;
        long totalBytes = 0L;
        long orphanedCount = 0L;
        long orphanedBytes = 0L;
        long cleanableCount = 0L;
        long cleanableBytes = 0L;
        Instant cutoff = Instant.now().minus(ORPHAN_GRACE_PERIOD);

        Map<String, long[]> extAgg = new HashMap<>();

        for (Map.Entry<String, FileMeta> entry : scan.files().entrySet()) {
            String filename = entry.getKey();
            FileMeta meta = entry.getValue();
            fileCount++;
            totalBytes += meta.size();

            String ext = extractExtension(filename);
            long[] bucket = extAgg.computeIfAbsent(ext, k -> new long[2]);
            bucket[0]++;
            bucket[1] += meta.size();

            if (!scan.referencedFilenames().contains(filename)) {
                orphanedCount++;
                orphanedBytes += meta.size();
                if (!meta.lastModified().isAfter(cutoff)) {
                    cleanableCount++;
                    cleanableBytes += meta.size();
                }
            }
        }

        List<ExtensionStat> byExtension = extAgg.entrySet().stream()
            .map(e -> new ExtensionStat(e.getKey(), e.getValue()[0], e.getValue()[1]))
            .sorted(Comparator.comparingLong(ExtensionStat::totalBytes).reversed())
            .toList();

        long diskTotal = 0L;
        long diskUsable = 0L;
        long diskUsed = 0L;
        try {
            Path target = Files.exists(uploadRoot) ? uploadRoot : Path.of("/").toAbsolutePath();
            FileStore store = Files.getFileStore(target);
            diskTotal = store.getTotalSpace();
            diskUsable = store.getUsableSpace();
            diskUsed = Math.max(0L, diskTotal - diskUsable);
        } catch (IOException e) {
            log.debug("Could not read disk FileStore stats: {}", e.getMessage());
        }

        return new StorageStats(
            uploadRoot.toString(),
            fileCount,
            totalBytes,
            orphanedCount,
            orphanedBytes,
            cleanableCount,
            cleanableBytes,
            diskTotal,
            diskUsable,
            diskUsed,
            byExtension,
            properties.getStorage().isOrphanCleanupEnabled(),
            properties.getStorage().getOrphanCleanupCron(),
            properties.getStorage().getOrphanCleanupZone(),
            lastAutoCleanupAt,
            lastAutoCleanupFiles,
            lastAutoCleanupBytes
        );
    }

    private SystemStats buildSystemStats() {
        Runtime rt = Runtime.getRuntime();
        long uptimeSec = ManagementFactory.getRuntimeMXBean().getUptime() / 1000L;
        long heapUsed = rt.totalMemory() - rt.freeMemory();
        long heapMax = rt.maxMemory();
        AppProperties.Ai ai = properties.getAi();

        return new SystemStats(
            uptimeSec,
            heapUsed,
            heapMax,
            System.getProperty("java.version", "unknown"),
            rt.availableProcessors(),
            ai.getModel(),
            ai.isCloudConfigured(),
            ai.getCloudModelList(),
            properties.getProxy().isRuProxyEnabled(),
            properties.getTelegram().isEnabled(),
            mediaTranscriptService.hasYouTubeCookies(),
            Instant.now()
        );
    }

    private static String extractUploadFilename(String url) {
        if (url == null || !url.startsWith(UPLOADS_PREFIX)) return null;
        String rest = url.substring(UPLOADS_PREFIX.length());
        int q = rest.indexOf('?');
        if (q >= 0) rest = rest.substring(0, q);
        if (rest.isBlank() || rest.contains("/") || rest.contains("\\")) return null;
        return rest;
    }

    private static String extractExtension(String filename) {
        int dot = filename.lastIndexOf('.');
        if (dot < 0 || dot == filename.length() - 1) return "(none)";
        return filename.substring(dot).toLowerCase(Locale.ROOT);
    }

    private record FileMeta(long size, Instant lastModified) {}

    private record UploadScanResult(
        Map<String, FileMeta> files,
        Map<String, Long> fileSizes,
        Set<String> referencedFilenames,
        Map<Long, Set<String>> userMediaFiles
    ) {}
}
