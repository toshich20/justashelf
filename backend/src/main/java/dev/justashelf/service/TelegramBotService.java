package dev.justashelf.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.justashelf.config.AppProperties;
import dev.justashelf.dto.AiDtos.AnalyzeDraftResponse;
import dev.justashelf.dto.CategoryDtos.CategoryResponse;
import dev.justashelf.dto.ItemDtos.ItemRequest;
import dev.justashelf.dto.ItemDtos.ItemResponse;
import dev.justashelf.model.ItemStatus;
import dev.justashelf.model.TelegramLink;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.*;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import java.util.regex.Pattern;

@Service
public class TelegramBotService {
    private static final Logger log = LoggerFactory.getLogger(TelegramBotService.class);
    private static final Pattern CODE_PATTERN = Pattern.compile("^[A-Za-z0-9]{6}$");

    private final AppProperties properties;
    private final TelegramLinkService linkService;
    private final AiPipelineService aiPipelineService;
    private final VideoGifService videoGifService;
    private final ItemService itemService;
    private final CategoryService categoryService;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    private final ConcurrentHashMap<String, PendingDraft> pendingDrafts = new ConcurrentHashMap<>();
    private final ExecutorService workers = Executors.newFixedThreadPool(4);
    private volatile boolean running = false;
    private volatile String resolvedBotUsername = "";
    private Thread pollerThread;

    public TelegramBotService(
        AppProperties properties,
        TelegramLinkService linkService,
        AiPipelineService aiPipelineService,
        VideoGifService videoGifService,
        ItemService itemService,
        CategoryService categoryService,
        ObjectMapper objectMapper
    ) {
        this.properties = properties;
        this.linkService = linkService;
        this.aiPipelineService = aiPipelineService;
        this.videoGifService = videoGifService;
        this.itemService = itemService;
        this.categoryService = categoryService;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .build();
    }

    public String getResolvedBotUsername() {
        return resolvedBotUsername;
    }

    @PostConstruct
    void start() {
        if (!properties.getTelegram().isEnabled()) {
            log.info("Telegram bot disabled (TELEGRAM_BOT_TOKEN not configured)");
            return;
        }
        running = true;
        pollerThread = new Thread(this::pollLoop, "justashelf-tg-poller");
        pollerThread.setDaemon(true);
        pollerThread.start();
    }

    @PreDestroy
    void stop() {
        running = false;
        if (pollerThread != null) pollerThread.interrupt();
        workers.shutdownNow();
    }

    private void pollLoop() {
        initBotMeta();
        long offset = 0;
        while (running) {
            try {
                pruneExpiredDrafts();
                JsonNode resp = apiPost("getUpdates", Map.of(
                    "offset", offset,
                    "timeout", 30,
                    "allowed_updates", List.of("message", "callback_query")
                ), 40);
                if (resp != null && resp.path("ok").asBoolean(false)) {
                    JsonNode results = resp.path("result");
                    if (results.isArray()) {
                        for (JsonNode update : results) {
                            long updateId = update.path("update_id").asLong(0);
                            if (updateId >= offset) offset = updateId + 1;
                            workers.submit(() -> handleUpdateSafe(update));
                        }
                    }
                } else {
                    Thread.sleep(3000);
                }
            } catch (InterruptedException ie) {
                Thread.currentThread().interrupt();
                break;
            } catch (Exception e) {
                log.warn("Telegram polling error: {}", e.getMessage());
                try { Thread.sleep(4000); } catch (InterruptedException ie) { break; }
            }
        }
    }

    private void initBotMeta() {
        try {
            JsonNode me = apiPost("getMe", Map.of(), 10);
            if (me != null && me.path("ok").asBoolean(false)) {
                resolvedBotUsername = me.path("result").path("username").asText("");
                log.info("Telegram bot connected: @{}", resolvedBotUsername);
            }
            apiPost("setMyCommands", Map.of("commands", List.of(
                Map.of("command", "start", "description", "Начать / привязать аккаунт"),
                Map.of("command", "status", "description", "Статус привязки и полки"),
                Map.of("command", "unlink", "description", "Отвязать Telegram от полки"),
                Map.of("command", "help", "description", "Справка по использованию")
            )), 10);
        } catch (Exception e) {
            log.warn("Telegram initBotMeta warning: {}", e.getMessage());
        }
    }

    private void handleUpdateSafe(JsonNode update) {
        try {
            if (update.has("callback_query")) {
                handleCallback(update.get("callback_query"));
            } else if (update.has("message")) {
                handleMessage(update.get("message"));
            }
        } catch (Exception e) {
            log.error("Error handling Telegram update: {}", e.getMessage(), e);
        }
    }

    private void handleMessage(JsonNode msg) {
        long chatId = msg.path("chat").path("id").asLong(0);
        long tgUserId = msg.path("from").path("id").asLong(0);
        String tgUsername = msg.path("from").path("username").asText("");
        if (chatId == 0 || tgUserId == 0) return;

        String text = msg.path("text").asText("").trim();
        String caption = msg.path("caption").asText("").trim();
        String contentText = !text.isBlank() ? text : caption;
        String hiddenLinkUrl = extractBestUrlFromEntities(msg);
        String forwardedPostUrl = extractForwardedPostUrl(msg);
        String photoFileId = extractPhotoFileId(msg);
        VideoAttachment videoAttachment = photoFileId == null ? extractVideoAttachment(msg) : null;

        // 1. Commands
        if (text.startsWith("/start")) {
            String[] parts = text.split("\\s+", 2);
            if (parts.length == 2 && !parts[1].isBlank()) {
                attemptLinkWithCode(parts[1].trim(), tgUserId, chatId, tgUsername);
                return;
            }
            Optional<TelegramLink> existing = linkService.findByTelegramUserId(tgUserId);
            if (existing.isPresent()) {
                var u = existing.get().getUser();
                String nameLabel = (u.getDisplayName() != null && !u.getDisplayName().isBlank() && !u.getDisplayName().equals(u.getUsername()))
                    ? "@" + u.getUsername() + " (" + u.getDisplayName() + ")"
                    : "@" + u.getUsername();
                sendMessage(chatId,
                    "👋 <b>С возвращением, " + esc(nameLabel) + "!</b>\n\n"
                    + "Ваш Telegram (ID <code>" + tgUserId + "</code>) уже привязан к <b>JustAShelf</b>.\n"
                    + "Просто отправьте ссылку, текст, фото/скриншот или перешлите пост — я разберу его через AI и покажу карточку для сохранения.\n\n"
                    + "Если нужно отвязать аккаунт — используйте /unlink.",
                    null);
            } else {
                sendUnlinkedInstructions(chatId);
            }
            return;
        }

        if (text.startsWith("/link")) {
            String[] parts = text.split("\\s+", 2);
            if (parts.length == 2 && !parts[1].isBlank()) {
                attemptLinkWithCode(parts[1].trim(), tgUserId, chatId, tgUsername);
            } else {
                sendUnlinkedInstructions(chatId);
            }
            return;
        }

        if (text.equals("/help")) {
            sendMessage(chatId,
                "📚 <b>JustAShelf Bot</b>\n\n"
                + "• Отправьте любую <b>ссылку</b> (YouTube, Яндекс Маркет, статьи, кино, места)\n"
                + "• Отправьте <b>скриншот / фото / видео</b> (видео автоматически обрезается до 15 сек и превращается в GIF-обложку)\n"
                + "• Напишите просто <b>название</b> фильма, книги, места или заметку\n"
                + "• Перешлите пост из любого канала\n\n"
                + "Команды:\n"
                + "/status — статус привязки\n"
                + "/unlink — отвязать аккаунт\n"
                + "/link КОД — перепривязать другой аккаунт",
                null);
            return;
        }

        if (text.equals("/unlink")) {
            boolean removed = linkService.unlinkByTelegramUserId(tgUserId);
            sendMessage(chatId,
                removed
                    ? "🔓 Telegram успешно отвязан от вашего аккаунта JustAShelf."
                    : "ℹ️ Этот Telegram сейчас не привязан ни к одному аккаунту.",
                null);
            return;
        }

        if (text.equals("/status")) {
            Optional<TelegramLink> existing = linkService.findByTelegramUserId(tgUserId);
            if (existing.isEmpty()) {
                sendUnlinkedInstructions(chatId);
            } else {
                var user = existing.get().getUser();
                int count = itemService.listOwnItems(user.getId(), null, null, null, null, null).size();
                sendMessage(chatId,
                    "✅ <b>Telegram привязан</b>\n"
                    + "Аккаунт полки: <code>@" + esc(user.getUsername()) + "</code>\n"
                    + "Объектов на полке: <b>" + count + "</b>\n"
                    + "Веб-версия: " + esc(properties.getTelegram().getPublicUrl()),
                    null);
            }
            return;
        }

        // 2. Check if user is linked
        Optional<TelegramLink> linkOpt = linkService.findByTelegramUserId(tgUserId);
        if (linkOpt.isEmpty()) {
            // Unlinked user -> treat 6-char text as one-time linking code
            if (photoFileId == null && CODE_PATTERN.matcher(contentText).matches()) {
                attemptLinkWithCode(contentText, tgUserId, chatId, tgUsername);
            } else {
                sendUnlinkedInstructions(chatId);
            }
            return;
        }

        // Even if linked, allow pasting a fresh 6-char uppercase code (without spaces) to re-link if it exists
        if (photoFileId == null && CODE_PATTERN.matcher(contentText).matches() && contentText.equals(contentText.toUpperCase())) {
            var res = linkService.consumeCodeAndLink(contentText, tgUserId, chatId, tgUsername);
            if (res.success()) {
                handleSuccessfulLinkNotification(chatId, res);
                return;
            }
        }

        // 3. Process content submission through AI pipeline
        if (contentText.isBlank() && photoFileId == null && videoAttachment == null) {
            sendMessage(chatId, "Отправьте текст, ссылку, фото или видео — я разберу их для вашей полки.", null);
            return;
        }

        Long shelfUserId = linkOpt.get().getUser().getId();
        String initialStatus = videoAttachment != null
            ? "⏳ Скачиваю видео и делаю GIF-обложку (до 15 сек)..."
            : "⏳ Анализирую через AI-пайплайн...";
        Long statusMsgId = sendMessageAndGetId(chatId, initialStatus, null);

        try {
            byte[] imageBytes = null;
            String imageMime = null;
            MultipartFile imagePart = null;
            String gifCoverUrl = null;
            String videoNote = null;

            if (photoFileId != null) {
                DownloadedFile dl = downloadTelegramFile(photoFileId, 25);
                if (dl != null) {
                    imageBytes = dl.bytes();
                    imageMime = dl.mimeType();
                    imagePart = new InMemoryMultipartFile("image", dl.filename(), dl.mimeType(), dl.bytes());
                }
            } else if (videoAttachment != null) {
                boolean needVisionFrame = contentText.length() < 20 && hiddenLinkUrl == null;
                VideoGifService.GifCoverResult gifRes = null;

                // Path A: Telegram Bot API getFile (works up to 20 MB)
                if (videoAttachment.fileSize() <= 20L * 1024 * 1024) {
                    DownloadedFile dl = downloadTelegramFile(videoAttachment.fileId(), 45);
                    if (dl != null && dl.bytes() != null && dl.bytes().length > 0) {
                        gifRes = videoGifService.convertVideoBytesToGif(
                            dl.bytes(),
                            videoAttachment.mimeType() != null && !videoAttachment.mimeType().isBlank()
                                ? videoAttachment.mimeType()
                                : dl.filename(),
                            needVisionFrame
                        );
                    }
                }

                // Path B: Fallback to public t.me embed <video src> (supports channel videos > 20 MB)
                if (gifRes == null && forwardedPostUrl != null) {
                    String embedVideoUrl = videoGifService.extractTelegramEmbedVideoUrl(forwardedPostUrl);
                    if (embedVideoUrl != null) {
                        gifRes = videoGifService.convertRemoteVideoUrlToGif(embedVideoUrl, needVisionFrame);
                    }
                }

                if (gifRes != null) {
                    gifCoverUrl = gifRes.gifUrl();
                    videoNote = "GIF-обложка из видео (до " + VideoGifService.MAX_CLIP_SECONDS + " сек, "
                        + Math.max(1, gifRes.gifSizeBytes() / 1024) + " КБ)";
                    if (needVisionFrame && gifRes.keyframeJpeg() != null) {
                        imageBytes = gifRes.keyframeJpeg();
                        imageMime = "image/jpeg";
                        imagePart = new InMemoryMultipartFile("image", "keyframe.jpg", "image/jpeg", gifRes.keyframeJpeg());
                    }
                } else if (videoAttachment.thumbnailFileId() != null) {
                    // Path C: Fallback to Telegram's static video thumbnail if video conversion failed
                    DownloadedFile thumb = downloadTelegramFile(videoAttachment.thumbnailFileId(), 20);
                    if (thumb != null) {
                        imageBytes = thumb.bytes();
                        imageMime = thumb.mimeType();
                        imagePart = new InMemoryMultipartFile("image", thumb.filename(), thumb.mimeType(), thumb.bytes());
                        videoNote = "Использован кадр-превью из видео";
                    }
                }

                if (statusMsgId != null) {
                    editMessageText(chatId, statusMsgId,
                        gifCoverUrl != null
                            ? "⏳ GIF-обложка готова, запускаю AI-анализ..."
                            : "⏳ Анализирую через AI-пайплайн...",
                        null);
                }
            }

            AnalyzeDraftResponse draft = aiPipelineService.analyze(shelfUserId, contentText, hiddenLinkUrl, imagePart, null);
            String finalSourceUrl = forwardedPostUrl != null ? forwardedPostUrl : draft.sourceUrl();
            String finalImageUrl = gifCoverUrl != null ? gifCoverUrl : draft.imageUrl();
            String finalAiNote = draft.aiNote();
            if (videoNote != null) {
                finalAiNote = (finalAiNote != null && !finalAiNote.isBlank())
                    ? finalAiNote + " · " + videoNote
                    : videoNote;
            }
            String draftId = UUID.randomUUID().toString().substring(0, 8);
            PendingDraft pending = new PendingDraft(
                draftId,
                shelfUserId,
                tgUserId,
                chatId,
                draft.categoryId(),
                draft.title(),
                draft.summary(),
                finalImageUrl,
                finalSourceUrl,
                new LinkedHashMap<>(draft.metadata()),
                new ArrayList<>(draft.tags()),
                draft.rawInput(),
                false,
                finalAiNote,
                contentText,
                hiddenLinkUrl,
                forwardedPostUrl,
                gifCoverUrl,
                imageBytes,
                imageMime,
                Instant.now()
            );
            pendingDrafts.put(draftId, pending);

            if (statusMsgId != null) deleteMessage(chatId, statusMsgId);
            sendDraftPreview(chatId, pending);
        } catch (Exception e) {
            log.error("Telegram AI analysis failed: {}", e.getMessage(), e);
            if (statusMsgId != null) {
                editMessageText(chatId, statusMsgId, "❌ Ошибка при анализе: " + esc(e.getMessage()), null);
            } else {
                sendMessage(chatId, "❌ Ошибка при анализе: " + esc(e.getMessage()), null);
            }
        }
    }

    private void handleCallback(JsonNode cb) {
        String cbId = cb.path("id").asText("");
        long tgUserId = cb.path("from").path("id").asLong(0);
        long chatId = cb.path("message").path("chat").path("id").asLong(0);
        long messageId = cb.path("message").path("message_id").asLong(0);
        String data = cb.path("data").asText("");
        JsonNode cbMsg = cb.path("message");
        boolean isMediaMsg = cbMsg.has("photo") || cbMsg.has("animation") || cbMsg.has("video") || cbMsg.has("document");

        String[] parts = data.split(":");
        if (parts.length < 2) {
            answerCallback(cbId, "");
            return;
        }
        String action = parts[0];
        String draftId = parts[1];
        PendingDraft draft = pendingDrafts.get(draftId);

        if (draft == null) {
            answerCallback(cbId, "Черновик устарел — отправьте сообщение заново");
            return;
        }

        // Verify user's Telegram link is still active & valid
        Optional<TelegramLink> activeLink = linkService.findByTelegramUserId(tgUserId);
        if (activeLink.isEmpty() || !Objects.equals(activeLink.get().getUser().getId(), draft.userId)) {
            answerCallback(cbId, "Привязка недействительна — авторизуйтесь заново");
            return;
        }

        switch (action) {
            case "save" -> {
                ItemRequest req = new ItemRequest(
                    draft.categoryId,
                    draft.title != null && !draft.title.isBlank() ? draft.title : "Новый объект",
                    ItemStatus.SAVED,
                    draft.isPrivate,
                    draft.summary,
                    draft.imageUrl,
                    draft.sourceUrl,
                    draft.metadata,
                    draft.tags,
                    draft.rawInput
                );
                ItemResponse saved = itemService.create(draft.userId, req);
                pendingDrafts.remove(draftId);
                answerCallback(cbId, "Сохранено на полку!");

                String doneText = "✅ <b>Сохранено на полку!</b>\n\n"
                    + esc(saved.categoryIcon() + " " + saved.categoryName()) + " · "
                    + (saved.isPrivate() ? "🔒 Приватный" : "🌐 Публичный") + "\n"
                    + "<b>" + esc(saved.title()) + "</b>\n\n"
                    + "🔗 " + esc(properties.getTelegram().getPublicUrl());
                updatePreviewMessage(chatId, messageId, isMediaMsg, doneText, null);
            }
            case "priv" -> {
                draft.isPrivate = !draft.isPrivate;
                answerCallback(cbId, draft.isPrivate ? "Режим: Приватный (только вы)" : "Режим: Публичный (видно друзьям)");
                updatePreviewMessage(chatId, messageId, isMediaMsg, formatDraftHtml(draft, isMediaMsg), buildDraftKeyboard(draft));
            }
            case "catmenu" -> {
                answerCallback(cbId, "Выберите полку");
                updatePreviewMessage(chatId, messageId, isMediaMsg, formatDraftHtml(draft, isMediaMsg), buildCategoryKeyboard(draft));
            }
            case "back" -> {
                answerCallback(cbId, "");
                updatePreviewMessage(chatId, messageId, isMediaMsg, formatDraftHtml(draft, isMediaMsg), buildDraftKeyboard(draft));
            }
            case "setcat" -> {
                Long newCatId = null;
                if (parts.length >= 3) {
                    try {
                        newCatId = Long.parseLong(parts[2]);
                    } catch (NumberFormatException ignored) {}
                }
                if (newCatId == null || Objects.equals(newCatId, draft.categoryId)) {
                    answerCallback(cbId, "Эта полка уже выбрана");
                    updatePreviewMessage(chatId, messageId, isMediaMsg, formatDraftHtml(draft, isMediaMsg), buildDraftKeyboard(draft));
                    break;
                }
                draft.categoryId = newCatId;
                final Long targetCatId = newCatId;
                String catLabel = categoryService.listForUser(draft.userId).stream()
                    .filter(c -> Objects.equals(c.id(), targetCatId))
                    .map(c -> c.icon() + " " + c.name())
                    .findFirst()
                    .orElse("выбранной полки");
                answerCallback(cbId, "Перезапускаю AI для «" + catLabel + "»...");
                updatePreviewMessage(chatId, messageId, isMediaMsg,
                    "⏳ Полка изменена на <b>" + esc(catLabel) + "</b>. Перезапускаю AI для заполнения полей...", null);
                reanalyzeDraft(draft, chatId, messageId, isMediaMsg);
            }
            case "reai" -> {
                answerCallback(cbId, "Перезапускаю AI-анализ...");
                updatePreviewMessage(chatId, messageId, isMediaMsg, "⏳ Перезапускаю AI-пайплайн...", null);
                reanalyzeDraft(draft, chatId, messageId, isMediaMsg);
            }
            case "cancel" -> {
                pendingDrafts.remove(draftId);
                answerCallback(cbId, "Отменено");
                updatePreviewMessage(chatId, messageId, isMediaMsg, "❌ Добавление отменено.", null);
            }
            default -> answerCallback(cbId, "");
        }
    }

    private void reanalyzeDraft(PendingDraft draft, long chatId, long messageId, boolean isMediaMsg) {
        try {
            MultipartFile imgPart = draft.rawImageBytes != null
                ? new InMemoryMultipartFile("image", "photo.jpg", draft.imageMime != null ? draft.imageMime : "image/jpeg", draft.rawImageBytes)
                : null;
            AnalyzeDraftResponse refreshed = aiPipelineService.analyze(draft.userId, draft.rawTextInput, draft.explicitUrl, imgPart, draft.categoryId);
            draft.categoryId = refreshed.categoryId();
            draft.title = refreshed.title();
            draft.summary = refreshed.summary();
            if (draft.gifCoverUrl != null) {
                draft.imageUrl = draft.gifCoverUrl;
            } else if (refreshed.imageUrl() != null) {
                draft.imageUrl = refreshed.imageUrl();
            }
            draft.sourceUrl = draft.forwardedPostUrl != null ? draft.forwardedPostUrl : refreshed.sourceUrl();
            draft.metadata = new LinkedHashMap<>(refreshed.metadata());
            draft.tags = new ArrayList<>(refreshed.tags());
            draft.aiNote = refreshed.aiNote();
            updatePreviewMessage(chatId, messageId, isMediaMsg, formatDraftHtml(draft, isMediaMsg), buildDraftKeyboard(draft));
        } catch (Exception e) {
            updatePreviewMessage(chatId, messageId, isMediaMsg,
                "❌ Ошибка повторного анализа: " + esc(e.getMessage()), buildDraftKeyboard(draft));
        }
    }

    private void attemptLinkWithCode(String code, long tgUserId, long chatId, String tgUsername) {
        var res = linkService.consumeCodeAndLink(code, tgUserId, chatId, tgUsername);
        if (!res.success()) {
            sendMessage(chatId, "❌ " + esc(res.message()), null);
            return;
        }
        handleSuccessfulLinkNotification(chatId, res);
    }

    private void handleSuccessfulLinkNotification(long chatId, TelegramLinkService.LinkConsumptionResult res) {
        String nameLabel = (res.shelfDisplayName() != null && !res.shelfDisplayName().isBlank()
            && !res.shelfDisplayName().equals(res.shelfUsername()))
            ? "@" + res.shelfUsername() + " (" + res.shelfDisplayName() + ")"
            : "@" + res.shelfUsername();
        sendMessage(chatId,
            "✅ <b>Код <code>" + esc(res.codeUsed()) + "</code> подтверждён!</b>\n"
            + "Аккаунт полки: <b>" + esc(nameLabel) + "</b>\n"
            + "Привязан к вашему Telegram ID: <code>" + chatId + "</code>\n\n"
            + "Теперь просто скидывайте сюда ссылки, скриншоты, фото или текст — я разберу их через AI и пришлю готовую карточку с кнопкой сохранения.",
            null);

        if (res.replacedChatId() != null && res.replacedChatId() != chatId) {
            sendMessage(res.replacedChatId(),
                "⚠️ Ваш аккаунт JustAShelf (<b>@" + esc(res.shelfUsername()) + "</b>) был привязан к другому Telegram ID. Предыдущая привязка больше недействительна.",
                null);
        }
    }

    private void sendUnlinkedInstructions(long chatId) {
        sendMessage(chatId,
            "🔐 <b>Привязка к JustAShelf</b>\n\n"
            + "Чтобы пользоваться ботом, свяжите его с вашим аккаунтом на полке:\n"
            + "1. Откройте " + esc(properties.getTelegram().getPublicUrl()) + "\n"
            + "2. В верхней панели нажмите <b>«Получить код для Telegram»</b>\n"
            + "3. Отправьте полученный одноразовый 6-значный код сюда (действует 15 минут).",
            null);
    }

    private void sendDraftPreview(long chatId, PendingDraft draft) {
        Map<String, Object> kb = buildDraftKeyboard(draft);

        // Always send with cover photo/GIF when available, formatting caption safely under Telegram's 1024-char limit
        if (draft.imageUrl != null && draft.imageUrl.startsWith("/uploads/")) {
            Path localFile = Path.of(properties.getStorage().getUploadDir())
                .toAbsolutePath().normalize()
                .resolve(draft.imageUrl.substring("/uploads/".length()))
                .normalize();
            if (Files.isRegularFile(localFile)) {
                String captionHtml = formatDraftHtml(draft, true);
                boolean isGif = draft.imageUrl.toLowerCase().endsWith(".gif");
                boolean sent = isGif
                    ? sendLocalMedia(chatId, localFile, "sendAnimation", "animation", captionHtml, kb)
                    : sendLocalMedia(chatId, localFile, "sendPhoto", "photo", captionHtml, kb);
                if (sent) return;
            }
        }
        sendMessage(chatId, formatDraftHtml(draft, false), kb);
    }

    private String formatDraftHtml(PendingDraft d, boolean forCaption) {
        CategoryResponse cat = categoryService.listForUser(d.userId).stream()
            .filter(c -> Objects.equals(c.id(), d.categoryId))
            .findFirst().orElse(null);

        int maxVisible = forCaption ? 960 : 3700;
        int reserveForFooter = 110;
        StringBuilder sb = new StringBuilder();
        int[] visibleLen = {0};

        String headerText = (cat != null ? cat.icon() + " " + cat.name() : "Объект")
            + " · " + (d.isPrivate ? "🔒 Приватный" : "🌐 Публичный");
        appendHtml(sb, visibleLen, "<b>" + esc(cat != null ? cat.icon() + " " + cat.name() : "Объект") + "</b>"
            + " · " + (d.isPrivate ? "🔒 Приватный" : "🌐 Публичный") + "\n\n", headerText.length() + 2);

        String titleText = truncate(d.title != null ? d.title : "Без названия", 140);
        appendHtml(sb, visibleLen, "📌 <b>" + esc(titleText) + "</b>\n", titleText.length() + 4);

        if (d.summary != null && !d.summary.isBlank()) {
            String sum = truncate(d.summary, forCaption ? 180 : 320);
            if (visibleLen[0] + sum.length() + 2 <= maxVisible - reserveForFooter) {
                appendHtml(sb, visibleLen, esc(sum) + "\n", sum.length() + 1);
            }
        }

        boolean trimmed = false;
        if (d.metadata != null && !d.metadata.isEmpty()) {
            appendHtml(sb, visibleLen, "\n", 1);
            int shown = 0;
            for (var entry : d.metadata.entrySet()) {
                Object val = entry.getValue();
                if (val == null || val.toString().isBlank()) continue;
                if (shown >= 5) {
                    trimmed = true;
                    break;
                }
                if (val instanceof List<?> list) {
                    if (list.isEmpty()) continue;
                    int listLimit = forCaption ? 3 : 6;
                    int itemMaxLen = forCaption ? 70 : 140;
                    List<String> lines = new ArrayList<>();
                    for (int i = 0; i < Math.min(listLimit, list.size()); i++) {
                        lines.add("  " + truncate(String.valueOf(list.get(i)), itemMaxLen));
                    }
                    if (list.size() > listLimit) {
                        lines.add("  … (ещё " + (list.size() - listLimit) + ")");
                        trimmed = true;
                    }
                    String blockText = entry.getKey() + ":\n" + String.join("\n", lines) + "\n";
                    if (visibleLen[0] + blockText.length() > maxVisible - reserveForFooter) {
                        trimmed = true;
                        continue;
                    }
                    String blockHtml = "<b>" + esc(entry.getKey()) + ":</b>\n" + esc(String.join("\n", lines)) + "\n";
                    appendHtml(sb, visibleLen, blockHtml, blockText.length());
                } else {
                    String valStr = truncate(val.toString(), forCaption ? 85 : 140);
                    String lineText = entry.getKey() + ": " + valStr + "\n";
                    if (visibleLen[0] + lineText.length() > maxVisible - reserveForFooter) {
                        trimmed = true;
                        continue;
                    }
                    String lineHtml = "<b>" + esc(entry.getKey()) + ":</b> " + esc(valStr) + "\n";
                    appendHtml(sb, visibleLen, lineHtml, lineText.length());
                }
                shown++;
            }
        }

        if (d.tags != null && !d.tags.isEmpty()) {
            StringBuilder tagLine = new StringBuilder();
            for (String tag : d.tags.stream().limit(forCaption ? 4 : 6).toList()) {
                tagLine.append("#").append(tag.replaceAll("\\s+", "_")).append(" ");
            }
            String tagStr = tagLine.toString().trim();
            if (!tagStr.isBlank() && visibleLen[0] + tagStr.length() + 2 <= maxVisible - 65) {
                appendHtml(sb, visibleLen, "\n" + esc(tagStr) + "\n", tagStr.length() + 2);
            }
        }

        if (trimmed && forCaption) {
            String hint = "… полный текст сохранится на полку";
            if (visibleLen[0] + hint.length() + 2 <= maxVisible - 45) {
                appendHtml(sb, visibleLen, "\n<i>" + esc(hint) + "</i>", hint.length() + 1);
            }
        }

        if (d.aiNote != null && !d.aiNote.isBlank()) {
            String note = truncate(d.aiNote, forCaption ? 70 : 140);
            if (visibleLen[0] + note.length() + 2 <= maxVisible) {
                appendHtml(sb, visibleLen, "\n<i>" + esc(note) + "</i>", note.length() + 1);
            }
        }
        return sb.toString().trim();
    }

    private static void appendHtml(StringBuilder sb, int[] visibleLen, String html, int visibleChars) {
        sb.append(html);
        visibleLen[0] += visibleChars;
    }

    private Map<String, Object> buildDraftKeyboard(PendingDraft d) {
        return Map.of("inline_keyboard", List.of(
            List.of(
                Map.of("text", "✅ Сохранить", "callback_data", "save:" + d.id),
                Map.of("text", d.isPrivate ? "🔒 Приватный" : "🌐 Публичный", "callback_data", "priv:" + d.id)
            ),
            List.of(
                Map.of("text", "📂 Полка", "callback_data", "catmenu:" + d.id),
                Map.of("text", "↻ Заново AI", "callback_data", "reai:" + d.id),
                Map.of("text", "❌ Отмена", "callback_data", "cancel:" + d.id)
            )
        ));
    }

    private Map<String, Object> buildCategoryKeyboard(PendingDraft d) {
        List<List<Map<String, String>>> rows = new ArrayList<>();
        List<Map<String, String>> row = new ArrayList<>();
        for (CategoryResponse cat : categoryService.listForUser(d.userId)) {
            String prefix = Objects.equals(cat.id(), d.categoryId) ? "✓ " : "";
            row.add(Map.of("text", prefix + cat.icon() + " " + cat.name(), "callback_data", "setcat:" + d.id + ":" + cat.id()));
            if (row.size() == 2) {
                rows.add(row);
                row = new ArrayList<>();
            }
        }
        if (!row.isEmpty()) rows.add(row);
        rows.add(List.of(Map.of("text", "← Назад", "callback_data", "back:" + d.id)));
        return Map.of("inline_keyboard", rows);
    }

    private void updatePreviewMessage(long chatId, long messageId, boolean isPhoto, String html, Map<String, Object> kb) {
        if (isPhoto) {
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("chat_id", chatId);
            payload.put("message_id", messageId);
            payload.put("caption", html);
            payload.put("parse_mode", "HTML");
            if (kb != null) payload.put("reply_markup", kb);
            apiPost("editMessageCaption", payload, 15);
        } else {
            editMessageText(chatId, messageId, html, kb);
        }
    }

    private String extractForwardedPostUrl(JsonNode msg) {
        // Bot API 7.0+: forward_origin { type: "channel", chat: { username }, message_id }
        JsonNode origin = msg.path("forward_origin");
        if (origin.isObject() && "channel".equals(origin.path("type").asText(""))) {
            String username = origin.path("chat").path("username").asText("");
            long msgId = origin.path("message_id").asLong(0);
            if (!username.isBlank() && msgId > 0) {
                return "https://t.me/" + username + "/" + msgId;
            }
        }
        // Fallback: legacy forward_from_chat + forward_from_message_id
        String legacyUsername = msg.path("forward_from_chat").path("username").asText("");
        long legacyMsgId = msg.path("forward_from_message_id").asLong(0);
        if (!legacyUsername.isBlank() && legacyMsgId > 0) {
            return "https://t.me/" + legacyUsername + "/" + legacyMsgId;
        }
        return null;
    }

    private String extractBestUrlFromEntities(JsonNode msg) {
        List<String> externalUrls = new ArrayList<>();
        List<String> telegramUrls = new ArrayList<>();
        for (String field : List.of("entities", "caption_entities")) {
            JsonNode entities = msg.path(field);
            if (!entities.isArray()) continue;
            String baseText = "entities".equals(field) ? msg.path("text").asText("") : msg.path("caption").asText("");
            for (JsonNode ent : entities) {
                String type = ent.path("type").asText("");
                String url = null;
                if ("text_link".equals(type)) {
                    url = ent.path("url").asText("");
                } else if ("url".equals(type)) {
                    int off = ent.path("offset").asInt(-1);
                    int len = ent.path("length").asInt(0);
                    if (off >= 0 && len > 0 && off + len <= baseText.length()) {
                        url = baseText.substring(off, off + len);
                        if (!url.startsWith("http")) url = "https://" + url;
                    }
                }
                if (url != null && !url.isBlank()) {
                    String lower = url.toLowerCase();
                    if (lower.contains("t.me/") || lower.contains("telegram.me/")) {
                        telegramUrls.add(url);
                    } else {
                        externalUrls.add(url);
                    }
                }
            }
        }
        if (!externalUrls.isEmpty()) return externalUrls.getFirst();
        if (!telegramUrls.isEmpty()) return telegramUrls.getFirst();
        return null;
    }

    private String extractPhotoFileId(JsonNode msg) {
        JsonNode photos = msg.path("photo");
        if (photos.isArray() && !photos.isEmpty()) {
            return photos.get(photos.size() - 1).path("file_id").asText(null);
        }
        JsonNode doc = msg.path("document");
        if (doc.isObject() && doc.path("mime_type").asText("").startsWith("image/")) {
            return doc.path("file_id").asText(null);
        }
        return null;
    }

    private record VideoAttachment(String fileId, long fileSize, int duration, String mimeType, String thumbnailFileId) {}

    private VideoAttachment extractVideoAttachment(JsonNode msg) {
        for (String field : List.of("video", "animation", "video_note")) {
            JsonNode node = msg.path(field);
            if (node.isObject() && !node.path("file_id").asText("").isBlank()) {
                String thumbId = node.path("thumbnail").path("file_id").asText(null);
                if (thumbId == null || thumbId.isBlank()) {
                    thumbId = node.path("thumb").path("file_id").asText(null);
                }
                return new VideoAttachment(
                    node.path("file_id").asText(),
                    node.path("file_size").asLong(0),
                    node.path("duration").asInt(0),
                    node.path("mime_type").asText("video/mp4"),
                    thumbId
                );
            }
        }
        JsonNode doc = msg.path("document");
        if (doc.isObject() && doc.path("mime_type").asText("").startsWith("video/")) {
            String fileId = doc.path("file_id").asText("");
            if (!fileId.isBlank()) {
                String thumbId = doc.path("thumbnail").path("file_id").asText(null);
                if (thumbId == null || thumbId.isBlank()) {
                    thumbId = doc.path("thumb").path("file_id").asText(null);
                }
                return new VideoAttachment(
                    fileId,
                    doc.path("file_size").asLong(0),
                    0,
                    doc.path("mime_type").asText("video/mp4"),
                    thumbId
                );
            }
        }
        return null;
    }

    private record DownloadedFile(byte[] bytes, String filename, String mimeType) {}

    private DownloadedFile downloadTelegramFile(String fileId, int timeoutSec) {
        try {
            JsonNode res = apiPost("getFile", Map.of("file_id", fileId), 15);
            if (res == null || !res.path("ok").asBoolean(false)) return null;
            String filePath = res.path("result").path("file_path").asText("");
            if (filePath.isBlank()) return null;

            String fileUrl = "https://api.telegram.org/file/bot" + properties.getTelegram().getBotToken().trim() + "/" + filePath;
            HttpRequest req = HttpRequest.newBuilder(URI.create(fileUrl))
                .timeout(Duration.ofSeconds(timeoutSec))
                .GET()
                .build();
            HttpResponse<byte[]> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofByteArray());
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) return null;

            String lower = filePath.toLowerCase();
            String mime = lower.endsWith(".png") ? "image/png"
                : lower.endsWith(".webp") ? "image/webp"
                : lower.endsWith(".gif") ? "image/gif"
                : lower.endsWith(".mp4") ? "video/mp4"
                : lower.endsWith(".webm") ? "video/webm"
                : lower.endsWith(".mov") ? "video/quicktime"
                : "image/jpeg";
            String name = filePath.contains("/") ? filePath.substring(filePath.lastIndexOf('/') + 1) : filePath;
            return new DownloadedFile(resp.body(), name, mime);
        } catch (Exception e) {
            log.warn("Failed to download Telegram file {}: {}", fileId, e.getMessage());
            return null;
        }
    }

    private boolean sendLocalMedia(long chatId, Path file, String method, String fieldName, String caption, Map<String, Object> kb) {
        try {
            String boundary = "----JustAShelfTg" + UUID.randomUUID().toString().replace("-", "");
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            writeField(out, boundary, "chat_id", String.valueOf(chatId));
            writeField(out, boundary, "caption", caption);
            writeField(out, boundary, "parse_mode", "HTML");
            if (kb != null) {
                writeField(out, boundary, "reply_markup", objectMapper.writeValueAsString(kb));
            }
            out.write(("--" + boundary + "\r\n").getBytes(StandardCharsets.UTF_8));
            out.write(("Content-Disposition: form-data; name=\"" + fieldName + "\"; filename=\"" + file.getFileName() + "\"\r\n").getBytes(StandardCharsets.UTF_8));
            out.write("Content-Type: application/octet-stream\r\n\r\n".getBytes(StandardCharsets.UTF_8));
            out.write(Files.readAllBytes(file));
            out.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));

            String url = "https://api.telegram.org/bot" + properties.getTelegram().getBotToken().trim() + "/" + method;
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(30))
                .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                .POST(HttpRequest.BodyPublishers.ofByteArray(out.toByteArray()))
                .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            return resp.statusCode() >= 200 && resp.statusCode() < 300;
        } catch (Exception e) {
            log.debug("{} failed, falling back to text message: {}", method, e.getMessage());
            return false;
        }
    }

    private void writeField(ByteArrayOutputStream out, String boundary, String name, String value) throws IOException {
        out.write(("--" + boundary + "\r\n").getBytes(StandardCharsets.UTF_8));
        out.write(("Content-Disposition: form-data; name=\"" + name + "\"\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        out.write((value + "\r\n").getBytes(StandardCharsets.UTF_8));
    }

    private void sendMessage(long chatId, String html, Map<String, Object> kb) {
        sendMessageAndGetId(chatId, html, kb);
    }

    private Long sendMessageAndGetId(long chatId, String html, Map<String, Object> kb) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("chat_id", chatId);
        payload.put("text", html);
        payload.put("parse_mode", "HTML");
        payload.put("disable_web_page_preview", true);
        if (kb != null) payload.put("reply_markup", kb);
        JsonNode res = apiPost("sendMessage", payload, 15);
        if (res != null && res.path("ok").asBoolean(false)) {
            return res.path("result").path("message_id").asLong();
        }
        return null;
    }

    private void editMessageText(long chatId, long messageId, String html, Map<String, Object> kb) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("chat_id", chatId);
        payload.put("message_id", messageId);
        payload.put("text", html);
        payload.put("parse_mode", "HTML");
        payload.put("disable_web_page_preview", true);
        if (kb != null) payload.put("reply_markup", kb);
        apiPost("editMessageText", payload, 15);
    }

    private void deleteMessage(long chatId, long messageId) {
        apiPost("deleteMessage", Map.of("chat_id", chatId, "message_id", messageId), 10);
    }

    private void answerCallback(String cbId, String text) {
        if (cbId == null || cbId.isBlank()) return;
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("callback_query_id", cbId);
        if (text != null && !text.isBlank()) payload.put("text", text);
        apiPost("answerCallbackQuery", payload, 10);
    }

    private JsonNode apiPost(String method, Map<String, Object> payload, int timeoutSec) {
        try {
            String url = "https://api.telegram.org/bot" + properties.getTelegram().getBotToken().trim() + "/" + method;
            String json = objectMapper.writeValueAsString(payload);
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(timeoutSec))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json))
                .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                return objectMapper.readTree(resp.body());
            }
            log.debug("Telegram {} HTTP {}: {}", method, resp.statusCode(), truncate(resp.body(), 200));
            return null;
        } catch (Exception e) {
            log.debug("Telegram {} error: {}", method, e.getMessage());
            return null;
        }
    }

    private void pruneExpiredDrafts() {
        Instant cutoff = Instant.now().minus(Duration.ofMinutes(30));
        pendingDrafts.entrySet().removeIf(e -> e.getValue().createdAt.isBefore(cutoff));
    }

    private static String esc(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }

    private static String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max - 1) + "…";
    }

    private static final class PendingDraft {
        final String id;
        final Long userId;
        final Long tgUserId;
        final Long chatId;
        Long categoryId;
        String title;
        String summary;
        String imageUrl;
        String sourceUrl;
        Map<String, Object> metadata;
        List<String> tags;
        String rawInput;
        boolean isPrivate;
        String aiNote;
        final String rawTextInput;
        final String explicitUrl;
        final String forwardedPostUrl;
        final String gifCoverUrl;
        final byte[] rawImageBytes;
        final String imageMime;
        final Instant createdAt;

        PendingDraft(
            String id, Long userId, Long tgUserId, Long chatId, Long categoryId,
            String title, String summary, String imageUrl, String sourceUrl,
            Map<String, Object> metadata, List<String> tags, String rawInput,
            boolean isPrivate, String aiNote, String rawTextInput, String explicitUrl,
            String forwardedPostUrl, String gifCoverUrl, byte[] rawImageBytes, String imageMime, Instant createdAt
        ) {
            this.id = id;
            this.userId = userId;
            this.tgUserId = tgUserId;
            this.chatId = chatId;
            this.categoryId = categoryId;
            this.title = title;
            this.summary = summary;
            this.imageUrl = imageUrl;
            this.sourceUrl = sourceUrl;
            this.metadata = metadata;
            this.tags = tags;
            this.rawInput = rawInput;
            this.isPrivate = isPrivate;
            this.aiNote = aiNote;
            this.rawTextInput = rawTextInput;
            this.explicitUrl = explicitUrl;
            this.forwardedPostUrl = forwardedPostUrl;
            this.gifCoverUrl = gifCoverUrl;
            this.rawImageBytes = rawImageBytes;
            this.imageMime = imageMime;
            this.createdAt = createdAt;
        }
    }

    private static final class InMemoryMultipartFile implements MultipartFile {
        private final String name;
        private final String originalFilename;
        private final String contentType;
        private final byte[] content;

        InMemoryMultipartFile(String name, String originalFilename, String contentType, byte[] content) {
            this.name = name;
            this.originalFilename = originalFilename;
            this.contentType = contentType;
            this.content = content;
        }

        @Override public String getName() { return name; }
        @Override public String getOriginalFilename() { return originalFilename; }
        @Override public String getContentType() { return contentType; }
        @Override public boolean isEmpty() { return content == null || content.length == 0; }
        @Override public long getSize() { return content.length; }
        @Override public byte[] getBytes() { return content; }
        @Override public InputStream getInputStream() { return new ByteArrayInputStream(content); }
        @Override public void transferTo(File dest) throws IOException { Files.write(dest.toPath(), content); }
    }
}
