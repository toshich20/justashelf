package dev.justashelf.service;

import com.fasterxml.jackson.core.json.JsonReadFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.justashelf.config.AppProperties;
import dev.justashelf.dto.AiDtos.*;
import dev.justashelf.model.Category;
import dev.justashelf.model.FieldDefinition;
import dev.justashelf.repository.CategoryRepository;
import dev.justashelf.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class AiPipelineService {
    private static final Logger log = LoggerFactory.getLogger(AiPipelineService.class);

    private final AppProperties properties;
    private final CategoryRepository categoryRepository;
    private final UserRepository userRepository;
    private final WebScraperService webScraperService;
    private final StorageService storageService;
    private final MediaTranscriptService mediaTranscriptService;
    private final VideoGifService videoGifService;
    private final ObjectMapper objectMapper;
    private final ObjectMapper lenientMapper;
    private final HttpClient httpClient;
    private final ConcurrentHashMap<String, Instant> targetCooldownUntil = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, String> targetCooldownReason = new ConcurrentHashMap<>();

    private record AiTarget(
        String baseUrl,
        String apiKey,
        String model,
        int timeoutSeconds,
        boolean cloud
    ) {
        String key() {
            return baseUrl + "::" + model;
        }
    }

    private static final class LlmHttpException extends RuntimeException {
        final int statusCode;

        LlmHttpException(int statusCode, String message) {
            super(message);
            this.statusCode = statusCode;
        }
    }

    public AiPipelineService(
        AppProperties properties,
        CategoryRepository categoryRepository,
        UserRepository userRepository,
        WebScraperService webScraperService,
        StorageService storageService,
        MediaTranscriptService mediaTranscriptService,
        VideoGifService videoGifService,
        ObjectMapper objectMapper
    ) {
        this.properties = properties;
        this.categoryRepository = categoryRepository;
        this.userRepository = userRepository;
        this.webScraperService = webScraperService;
        this.storageService = storageService;
        this.mediaTranscriptService = mediaTranscriptService;
        this.videoGifService = videoGifService;
        this.objectMapper = objectMapper;
        this.lenientMapper = objectMapper.copy()
            .configure(JsonReadFeature.ALLOW_TRAILING_COMMA.mappedFeature(), true)
            .configure(JsonReadFeature.ALLOW_UNESCAPED_CONTROL_CHARS.mappedFeature(), true)
            .configure(JsonReadFeature.ALLOW_SINGLE_QUOTES.mappedFeature(), true);
        this.httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .build();
    }

    public boolean isServerOwner(Long userId) {
        if (userId == null) return false;
        return userRepository.findFirstByOrderByIdAsc()
            .map(u -> Objects.equals(u.getId(), userId))
            .orElse(false);
    }

    public AiStatusResponse getStatus(Long currentUserId) {
        AppProperties.Ai ai = properties.getAi();
        String localBaseUrl = trimTrailingSlash(ai.getBaseUrl());
        boolean ytCookies = mediaTranscriptService.hasYouTubeCookies();
        boolean whisperOk = mediaTranscriptService.isWhisperAvailable();
        boolean canManage = isServerOwner(currentUserId);

        boolean localOnline = false;
        String localMsg = "offline";
        try {
            HttpRequest.Builder reqBuilder = HttpRequest.newBuilder(URI.create(localBaseUrl + "/models"))
                .timeout(Duration.ofSeconds(4))
                .GET();
            if (ai.getApiKey() != null && !ai.getApiKey().isBlank()) {
                reqBuilder.header("Authorization", "Bearer " + ai.getApiKey());
            }
            HttpResponse<String> resp = httpClient.send(reqBuilder.build(), HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                localOnline = true;
                boolean hasModel = resp.body().contains(ai.getModel());
                localMsg = hasModel ? "online" : "online (model '" + ai.getModel() + "' may still be loading)";
            } else {
                localMsg = "HTTP " + resp.statusCode();
            }
        } catch (Exception e) {
            localMsg = "offline (" + e.getClass().getSimpleName() + ")";
        }

        if (ai.isCloudConfigured()) {
            List<AiTarget> targets = buildTargets(false);
            Optional<AiTarget> activeCloud = targets.stream()
                .filter(AiTarget::cloud)
                .filter(t -> !isOnCooldown(t))
                .findFirst();
            String chain = String.join(" → ", ai.getCloudModelList()) + " → " + ai.getModel();
            if (activeCloud.isPresent()) {
                AiTarget t = activeCloud.get();
                return new AiStatusResponse(
                    true,
                    trimTrailingSlash(ai.getCloudBaseUrl()),
                    t.model(),
                    t.model(),
                    ai.isWebSearchEnabled(),
                    "cloud (" + chain + ") · fallback " + ai.getModel() + ": " + localMsg,
                    ytCookies,
                    whisperOk,
                    canManage
                );
            }
            return new AiStatusResponse(
                localOnline,
                localBaseUrl,
                ai.getModel() + " (fallback)",
                ai.getVisionModel(),
                ai.isWebSearchEnabled(),
                "cloud cooldown (" + chain + ") · fallback " + ai.getModel() + ": " + localMsg,
                ytCookies,
                whisperOk,
                canManage
            );
        }

        return new AiStatusResponse(localOnline, localBaseUrl, ai.getModel(), ai.getVisionModel(),
            ai.isWebSearchEnabled(), localMsg, ytCookies, whisperOk, canManage);
    }

    public AnalyzeDraftResponse analyze(Long userId, String rawText, String explicitUrl, MultipartFile imageFile, Long preferredCategoryId) {
        List<String> steps = new ArrayList<>();
        List<Category> categories = categoryRepository.findByOwnerIdOrderByIdAsc(userId);
        if (categories.isEmpty()) {
            throw new IllegalStateException("У пользователя не настроено ни одной категории");
        }

        String text = rawText != null ? rawText.trim() : "";
        String detectedUrl = (explicitUrl != null && !explicitUrl.isBlank())
            ? explicitUrl.trim()
            : webScraperService.extractFirstUrl(text);

        String localImageUrl = null;
        String base64Image = null;
        String imageMime = null;

        // 1. Normalize input: uploaded image
        if (imageFile != null && !imageFile.isEmpty()) {
            StorageService.StoredImage stored = storageService.saveUploadedImage(imageFile);
            localImageUrl = stored.url();
            byte[] resized = resizeImageForVision(stored.bytes());
            base64Image = Base64.getEncoder().encodeToString(resized);
            imageMime = "image/jpeg";
            steps.add("Изображение сохранено (" + stored.url() + ") и подготовлено для Vision");
        }

        // 2. Normalize input: URL scrape
        WebScraperService.ScrapedPage scraped = null;
        if (detectedUrl != null) {
            boolean viaRu = properties.getProxy().shouldUseRuProxy(detectedUrl);
            steps.add((viaRu ? "Парсинг страницы (RU-прокси): " : "Парсинг страницы: ") + detectedUrl);
            scraped = webScraperService.scrape(detectedUrl);
            if (localImageUrl == null && scraped != null && scraped.imageUrl() != null) {
                if (videoGifService.looksLikeVideoUrl(scraped.imageUrl())) {
                    VideoGifService.GifCoverResult gifRes = videoGifService.convertRemoteVideoUrlToGif(scraped.imageUrl(), false);
                    if (gifRes != null) {
                        localImageUrl = gifRes.gifUrl();
                        steps.add("Видео обрезано до " + VideoGifService.MAX_CLIP_SECONDS + " сек и сохранено как GIF-обложка ("
                            + gifRes.gifUrl() + ", " + Math.max(1, gifRes.gifSizeBytes() / 1024) + " КБ)");
                    }
                } else {
                    String downloaded = storageService.downloadRemoteImage(scraped.imageUrl());
                    if (downloaded != null) {
                        localImageUrl = downloaded;
                        steps.add("Обложка загружена локально (" + downloaded + ")");
                    }
                }
            }
        }

        // 2b. Video transcript extraction (YouTube / Shorts / TikTok / Reels: subtitles -> local Whisper fallback)
        String videoTranscript = "";
        if (detectedUrl != null && mediaTranscriptService.isSupportedVideoUrl(detectedUrl)) {
            MediaTranscriptService.TranscriptResult tr = mediaTranscriptService.extractVideoTranscript(detectedUrl);
            if (!tr.text().isBlank()) {
                videoTranscript = tr.text();
                steps.add(tr.note() + " (" + tr.text().length() + " симв.)");
            } else if (!tr.note().isBlank()) {
                steps.add(tr.note());
            }
        }

        // 3. Web enrichment (Wikipedia + OpenStreetMap + fallback search) for text queries without URL OR thin pages
        String webContext = "";
        String preferredCategorySlug = null;
        if (preferredCategoryId != null) {
            preferredCategorySlug = categories.stream()
                .filter(c -> Objects.equals(c.getId(), preferredCategoryId))
                .map(Category::getSlug)
                .findFirst()
                .orElse(null);
        }
        if (properties.getAi().isWebSearchEnabled() && base64Image == null && videoTranscript.isBlank()) {
            String enrichQuery = null;
            if (detectedUrl == null && !text.isBlank() && text.length() <= 160) {
                enrichQuery = text;
            } else if (scraped != null && !scraped.title().isBlank()
                && (scraped.description() == null || scraped.description().length() < 60)) {
                enrichQuery = scraped.title();
            }
            if (enrichQuery != null) {
                WebScraperService.WebEnrichment enrichment = webScraperService.enrichFromWeb(enrichQuery, preferredCategorySlug);
                if (enrichment != null) {
                    webContext = enrichment.contextText();
                    if (!enrichment.sourceLabel().isBlank()) {
                        steps.add("Обогащение фактами: " + enrichment.sourceLabel());
                    }
                    if (localImageUrl == null && enrichment.imageUrl() != null) {
                        String downloaded = storageService.downloadRemoteImage(enrichment.imageUrl());
                        if (downloaded != null) {
                            localImageUrl = downloaded;
                            steps.add("Постер / обложка загружена (" + downloaded + ")");
                        }
                    }
                }
            }
        }

        // 3b. Guard against bare-URL hallucinations when page & transcript both failed to load
        boolean scrapedEmpty = (scraped == null)
            || (scraped.title().isBlank() && scraped.description().isBlank() && scraped.bodyText().isBlank());
        String textWithoutUrl = (detectedUrl != null) ? text.replace(detectedUrl, "").trim() : text;
        if (detectedUrl != null && base64Image == null && scrapedEmpty && videoTranscript.isBlank() && textWithoutUrl.isBlank()) {
            steps.add("Не удалось загрузить содержимое страницы по ссылке — AI пропущен во избежание выдумок");
            return buildFallbackDraft(categories, preferredCategoryId, text, detectedUrl, scraped, localImageUrl, steps);
        }

        // 4. Call AI cascade (Cloud models -> Local Ollama fallback)
        boolean hasImage = base64Image != null;
        String systemPrompt = buildSystemPrompt(categories, preferredCategoryId);
        String userPrompt = buildUserPrompt(text, detectedUrl, scraped, videoTranscript, webContext, hasImage);

        List<AiTarget> targets = buildTargets(hasImage);
        boolean fellBackFromPrimary = false;
        String lastError = null;

        for (int idx = 0; idx < targets.size(); idx++) {
            AiTarget target = targets.get(idx);
            if (target.cloud() && isOnCooldown(target)) {
                long minsLeft = remainingCooldownMinutes(target);
                String reason = targetCooldownReason.getOrDefault(target.key(), "пауза");
                steps.add("Пропуск " + target.model() + " (" + reason + ", ещё ~" + minsLeft + " мин)");
                fellBackFromPrimary = true;
                continue;
            }

            try {
                String tag = target.cloud() ? "cloud" : "local";
                steps.add("AI-классификация (" + target.model() + ", " + tag + ")");
                String llmOutput = callChatCompletion(target, systemPrompt, userPrompt, base64Image, imageMime);
                JsonNode parsed = extractJsonObject(llmOutput);
                if (parsed == null || !parsed.isObject()) {
                    log.warn("First output from {} could not be parsed as JSON, retrying once...", target.model());
                    llmOutput = callChatCompletion(target, systemPrompt, userPrompt, base64Image, imageMime);
                    parsed = extractJsonObject(llmOutput);
                }

                if (parsed != null && parsed.isObject()) {
                    clearCooldown(target);
                    Category chosen = resolveCategory(categories, parsed.path("category_slug").asText(null), preferredCategoryId);
                    String title = nonBlankOr(parsed.path("title").asText(null),
                        scraped != null && !scraped.title().isBlank() ? scraped.title() : fallbackTitle(text, detectedUrl));
                    String summary = nonBlankOr(parsed.path("summary").asText(null),
                        scraped != null ? scraped.description() : "");
                    List<String> tags = parseStringList(parsed.path("tags"));
                    Map<String, Object> metadata = normalizeMetadata(chosen, parsed.path("metadata"), detectedUrl);

                    String modeLabel;
                    if (target.cloud()) {
                        modeLabel = fellBackFromPrimary ? "cloud fallback" : "cloud";
                    } else {
                        modeLabel = fellBackFromPrimary ? "локальный fallback" : "local";
                    }
                    steps.add("Черновик готов: категория [" + chosen.getSlug() + "]");
                    return new AnalyzeDraftResponse(
                        chosen.getId(),
                        chosen.getSlug(),
                        truncate(title, 250),
                        summary,
                        localImageUrl,
                        detectedUrl,
                        metadata,
                        tags,
                        buildRawInput(text, detectedUrl),
                        true,
                        target.model(),
                        "Распознано моделью " + target.model() + " (" + modeLabel + ")",
                        steps
                    );
                }

                lastError = target.model() + " вернула неструктурированный ответ";
                log.warn("{}, falling back to next provider if available", lastError);
                steps.add(lastError + " — пробую следующую модель");
                fellBackFromPrimary = true;
            } catch (LlmHttpException httpEx) {
                lastError = target.model() + ": HTTP " + httpEx.statusCode;
                if (target.cloud()) {
                    applyCooldownForHttpStatus(target, httpEx.statusCode);
                }
                log.warn("AI target {} failed with HTTP {}, falling back: {}", target.model(), httpEx.statusCode, httpEx.getMessage());
                steps.add(target.model() + " недоступна (HTTP " + httpEx.statusCode + ") — переход к резервной модели");
                fellBackFromPrimary = true;
            } catch (Exception e) {
                lastError = target.model() + ": " + e.getMessage();
                if (target.cloud()) {
                    setCooldown(target, Duration.ofMinutes(2), "таймаут / нет ответа");
                }
                log.warn("AI target {} failed ({}), falling back to next provider", target.model(), e.getMessage());
                steps.add(target.model() + " не ответила (" + truncate(e.getMessage(), 80) + ") — переход к резервной модели");
                fellBackFromPrimary = true;
            }
        }

        if (lastError != null) {
            steps.add("Все AI-модели недоступны (" + lastError + ") — применён локальный парсер");
        } else {
            steps.add("AI недоступен — применён локальный парсер");
        }

        // 5. Fallback heuristic draft so the UI flow always succeeds
        return buildFallbackDraft(categories, preferredCategoryId, text, detectedUrl, scraped, localImageUrl, steps);
    }

    public RefreshImageResponse refreshImage(RefreshImageRequest req) {
        String query = req.query() != null ? req.query().trim() : "";
        String sourceUrl = req.sourceUrl() != null ? req.sourceUrl().trim() : "";
        if (query.isBlank() && sourceUrl.isBlank()) {
            throw new org.springframework.web.server.ResponseStatusException(
                org.springframework.http.HttpStatus.BAD_REQUEST,
                "Укажите название или ссылку, чтобы подобрать другую картинку"
            );
        }

        List<WebScraperService.ImageCandidate> candidates =
            webScraperService.findCandidateImages(query, req.categorySlug(), sourceUrl);
        if (candidates.isEmpty()) {
            throw new org.springframework.web.server.ResponseStatusException(
                org.springframework.http.HttpStatus.NOT_FOUND,
                "Других изображений по запросу не найдено"
            );
        }

        int startIdx = Math.max(0, req.offset() != null ? req.offset() : 1);
        int total = candidates.size();
        for (int tried = 0; tried < Math.min(total, 8); tried++) {
            int idx = (startIdx + tried) % total;
            WebScraperService.ImageCandidate cand = candidates.get(idx);
            String downloaded = storageService.downloadRemoteImage(cand.url());
            if (downloaded != null) {
                return new RefreshImageResponse(downloaded, (idx + 1) % total, total, cand.source());
            }
        }

        throw new org.springframework.web.server.ResponseStatusException(
            org.springframework.http.HttpStatus.BAD_GATEWAY,
            "Не удалось загрузить альтернативное изображение"
        );
    }

    private String buildSystemPrompt(List<Category> categories, Long preferredCategoryId) {
        Category lockedCategory = null;
        if (preferredCategoryId != null) {
            lockedCategory = categories.stream()
                .filter(c -> Objects.equals(c.getId(), preferredCategoryId))
                .findFirst()
                .orElse(null);
        }

        StringBuilder sb = new StringBuilder();
        if (lockedCategory != null) {
            sb.append("You are JustAShelf catalog AI. The user EXPLICITLY selected the category below. ")
              .append("Extract a clean title, 1-2 sentence Russian summary, 2-5 short lowercase tags, ")
              .append("and fill the metadata fields for THIS EXACT category.\n\n")
              .append("LOCKED CATEGORY:\n");
            appendCategoryLine(sb, lockedCategory);
            sb.append("\nYou MUST set \"category_slug\": \"").append(lockedCategory.getSlug())
              .append("\" and return metadata keys strictly matching this category's fields.\n");
        } else {
            sb.append("You are JustAShelf catalog AI. Classify user input (text, webpage, or image) into one category, ")
              .append("extract a clean title, 1-2 sentence Russian summary, 2-5 short lowercase tags, and metadata fields for that category.\n\n")
              .append("CATEGORIES:\n");
            for (Category c : categories) {
                appendCategoryLine(sb, c);
            }
        }

        sb.append("""

            Return ONLY valid JSON:
            {"category_slug":"slug","title":"title","summary":"summary","tags":["tag1","tag2"],"metadata":{"key":"value"}}
            Rules:
            - Write in natural, grammatically correct Russian (matching user's language if English).
            - Pick the SINGLE best matching category_slug from the category list above (if a LOCKED CATEGORY is specified, ALWAYS use that exact category_slug):
              * "knowledge" is for articles, blog posts, news, essays, guides, tutorials, interviews, books, novels, and educational content to READ/LEARN (NEVER classify an article, blog post, news item, or book as "services"!).
              * A [CUSTOM USER CATEGORY] like "services" is ONLY for actual software tools, online services, web apps, bots, SaaS platforms, or GitHub repositories/libraries that you USE as a tool — NOT for articles, news, or general web links.
              * "product" is ONLY for physical/purchasable goods, gadgets, gifts, or shopping wishlist items (NEVER for free software, GitHub repositories, articles, or online services).
              * "movie" is ONLY for films, TV series, cartoons, anime (NOT books/novels).
              * "place" is for real-world geographic places, landmarks, castles, cafes, restaurants, museums, parks, cities, addresses.
              * "recipe" is for dishes, food, drinks, cooking instructions.
            - When WEB ENRICHMENT / WIKIPEDIA / OPENSTREETMAP facts are provided, treat them as AUTHORITATIVE ground truth for title, year, director, cast, characters, plot, author, and address. NEVER contradict them or confuse the entity with another movie/book/character.
            - For [list] fields (ingredients, steps, genre, key_takeaways) ALWAYS return a JSON array of strings.
            - For "recipe":
              * ingredients: list ONLY the ingredients mentioned in the source, preserving exact quantities/units (e.g. "Фета 250 г"). Do NOT invent extra ingredients.
              * steps: ALWAYS return a JSON array of 4-7 numbered strings, each step starting with its number ("1. ...", "2. ...", "3. ..."), one distinct action per element. STRICTLY follow every cooking method, temperature, and time stated in the source (and transcript if provided), covering ALL listed ingredients.
              * prep_time: realistic total time (e.g. "30 мин"); servings: realistic integer (e.g. 3).
            - For [number] fields use numbers. Only include keys defined for the chosen category.
            """);
        return sb.toString();
    }

    private void appendCategoryLine(StringBuilder sb, Category c) {
        sb.append("- ").append(c.getSlug()).append(" (").append(c.getName()).append(")");
        boolean isBuiltInSlug = Set.of("movie", "place", "product", "recipe", "knowledge")
            .contains(c.getSlug().toLowerCase());
        if (!isBuiltInSlug) sb.append(" [CUSTOM USER CATEGORY]");
        if (c.getDescription() != null && !c.getDescription().isBlank()) {
            sb.append(" — ").append(c.getDescription().trim());
        }
        sb.append(" | fields: ");
        if (c.getFieldSchema() != null && !c.getFieldSchema().isEmpty()) {
            List<String> fList = c.getFieldSchema().stream()
                .map(f -> f.key() + "[" + f.type() + "]")
                .toList();
            sb.append(String.join(", ", fList));
        } else {
            sb.append("none");
        }
        sb.append("\n");
    }

    private String buildUserPrompt(
        String text,
        String url,
        WebScraperService.ScrapedPage scraped,
        String videoTranscript,
        String webContext,
        boolean hasImage
    ) {
        StringBuilder sb = new StringBuilder();
        if (hasImage) {
            sb.append("Analyze the attached image/screenshot carefully (read all visible text, logos, prices, titles, ratings, addresses, ingredients).\n");
        }
        if (!text.isBlank()) {
            sb.append("USER INPUT:\n").append(text).append("\n\n");
        }
        if (url != null) {
            sb.append("URL: ").append(url).append("\n");
        }
        if (scraped != null) {
            if (!scraped.title().isBlank()) sb.append("PAGE TITLE: ").append(scraped.title()).append("\n");
            if (!scraped.siteName().isBlank()) sb.append("SITE: ").append(scraped.siteName()).append("\n");
            if (!scraped.description().isBlank()) sb.append("DESCRIPTION:\n").append(scraped.description()).append("\n");
            if (!scraped.jsonLd().isBlank()) sb.append("JSON-LD:\n").append(scraped.jsonLd()).append("\n");
            if (!scraped.bodyText().isBlank()) sb.append("PAGE CONTENT:\n").append(scraped.bodyText()).append("\n");
        }
        if (videoTranscript != null && !videoTranscript.isBlank()) {
            sb.append("\nVIDEO TRANSCRIPT (EXACT SPOKEN AUDIO FROM THE VIDEO — USE THIS AS PRIMARY SOURCE FOR STEPS/DETAILS):\n")
              .append(videoTranscript).append("\n");
        }
        if (!webContext.isBlank()) {
            sb.append("\nAUTHORITATIVE WEB ENRICHMENT FACTS (USE THIS AS GROUND TRUTH):\n").append(webContext).append("\n");
        }
        if (sb.isEmpty()) {
            sb.append("Extract structured catalog entry from the attached image.");
        }
        return sb.toString();
    }

    private List<AiTarget> buildTargets(boolean hasImage) {
        AppProperties.Ai ai = properties.getAi();
        List<AiTarget> targets = new ArrayList<>();
        if (ai.isCloudConfigured()) {
            String cloudBase = trimTrailingSlash(ai.getCloudBaseUrl());
            for (String m : ai.getCloudModelList()) {
                targets.add(new AiTarget(cloudBase, ai.getCloudApiKey().trim(), m, ai.getCloudTimeoutSeconds(), true));
            }
        }
        String localModel = hasImage ? ai.getVisionModel() : ai.getModel();
        targets.add(new AiTarget(
            trimTrailingSlash(ai.getBaseUrl()),
            ai.getApiKey() != null ? ai.getApiKey().trim() : "",
            localModel,
            ai.getTimeoutSeconds(),
            false
        ));
        return targets;
    }

    private boolean isOnCooldown(AiTarget target) {
        Instant until = targetCooldownUntil.get(target.key());
        if (until == null) return false;
        if (Instant.now().isAfter(until)) {
            targetCooldownUntil.remove(target.key());
            targetCooldownReason.remove(target.key());
            return false;
        }
        return true;
    }

    private long remainingCooldownMinutes(AiTarget target) {
        Instant until = targetCooldownUntil.get(target.key());
        if (until == null) return 0;
        long sec = Duration.between(Instant.now(), until).getSeconds();
        return Math.max(1, (sec + 59) / 60);
    }

    private void setCooldown(AiTarget target, Duration duration, String reason) {
        targetCooldownUntil.put(target.key(), Instant.now().plus(duration));
        targetCooldownReason.put(target.key(), reason);
    }

    private void clearCooldown(AiTarget target) {
        targetCooldownUntil.remove(target.key());
        targetCooldownReason.remove(target.key());
    }

    private void applyCooldownForHttpStatus(AiTarget target, int status) {
        int defaultMins = Math.max(1, properties.getAi().getCloudCooldownMinutes());
        if (status == 429 || status == 402) {
            setCooldown(target, Duration.ofMinutes(defaultMins), "исчерпан лимит HTTP " + status);
        } else if (status == 401 || status == 403 || status == 404) {
            setCooldown(target, Duration.ofMinutes(60), "ошибка доступа/модели HTTP " + status);
        } else if (status >= 500) {
            setCooldown(target, Duration.ofMinutes(2), "перегружена HTTP " + status);
        }
    }

    private String callChatCompletion(AiTarget target, String systemPrompt, String userPrompt, String base64Image, String imageMime)
        throws Exception {
        String endpoint = trimTrailingSlash(target.baseUrl()) + "/chat/completions";

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("model", target.model());
        if (target.cloud()) {
            payload.put("temperature", 0.2);
            payload.put("max_tokens", 2048);
            payload.put("response_format", Map.of("type", "json_object"));
            if (target.model().toLowerCase().startsWith("gemini-")) {
                payload.put("reasoning_effort", "low");
            }
        } else {
            payload.put("temperature", 0.3);
            payload.put("frequency_penalty", 0.1);
            payload.put("max_tokens", 1024);
        }

        List<Map<String, Object>> messages = new ArrayList<>();
        messages.add(Map.of("role", "system", "content", systemPrompt));

        if (base64Image != null) {
            List<Map<String, Object>> contentParts = new ArrayList<>();
            contentParts.add(Map.of("type", "text", "text", userPrompt));
            contentParts.add(Map.of(
                "type", "image_url",
                "image_url", Map.of("url", "data:" + imageMime + ";base64," + base64Image)
            ));
            messages.add(Map.of("role", "user", "content", contentParts));
        } else {
            messages.add(Map.of("role", "user", "content", userPrompt));
        }

        payload.put("messages", messages);

        String body = objectMapper.writeValueAsString(payload);
        int maxAttempts = target.cloud() ? 1 : 2;
        HttpResponse<String> response = null;
        for (int attempt = 1; attempt <= maxAttempts; attempt++) {
            HttpRequest.Builder req = HttpRequest.newBuilder(URI.create(endpoint))
                .timeout(Duration.ofSeconds(target.timeoutSeconds()))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body));
            if (target.apiKey() != null && !target.apiKey().isBlank()) {
                req.header("Authorization", "Bearer " + target.apiKey());
            }
            response = httpClient.send(req.build(), HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() >= 200 && response.statusCode() < 300) {
                break;
            }
            log.warn("LLM [{}] error attempt {} HTTP {}: {}",
                target.model(), attempt, response.statusCode(), truncate(response.body(), 400));
            if (attempt == maxAttempts || response.statusCode() < 500) {
                throw new LlmHttpException(response.statusCode(), "LLM HTTP " + response.statusCode());
            }
        }

        JsonNode root = objectMapper.readTree(response.body());
        JsonNode contentNode = root.path("choices").path(0).path("message").path("content");
        if (contentNode.isMissingNode() || contentNode.isNull() || contentNode.asText().isBlank()) {
            throw new IllegalStateException("Empty LLM response");
        }
        return contentNode.asText();
    }

    private byte[] resizeImageForVision(byte[] original) {
        try {
            BufferedImage img = ImageIO.read(new ByteArrayInputStream(original));
            if (img == null) return original;

            int maxDim = 768;
            int w = img.getWidth();
            int h = img.getHeight();
            double scale = Math.min(1.0, (double) maxDim / Math.max(w, h));
            int nw = Math.max(1, (int) Math.round(w * scale));
            int nh = Math.max(1, (int) Math.round(h * scale));

            BufferedImage rgb = new BufferedImage(nw, nh, BufferedImage.TYPE_INT_RGB);
            Graphics2D g = rgb.createGraphics();
            g.setColor(Color.WHITE);
            g.fillRect(0, 0, nw, nh);
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g.drawImage(img, 0, 0, nw, nh, null);
            g.dispose();

            ByteArrayOutputStream out = new ByteArrayOutputStream();
            ImageIO.write(rgb, "jpg", out);
            return out.toByteArray();
        } catch (Exception e) {
            return original;
        }
    }

    private JsonNode extractJsonObject(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String cleaned = raw.trim();
        if (cleaned.startsWith("```")) {
            cleaned = cleaned.replaceFirst("^```[a-zA-Z]*\\s*", "").replaceFirst("\\s*```$", "").trim();
        }
        int start = cleaned.indexOf('{');
        if (start < 0) return null;
        int end = cleaned.lastIndexOf('}');
        String candidate = (end > start) ? cleaned.substring(start, end + 1) : cleaned.substring(start);

        // 1. Direct lenient parse
        try {
            return lenientMapper.readTree(candidate);
        } catch (Exception ignored) {}

        // 2. Repair common small-LLM JSON errors (missing closing }/], trailing commas)
        String repaired = repairJson(candidate);
        try {
            JsonNode node = lenientMapper.readTree(repaired);
            log.info("Repaired minor LLM JSON syntax issue successfully");
            return node;
        } catch (Exception e) {
            log.warn("Failed to parse LLM JSON even after repair: {} | snippet: {}", e.getMessage(), truncate(candidate, 300));
            return null;
        }
    }

    private String repairJson(String input) {
        String s = input.replaceAll(",\\s*([}\\]])", "$1").trim();
        Deque<Character> stack = new ArrayDeque<>();
        boolean inString = false;
        boolean escaped = false;
        StringBuilder out = new StringBuilder(s.length() + 8);

        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (inString) {
                out.append(c);
                if (escaped) {
                    escaped = false;
                } else if (c == '\\') {
                    escaped = true;
                } else if (c == '"') {
                    inString = false;
                }
                continue;
            }
            if (c == '"') {
                inString = true;
                out.append(c);
            } else if (c == '{' || c == '[') {
                stack.push(c);
                out.append(c);
            } else if (c == '}' || c == ']') {
                if (!stack.isEmpty()) {
                    char expected = stack.peek() == '{' ? '}' : ']';
                    if (c == expected) {
                        stack.pop();
                        out.append(c);
                    } else {
                        // Close mismatched inner opener first
                        while (!stack.isEmpty() && (stack.peek() == '{' ? '}' : ']') != c) {
                            out.append(stack.pop() == '{' ? '}' : ']');
                        }
                        if (!stack.isEmpty()) {
                            stack.pop();
                            out.append(c);
                        }
                    }
                }
                // Drop stray extra closing braces if stack is already empty
            } else {
                out.append(c);
            }
        }
        if (inString) out.append('"');
        // Strip trailing comma before closing remaining brackets
        String partial = out.toString().replaceFirst(",\\s*$", "");
        StringBuilder finalBuf = new StringBuilder(partial);
        while (!stack.isEmpty()) {
            finalBuf.append(stack.pop() == '{' ? '}' : ']');
        }
        return finalBuf.toString().replaceAll(",\\s*([}\\]])", "$1");
    }

    private Category resolveCategory(List<Category> categories, String slug, Long preferredCategoryId) {
        if (preferredCategoryId != null) {
            Optional<Category> pref = categories.stream()
                .filter(c -> Objects.equals(c.getId(), preferredCategoryId))
                .findFirst();
            if (pref.isPresent()) return pref.get();
        }
        if (slug != null && !slug.isBlank()) {
            Optional<Category> matched = categories.stream()
                .filter(c -> c.getSlug().equalsIgnoreCase(slug.trim()))
                .findFirst();
            if (matched.isPresent()) return matched.get();
        }
        return categories.getFirst();
    }

    private Map<String, Object> normalizeMetadata(Category category, JsonNode metaNode, String sourceUrl) {
        Map<String, Object> result = new LinkedHashMap<>();
        if (category.getFieldSchema() == null) return result;

        for (FieldDefinition field : category.getFieldSchema()) {
            JsonNode val = (metaNode != null && metaNode.isObject()) ? metaNode.get(field.key()) : null;
            if (val == null || val.isNull() || (val.isTextual() && val.asText().isBlank())) {
                if ("url".equals(field.type()) && sourceUrl != null && !sourceUrl.isBlank()
                    && (field.key().equals("link") || field.key().equals("url") || field.key().equals("shop_url"))) {
                    result.put(field.key(), sourceUrl);
                }
                continue;
            }
            switch (field.type()) {
                case "list" -> {
                    List<String> list = "steps".equals(field.key())
                        ? parseNumberedSteps(val)
                        : parseStringList(val);
                    if (!list.isEmpty()) result.put(field.key(), list);
                }
                case "number" -> {
                    if (val.isNumber()) {
                        result.put(field.key(), val.numberValue());
                    } else {
                        String digits = val.asText().replace(',', '.').replaceAll("[^0-9.-]", "");
                        if (!digits.isBlank()) {
                            try {
                                result.put(field.key(), digits.contains(".") ? Double.parseDouble(digits) : Integer.parseInt(digits));
                            } catch (Exception ignored) {
                                result.put(field.key(), val.asText());
                            }
                        }
                    }
                }
                case "boolean" -> result.put(field.key(), val.asBoolean());
                default -> result.put(field.key(), val.asText().trim());
            }
        }
        return result;
    }

    private List<String> parseNumberedSteps(JsonNode node) {
        if (node == null || node.isNull()) return List.of();
        List<String> rawSteps = new ArrayList<>();
        if (node.isArray()) {
            for (JsonNode item : node) {
                String s = item.asText("").trim();
                if (!s.isBlank()) {
                    for (String line : s.split("\\R+")) {
                        String l = line.trim();
                        if (!l.isBlank()) rawSteps.add(l);
                    }
                }
            }
        } else if (node.isTextual()) {
            String text = node.asText("").trim();
            // Split by newlines or inline "1. ... 2. ..." numbering
            String[] parts = text.contains("\n")
                ? text.split("\\R+")
                : text.split("(?=\\b\\d+\\.\\s+)");
            for (String p : parts) {
                String s = p.trim();
                if (!s.isBlank()) rawSteps.add(s);
            }
        }
        List<String> numbered = new ArrayList<>();
        int idx = 1;
        for (String step : rawSteps) {
            String withoutPrefix = step.replaceFirst("^\\d+[.)]\\s*", "").trim();
            if (!withoutPrefix.isBlank()) {
                numbered.add(idx + ". " + withoutPrefix);
                idx++;
            }
        }
        return numbered.stream().limit(25).toList();
    }

    private List<String> parseStringList(JsonNode node) {
        if (node == null || node.isNull()) return List.of();
        List<String> list = new ArrayList<>();
        if (node.isArray()) {
            for (JsonNode item : node) {
                String s = item.asText().trim();
                if (!s.isBlank()) list.add(s);
            }
        } else if (node.isTextual()) {
            for (String part : node.asText().split("[,;\\n]+")) {
                String s = part.trim();
                if (!s.isBlank()) list.add(s);
            }
        }
        return list.stream().distinct().limit(25).toList();
    }

    private AnalyzeDraftResponse buildFallbackDraft(
        List<Category> categories,
        Long preferredCategoryId,
        String text,
        String url,
        WebScraperService.ScrapedPage scraped,
        String localImageUrl,
        List<String> steps
    ) {
        String combined = ((url != null ? url : "") + " " + text + " " +
            (scraped != null ? scraped.title() + " " + scraped.description() : "")).toLowerCase();

        String guessedSlug = "knowledge";
        if (combined.matches(".*(kinopoisk|imdb|themoviedb|tmdb|netflix|сериал|фильм|movie|film|anime|аниме).*")) {
            guessedSlug = "movie";
        } else if (combined.matches(".*(yandex\\.ru/maps|maps\\.google|2gis|кофейн|ресторан|кафе|бар|адрес|restaurant|cafe).*")) {
            guessedSlug = "place";
        } else if (combined.matches(".*(ozon|wildberries|market\\.yandex|amazon|aliexpress|dns-shop|цена|купить|₽|rub|\\$|price).*")) {
            guessedSlug = "product";
        } else if (combined.matches(".*(рецепт|ингредиент|приготовл|recipe|ingredients|кухн|блюдо).*")) {
            guessedSlug = "recipe";
        }

        Category chosen = resolveCategory(categories, preferredCategoryId == null ? guessedSlug : null, preferredCategoryId);
        String title = (scraped != null && !scraped.title().isBlank()) ? scraped.title() : fallbackTitle(text, url);
        String summary = (scraped != null && !scraped.description().isBlank()) ? scraped.description() : truncate(text, 300);

        Map<String, Object> metadata = new LinkedHashMap<>();
        if ("product".equals(chosen.getSlug()) && url != null) {
            metadata.put("shop_url", url);
            if (scraped != null && !scraped.siteName().isBlank()) metadata.put("store", scraped.siteName());
        } else if ("place".equals(chosen.getSlug()) && url != null) {
            metadata.put("map_url", url);
        }

        List<String> tags = new ArrayList<>();
        tags.add(chosen.getSlug());
        if (scraped != null && !scraped.siteName().isBlank()) {
            tags.add(scraped.siteName().toLowerCase().replaceAll("[^a-zа-я0-9_-]", ""));
        }

        return new AnalyzeDraftResponse(
            chosen.getId(),
            chosen.getSlug(),
            truncate(title, 250),
            summary,
            localImageUrl,
            url,
            metadata,
            tags.stream().filter(t -> !t.isBlank()).distinct().toList(),
            buildRawInput(text, url),
            false,
            properties.getAi().getModel(),
            "Использован локальный OpenGraph/эвристический парсер",
            steps
        );
    }

    private String fallbackTitle(String text, String url) {
        if (text != null && !text.isBlank()) {
            String firstLine = text.split("\\R")[0].trim();
            if (!firstLine.startsWith("http")) {
                return truncate(firstLine, 120);
            }
        }
        if (url != null) {
            try {
                URI uri = URI.create(url);
                return uri.getHost() + (uri.getPath() != null && uri.getPath().length() > 1 ? uri.getPath() : "");
            } catch (Exception ignored) {}
        }
        return "Новый объект";
    }

    private String buildRawInput(String text, String url) {
        if (!text.isBlank()) return text;
        return url != null ? url : "";
    }

    private String nonBlankOr(String candidate, String fallback) {
        return (candidate != null && !candidate.isBlank() && !"null".equalsIgnoreCase(candidate.trim()))
            ? candidate.trim() : (fallback != null ? fallback : "");
    }

    private String trimTrailingSlash(String url) {
        if (url == null) return "";
        return url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
    }

    private String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max);
    }
}
