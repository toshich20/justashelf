package dev.justashelf.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.justashelf.config.AppProperties;
import org.jsoup.Connection;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.jsoup.select.Elements;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class WebScraperService {
    private static final Logger log = LoggerFactory.getLogger(WebScraperService.class);
    private static final Pattern URL_PATTERN = Pattern.compile("(https?://[^\\s<>\"'\\)\\]]+)", Pattern.CASE_INSENSITIVE);
    private static final Pattern YOUTUBE_ID_PATTERN = Pattern.compile(
        "(?:youtube\\.com/(?:shorts/|watch\\?(?:.*&)?v=|embed/|live/)|youtu\\.be/)([A-Za-z0-9_-]{11})",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern TELEGRAM_POST_PATTERN = Pattern.compile(
        "^https?://(?:t\\.me|telegram\\.me)/(?:s/)?([A-Za-z0-9_]{3,})/(\\d+)(?:\\?.*)?$",
        Pattern.CASE_INSENSITIVE
    );
    private static final String USER_AGENT =
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    private final ObjectMapper objectMapper;
    private final AppProperties properties;
    private final HttpClient httpClient;

    public WebScraperService(ObjectMapper objectMapper, AppProperties properties) {
        this.objectMapper = objectMapper;
        this.properties = properties;
        this.httpClient = HttpClient.newBuilder()
            .followRedirects(HttpClient.Redirect.NORMAL)
            .connectTimeout(Duration.ofSeconds(8))
            .build();
    }

    public record ScrapedPage(
        String url,
        String title,
        String description,
        String imageUrl,
        String siteName,
        String jsonLd,
        String bodyText
    ) {}

    public record WebEnrichment(
        String contextText,
        String imageUrl,
        String sourceLabel,
        String mapUrl
    ) {}

    public String extractFirstUrl(String text) {
        if (text == null || text.isBlank()) return null;
        Matcher m = URL_PATTERN.matcher(text);
        if (m.find()) {
            return m.group(1).replaceAll("[.,;:!?]+$", "");
        }
        return null;
    }

    public String extractYouTubeVideoId(String url) {
        if (url == null || url.isBlank()) return null;
        Matcher m = YOUTUBE_ID_PATTERN.matcher(url);
        return m.find() ? m.group(1) : null;
    }

    public ScrapedPage scrape(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) return null;
        try {
            URI uri = URI.create(rawUrl.trim());
            if (!"http".equalsIgnoreCase(uri.getScheme()) && !"https".equalsIgnoreCase(uri.getScheme())) {
                return null;
            }
            if (StorageService.isPrivateOrLocalHost(uri.getHost())) {
                return null;
            }

            // Dedicated YouTube / YouTube Shorts extractor (handles bot/consent walls cleanly)
            String ytId = extractYouTubeVideoId(uri.toString());
            if (ytId != null) {
                ScrapedPage ytPage = scrapeYouTube(uri.toString(), ytId);
                if (ytPage != null && (!ytPage.title().isBlank() || !ytPage.description().isBlank())) {
                    return ytPage;
                }
            }

            // Dedicated Telegram public post extractor (?embed=1 exposes full text, links & video URL)
            Matcher tgMatcher = TELEGRAM_POST_PATTERN.matcher(uri.toString());
            if (tgMatcher.matches()) {
                ScrapedPage tgPage = scrapeTelegramPost(uri.toString(), tgMatcher.group(1), tgMatcher.group(2));
                if (tgPage != null && (!tgPage.bodyText().isBlank() || tgPage.imageUrl() != null)) {
                    return tgPage;
                }
            }

            Connection conn = Jsoup.connect(uri.toString())
                .userAgent(USER_AGENT)
                .header("Accept-Language", "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7")
                .timeout(12_000)
                .maxBodySize(6 * 1024 * 1024)
                .followRedirects(true);
            if (properties.getProxy().shouldUseRuProxy(uri.toString())) {
                log.info("Scraping via RU direct proxy ({}:{}): {}",
                    properties.getProxy().getRuHost(), properties.getProxy().getRuPort(), uri);
                conn.proxy(properties.getProxy().getRuHost(), properties.getProxy().getRuPort());
            }
            Document doc = conn.get();

            String ogTitle = metaContent(doc, "meta[property=og:title]", "meta[name=twitter:title]");
            String title = !ogTitle.isBlank() ? ogTitle : doc.title();

            String description = metaContent(doc,
                "meta[property=og:description]",
                "meta[name=twitter:description]",
                "meta[name=description]");

            String imageUrl = metaContent(doc, "meta[property=og:image]", "meta[name=twitter:image]");
            if (!imageUrl.isBlank()) {
                imageUrl = resolveUrl(uri, imageUrl);
            }

            String siteName = metaContent(doc, "meta[property=og:site_name]");
            if (siteName.isBlank()) siteName = uri.getHost();

            // Parse JSON-LD blocks (prioritizing Product/Recipe/Movie/Book/LocalBusiness over WebSite/BreadcrumbList)
            StringBuilder jsonLdBuilder = new StringBuilder();
            String jsonLdTitle = "";
            String jsonLdDesc = "";
            String jsonLdImage = "";
            Elements ldScripts = doc.select("script[type=application/ld+json]");
            for (Element script : ldScripts) {
                String data = script.data().trim();
                if (data.isBlank()) continue;
                try {
                    JsonNode ld = objectMapper.readTree(data);
                    String ldType = ld.path("@type").asText("");
                    if ("WebSite".equalsIgnoreCase(ldType) || "BreadcrumbList".equalsIgnoreCase(ldType)
                        || "Organization".equalsIgnoreCase(ldType)) {
                        continue;
                    }
                    if (jsonLdTitle.isBlank()) jsonLdTitle = ld.path("name").asText("");
                    if (jsonLdDesc.isBlank()) jsonLdDesc = ld.path("description").asText("");
                    if (jsonLdImage.isBlank()) jsonLdImage = extractImageFromJsonLd(ld);
                } catch (Exception ignored) {}

                if (jsonLdBuilder.length() > 0) jsonLdBuilder.append("\n");
                jsonLdBuilder.append(data);
                if (jsonLdBuilder.length() > 3000) break;
            }
            String jsonLd = truncate(jsonLdBuilder.toString(), 3000);

            // Use JSON-LD / H1 fallbacks when meta tags are missing or generic (e.g., Yandex Market)
            if (imageUrl.isBlank() && !jsonLdImage.isBlank()) {
                imageUrl = resolveUrl(uri, jsonLdImage);
            }
            if (imageUrl.isBlank()) {
                String pageImg = extractFirstProductImageFromHtml(doc, uri);
                if (!pageImg.isBlank()) imageUrl = pageImg;
            }
            if (description.isBlank() && !jsonLdDesc.isBlank()) {
                description = jsonLdDesc;
            }
            String h1Text = doc.selectFirst("h1") != null ? doc.selectFirst("h1").text().trim() : "";
            if (title.isBlank() || title.equalsIgnoreCase("Яндекс Маркет") || title.equalsIgnoreCase("Яндекс\u00A0Маркет") || title.length() < 4) {
                if (!h1Text.isBlank()) title = h1Text;
                else if (!jsonLdTitle.isBlank()) title = jsonLdTitle;
            }

            doc.select("script, style, nav, footer, header, noscript, svg, iframe").remove();
            String body = doc.body() != null ? doc.body().text().replaceAll("\\s+", " ").trim() : "";
            body = truncate(body, 2800);

            return new ScrapedPage(
                uri.toString(),
                truncate(title, 250),
                truncate(description, 1000),
                imageUrl.isBlank() ? null : imageUrl,
                siteName,
                jsonLd,
                body
            );
        } catch (Exception e) {
            log.warn("Failed to scrape {}: {}", rawUrl, e.getMessage());
            return new ScrapedPage(rawUrl, "", "", null, "", "", "");
        }
    }

    private ScrapedPage scrapeTelegramPost(String originalUrl, String channel, String msgId) {
        try {
            String embedUrl = "https://t.me/" + channel + "/" + msgId + "?embed=1";
            Document doc = Jsoup.connect(embedUrl)
                .userAgent(USER_AGENT)
                .header("Accept-Language", "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7")
                .timeout(12_000)
                .followRedirects(true)
                .get();

            Element authorEl = doc.selectFirst(".tgme_widget_message_author_name");
            String author = authorEl != null ? authorEl.text().trim() : "@" + channel;

            Element textEl = doc.selectFirst(".tgme_widget_message_text");
            String postText = textEl != null ? textEl.text().trim() : "";

            List<String> externalLinks = new ArrayList<>();
            if (textEl != null) {
                for (Element a : textEl.select("a[href]")) {
                    String href = a.absUrl("href");
                    if (href.startsWith("http") && !href.toLowerCase().contains("t.me/") && !href.toLowerCase().contains("telegram.me/")) {
                        if (!externalLinks.contains(href)) externalLinks.add(href);
                    }
                }
            }

            // Prefer video src (will be converted to <=15s GIF cover), else photo background-image or video thumb
            String mediaUrl = null;
            Element videoEl = doc.selectFirst("video[src], video source[src]");
            if (videoEl != null) {
                String src = videoEl.absUrl("src");
                if (src.isBlank()) src = videoEl.attr("src");
                if (src != null && src.startsWith("http")) mediaUrl = src;
            }
            if (mediaUrl == null) {
                for (Element bgEl : doc.select(".tgme_widget_message_photo_wrap, .tgme_widget_message_video_thumb")) {
                    String style = bgEl.attr("style");
                    Matcher m = Pattern.compile("url\\(['\"]?(https?://[^'\"\\)]+)['\"]?\\)").matcher(style);
                    if (m.find()) {
                        mediaUrl = m.group(1);
                        break;
                    }
                }
            }

            StringBuilder body = new StringBuilder();
            if (!postText.isBlank()) body.append(postText);
            if (!externalLinks.isEmpty()) {
                if (!body.isEmpty()) body.append("\n\n");
                body.append("Ссылки из поста: ").append(String.join(", ", externalLinks));
            }

            String title = !postText.isBlank()
                ? truncate(postText.split("[\\n.!?]+")[0].trim(), 120)
                : author + " #" + msgId;

            return new ScrapedPage(
                originalUrl,
                title,
                truncate(postText, 400),
                mediaUrl,
                "Telegram (" + author + ")",
                "",
                truncate(body.toString(), 4000)
            );
        } catch (Exception e) {
            log.debug("Telegram embed scrape failed for {}: {}", originalUrl, e.getMessage());
            return null;
        }
    }

    private ScrapedPage scrapeYouTube(String originalUrl, String videoId) {
        String title = "";
        String author = "";
        String description = "";
        String thumbnail = "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg";

        // 1. oEmbed (fast, reliable title + author + thumbnail)
        try {
            String oembedUrl = "https://www.youtube.com/oembed?url="
                + URLEncoder.encode("https://www.youtube.com/watch?v=" + videoId, StandardCharsets.UTF_8)
                + "&format=json";
            HttpRequest req = HttpRequest.newBuilder(URI.create(oembedUrl))
                .timeout(Duration.ofSeconds(8))
                .header("User-Agent", USER_AGENT)
                .GET()
                .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                JsonNode root = objectMapper.readTree(resp.body());
                title = root.path("title").asText("");
                author = root.path("author_name").asText("");
                String thumb = root.path("thumbnail_url").asText("");
                if (!thumb.isBlank()) thumbnail = thumb;
            }
        } catch (Exception e) {
            log.debug("YouTube oEmbed failed for {}: {}", videoId, e.getMessage());
        }

        // 1b. Prefer crisp HD thumbnail (maxresdefault -> sddefault) without black letterbox bars when available
        for (String variant : List.of("maxresdefault.jpg", "sddefault.jpg")) {
            String candidate = "https://i.ytimg.com/vi/" + videoId + "/" + variant;
            try {
                HttpRequest headReq = HttpRequest.newBuilder(URI.create(candidate))
                    .timeout(Duration.ofSeconds(4))
                    .method("HEAD", HttpRequest.BodyPublishers.noBody())
                    .build();
                HttpResponse<Void> headResp = httpClient.send(headReq, HttpResponse.BodyHandlers.discarding());
                if (headResp.statusCode() >= 200 && headResp.statusCode() < 300) {
                    thumbnail = candidate;
                    break;
                }
            } catch (Exception ignored) {}
        }

        // 2. YouTube Innertube /next (extracts full description, title, channel even when /player requires login)
        try {
            Map<String, Object> payload = Map.of(
                "videoId", videoId,
                "context", Map.of(
                    "client", Map.of(
                        "clientName", "WEB",
                        "clientVersion", "2.20250101.00.00",
                        "hl", "ru"
                    )
                )
            );
            HttpRequest req = HttpRequest.newBuilder(URI.create("https://www.youtube.com/youtubei/v1/next?prettyPrint=false"))
                .timeout(Duration.ofSeconds(10))
                .header("Content-Type", "application/json")
                .header("User-Agent", USER_AGENT)
                .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(payload)))
                .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                JsonNode root = objectMapper.readTree(resp.body());
                if (title.isBlank()) {
                    String nextTitle = findFirstText(root, "videoPrimaryInfoRenderer", "title");
                    if (!nextTitle.isBlank()) title = nextTitle;
                }
                String attrDesc = findAttributedDescription(root);
                if (!attrDesc.isBlank()) {
                    description = attrDesc;
                }
                if (author.isBlank()) {
                    String channel = findFirstSimpleText(root, "channel");
                    if (!channel.isBlank()) author = channel;
                }
            }
        } catch (Exception e) {
            log.debug("YouTube Innertube next failed for {}: {}", videoId, e.getMessage());
        }

        String siteName = author.isBlank() ? "YouTube" : "YouTube (" + author + ")";
        String videoMeta = "YouTube video" + (originalUrl.contains("/shorts/") ? " (Shorts)" : "")
            + (!author.isBlank() ? " by channel " + author : "");

        log.info("YouTube extracted [{}]: title='{}', author='{}', descLen={}", videoId, title, author, description.length());

        return new ScrapedPage(
            originalUrl,
            truncate(title, 250),
            truncate(description, 2000),
            thumbnail,
            siteName,
            "",
            videoMeta
        );
    }

    private String findAttributedDescription(JsonNode node) {
        if (node == null || node.isMissingNode()) return "";
        if (node.isObject()) {
            JsonNode attr = node.get("attributedDescription");
            if (attr != null && attr.isObject()) {
                String content = attr.path("content").asText("");
                if (!content.isBlank()) return content;
            }
            JsonNode attrBody = node.get("attributedDescriptionBodyText");
            if (attrBody != null && attrBody.isObject()) {
                String content = attrBody.path("content").asText("");
                if (!content.isBlank()) return content;
            }
            var fields = node.fields();
            while (fields.hasNext()) {
                String res = findAttributedDescription(fields.next().getValue());
                if (!res.isBlank()) return res;
            }
        } else if (node.isArray()) {
            for (JsonNode child : node) {
                String res = findAttributedDescription(child);
                if (!res.isBlank()) return res;
            }
        }
        return "";
    }

    private String findFirstText(JsonNode node, String containerKey, String textKey) {
        if (node == null || node.isMissingNode()) return "";
        if (node.isObject()) {
            if (node.has(containerKey)) {
                JsonNode target = node.get(containerKey).path(textKey);
                String extracted = extractRunsOrSimpleText(target);
                if (!extracted.isBlank()) return extracted;
            }
            var fields = node.fields();
            while (fields.hasNext()) {
                String res = findFirstText(fields.next().getValue(), containerKey, textKey);
                if (!res.isBlank()) return res;
            }
        } else if (node.isArray()) {
            for (JsonNode child : node) {
                String res = findFirstText(child, containerKey, textKey);
                if (!res.isBlank()) return res;
            }
        }
        return "";
    }

    private String findFirstSimpleText(JsonNode node, String key) {
        if (node == null || node.isMissingNode()) return "";
        if (node.isObject()) {
            if (node.has(key)) {
                String extracted = extractRunsOrSimpleText(node.get(key));
                if (!extracted.isBlank()) return extracted;
            }
            var fields = node.fields();
            while (fields.hasNext()) {
                String res = findFirstSimpleText(fields.next().getValue(), key);
                if (!res.isBlank()) return res;
            }
        } else if (node.isArray()) {
            for (JsonNode child : node) {
                String res = findFirstSimpleText(child, key);
                if (!res.isBlank()) return res;
            }
        }
        return "";
    }

    private String extractRunsOrSimpleText(JsonNode node) {
        if (node == null || node.isMissingNode()) return "";
        if (node.isTextual()) return node.asText("");
        String simple = node.path("simpleText").asText("");
        if (!simple.isBlank()) return simple;
        JsonNode runs = node.path("runs");
        if (runs.isArray()) {
            StringBuilder sb = new StringBuilder();
            for (JsonNode r : runs) {
                sb.append(r.path("text").asText(""));
            }
            return sb.toString().trim();
        }
        return "";
    }

    public WebEnrichment enrichFromWeb(String query, String categoryHintSlug) {
        if (query == null || query.isBlank()) return null;
        String cleanQuery = query.trim().replaceAll("\\s+", " ");
        if (cleanQuery.length() > 140) cleanQuery = cleanQuery.substring(0, 140);

        StringBuilder ctx = new StringBuilder();
        String imageUrl = null;
        List<String> sources = new ArrayList<>();
        String mapUrl = null;

        // 1. Wikipedia enrichment (RU for Cyrillic queries; EN for Latin queries with RU fallback)
        boolean hasCyrillic = cleanQuery.matches(".*[А-Яа-яЁё].*");
        boolean hasLatin = cleanQuery.matches(".*[A-Za-z].*");
        String primaryLang = hasCyrillic ? "ru" : "en";

        WikiSummary wiki = searchWikipedia(primaryLang, cleanQuery, categoryHintSlug);
        if (wiki == null && !hasCyrillic && hasLatin) {
            wiki = searchWikipedia("ru", cleanQuery, categoryHintSlug);
        } else if (wiki == null && hasCyrillic && hasLatin) {
            wiki = searchWikipedia("en", cleanQuery, categoryHintSlug);
        }

        if (wiki != null) {
            sources.add("Wikipedia (" + wiki.lang() + ")");
            ctx.append("WIKIPEDIA ARTICLE: ").append(wiki.title()).append("\n");
            if (!wiki.description().isBlank()) {
                ctx.append("SHORT DESCRIPTION: ").append(wiki.description()).append("\n");
            }
            if (!wiki.extract().isBlank()) {
                ctx.append("FACTS / SUMMARY:\n").append(wiki.extract()).append("\n");
            }
            imageUrl = wiki.imageUrl();

            // If primary wiki article lacks a poster/image, try linked English article for poster
            if (imageUrl == null && "ru".equals(wiki.lang())) {
                String enImage = fetchLinkedEnglishWikiImage(wiki.title());
                if (enImage != null) imageUrl = enImage;
            }
        }

        // 2. OpenStreetMap Nominatim enrichment for places (including any Wikipedia article with geo coordinates!)
        String wikiDescLower = wiki != null ? wiki.description().toLowerCase() : "";
        boolean wikiIsPlace = wiki != null && (
            wiki.hasCoordinates()
                || wikiDescLower.matches(".*(замок|дворец|крепость|собор|храм|церковь|музей|парк|озеро|гора|город|остров|площадь|улица|мост|башня|кафе|ресторан|бар|отель|достопримечательность|водопад|монумент|памятник|castle|palace|museum|park|landmark|city|building|cathedral|monument|amphitheatre).*")
        );
        boolean looksLikePlace = "place".equalsIgnoreCase(categoryHintSlug)
            || wikiIsPlace
            || cleanQuery.toLowerCase().matches(".*(замок|дворец|крепость|собор|кафе|кофейн|ресторан|бар|музей|парк|театр|отель|улиц|ул\\.|пр-т|проспект|москва|питер|петербург|казань|сочи).*");

        if (looksLikePlace) {
            ctx.append("\nENTITY TYPE HINT: This is a real-world geographic place / landmark (category_slug MUST be \"place\", NOT \"movie\").\n");
            OsmPlace place = searchNominatim(wiki != null ? wiki.title() : cleanQuery);
            if (place == null && wiki != null && !wiki.title().equalsIgnoreCase(cleanQuery)) {
                place = searchNominatim(cleanQuery);
            }
            if (place != null) {
                sources.add("OpenStreetMap");
                ctx.append("OPENSTREETMAP LOCATION:\n");
                ctx.append("Display name: ").append(place.displayName()).append("\n");
                if (!place.city().isBlank()) ctx.append("City: ").append(place.city()).append("\n");
                if (!place.address().isBlank()) ctx.append("Address: ").append(place.address()).append("\n");
                ctx.append("Coordinates: ").append(place.lat()).append(", ").append(place.lon()).append("\n");
                mapUrl = "https://www.openstreetmap.org/?mlat=" + place.lat() + "&mlon=" + place.lon() + "#map=16/" + place.lat() + "/" + place.lon();
                ctx.append("Map URL: ").append(mapUrl).append("\n");
            } else if (wiki != null && wiki.hasCoordinates()) {
                ctx.append("Coordinates: ").append(wiki.lat()).append(", ").append(wiki.lon()).append("\n");
                mapUrl = "https://www.openstreetmap.org/?mlat=" + wiki.lat() + "&mlon=" + wiki.lon() + "#map=15/" + wiki.lat() + "/" + wiki.lon();
                ctx.append("Map URL: ").append(mapUrl).append("\n");
            }
        }

        // 3. Fallback: DuckDuckGo snippets if neither Wikipedia nor OSM matched
        if (ctx.isEmpty()) {
            String ddg = searchWebContext(cleanQuery);
            if (!ddg.isBlank()) {
                sources.add("DuckDuckGo");
                ctx.append(ddg);
            }
        }

        if (ctx.isEmpty() && imageUrl == null) {
            return null;
        }
        return new WebEnrichment(
            truncate(ctx.toString().trim(), 2200),
            imageUrl,
            String.join(" + ", sources),
            mapUrl
        );
    }

    private record WikiSummary(String lang, String title, String description, String extract, String imageUrl, String lat, String lon) {
        boolean hasCoordinates() {
            return lat != null && !lat.isBlank() && lon != null && !lon.isBlank();
        }
    }
    private record OsmPlace(String displayName, String city, String address, String lat, String lon) {}

    private WikiSummary searchWikipedia(String lang, String query, String categoryHintSlug) {
        List<String> queriesToTry = new ArrayList<>();
        if ("movie".equalsIgnoreCase(categoryHintSlug)) {
            queriesToTry.add(query);
            queriesToTry.add(query + ("ru".equals(lang) ? " фильм" : " film"));
        } else if ("knowledge".equalsIgnoreCase(categoryHintSlug)) {
            queriesToTry.add(query);
            queriesToTry.add(query + ("ru".equals(lang) ? " книга" : " book"));
        } else {
            queriesToTry.add(query);
        }

        WikiSummary fallbackNonMatch = null;
        for (String q : queriesToTry) {
            try {
                String searchUrl = "https://" + lang + ".wikipedia.org/w/api.php?action=query&list=search&srsearch="
                    + URLEncoder.encode(q, StandardCharsets.UTF_8) + "&srlimit=4&format=json";
                HttpRequest req = HttpRequest.newBuilder(URI.create(searchUrl))
                    .timeout(Duration.ofSeconds(12))
                    .header("User-Agent", "JustAShelf/1.0 (self-hosted catalog)")
                    .GET()
                    .build();
                HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
                if (resp.statusCode() < 200 || resp.statusCode() >= 300) continue;

                JsonNode hits = objectMapper.readTree(resp.body()).path("query").path("search");
                if (!hits.isArray()) continue;

                for (JsonNode hit : hits) {
                    String title = hit.path("title").asText("");
                    if (title.isBlank()) continue;
                    WikiSummary summary = fetchWikiSummary(lang, title);
                    if (summary == null) continue;

                    // If user explicitly chose "movie", prefer articles whose description looks like a film/series
                    if ("movie".equalsIgnoreCase(categoryHintSlug)) {
                        String d = (summary.description() + " " + summary.extract()).toLowerCase();
                        boolean isMedia = d.matches(".*(фильм|сериал|мультфильм|аниме|кино|film|movie|series|television).*");
                        if (isMedia) return summary;
                        if (fallbackNonMatch == null) fallbackNonMatch = summary;
                    } else {
                        return summary;
                    }
                }
            } catch (Exception e) {
                log.warn("Wikipedia search failed ({}, '{}'): {}", lang, q, e.getMessage());
            }
        }
        return fallbackNonMatch;
    }

    private WikiSummary fetchWikiSummary(String lang, String articleTitle) {
        try {
            String encoded = URLEncoder.encode(articleTitle.replace(' ', '_'), StandardCharsets.UTF_8).replace("+", "%20");
            String url = "https://" + lang + ".wikipedia.org/api/rest_v1/page/summary/" + encoded;
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(12))
                .header("User-Agent", "JustAShelf/1.0 (self-hosted catalog)")
                .GET()
                .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) return null;

            JsonNode root = objectMapper.readTree(resp.body());
            if ("disambiguation".equalsIgnoreCase(root.path("type").asText(""))) {
                return null;
            }
            String title = root.path("title").asText(articleTitle);
            String desc = root.path("description").asText("");
            String extract = root.path("extract").asText("");
            String img = root.path("originalimage").path("source").asText("");
            if (img.isBlank()) img = root.path("thumbnail").path("source").asText("");
            // Skip tiny or SVG placeholder icons
            if (img.toLowerCase().endsWith(".svg") || img.toLowerCase().contains(".svg/")) {
                img = root.path("thumbnail").path("source").asText("");
                if (img.toLowerCase().endsWith(".svg")) img = "";
            }
            JsonNode coords = root.path("coordinates");
            String lat = coords.has("lat") ? coords.path("lat").asText("") : "";
            String lon = coords.has("lon") ? coords.path("lon").asText("") : "";
            return new WikiSummary(lang, title, desc, truncate(extract, 1500), img.isBlank() ? null : img, lat, lon);
        } catch (Exception e) {
            return null;
        }
    }

    public record ImageCandidate(String url, String source) {}

    public List<ImageCandidate> findCandidateImages(String query, String categorySlug, String sourceUrl) {
        List<ImageCandidate> candidates = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();

        // 1. If sourceUrl is a YouTube video, add distinct video frame thumbnails;
        //    otherwise try extracting gallery images directly from the source webpage (e.g. marketplace product photos)
        String ytId = extractYouTubeVideoId(sourceUrl);
        if (ytId != null) {
            for (String frame : List.of("hqdefault.jpg", "1.jpg", "2.jpg", "3.jpg")) {
                String u = "https://i.ytimg.com/vi/" + ytId + "/" + frame;
                if (seen.add(u)) candidates.add(new ImageCandidate(u, "YouTube frame"));
            }
        } else if (sourceUrl != null && !sourceUrl.isBlank()) {
            for (String u : extractGalleryImagesFromPage(sourceUrl)) {
                if (seen.add(u)) candidates.add(new ImageCandidate(u, "Страница товара"));
                if (candidates.size() >= 10) break;
            }
        }

        String cleanQuery = query != null ? query.trim().replaceAll("\\s+", " ") : "";
        if (cleanQuery.length() > 120) cleanQuery = cleanQuery.substring(0, 120);

        if (!cleanQuery.isBlank()) {
            boolean hasCyrillic = cleanQuery.matches(".*[А-Яа-яЁё].*");
            String primaryLang = hasCyrillic ? "ru" : "en";

            // 2. Wikipedia article media-list (primary + linked EN article)
            WikiSummary wiki = searchWikipedia(primaryLang, cleanQuery, categorySlug);
            if (wiki != null) {
                if (wiki.imageUrl() != null && seen.add(wiki.imageUrl())) {
                    candidates.add(new ImageCandidate(wiki.imageUrl(), "Wikipedia (" + wiki.lang() + ")"));
                }
                for (String u : fetchWikiMediaList(wiki.lang(), wiki.title())) {
                    if (seen.add(u)) candidates.add(new ImageCandidate(u, "Wikipedia (" + wiki.lang() + ")"));
                    if (candidates.size() >= 14) break;
                }
                if ("ru".equals(wiki.lang())) {
                    String enTitle = fetchLinkedEnglishWikiTitle(wiki.title());
                    if (enTitle != null) {
                        for (String u : fetchWikiMediaList("en", enTitle)) {
                            if (seen.add(u)) candidates.add(new ImageCandidate(u, "Wikipedia (en)"));
                            if (candidates.size() >= 20) break;
                        }
                    }
                }
            }

            // 3. Openverse open-licensed image search (great for recipes, places, items)
            for (String u : searchOpenverseImages(cleanQuery)) {
                if (seen.add(u)) candidates.add(new ImageCandidate(u, "Openverse"));
                if (candidates.size() >= 28) break;
            }
        }

        return candidates;
    }

    private List<String> fetchWikiMediaList(String lang, String articleTitle) {
        List<String> urls = new ArrayList<>();
        try {
            String encoded = URLEncoder.encode(articleTitle.replace(' ', '_'), StandardCharsets.UTF_8).replace("+", "%20");
            String url = "https://" + lang + ".wikipedia.org/api/rest_v1/page/media-list/" + encoded;
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(8))
                .header("User-Agent", "JustAShelf/1.0 (self-hosted catalog)")
                .GET()
                .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) return urls;

            JsonNode items = objectMapper.readTree(resp.body()).path("items");
            if (!items.isArray()) return urls;
            for (JsonNode item : items) {
                if (!"image".equalsIgnoreCase(item.path("type").asText(""))) continue;
                JsonNode srcset = item.path("srcset");
                if (!srcset.isArray() || srcset.isEmpty()) continue;
                String src = srcset.get(srcset.size() - 1).path("src").asText("");
                if (src.isBlank()) continue;
                String lower = src.toLowerCase();
                if (lower.endsWith(".svg") || lower.contains(".svg/") || lower.contains("commons-logo")
                    || lower.contains("wikiquote") || lower.contains("flag_of_") || lower.contains("icon")) {
                    continue;
                }
                if (src.startsWith("//")) src = "https:" + src;
                urls.add(src);
                if (urls.size() >= 10) break;
            }
        } catch (Exception e) {
            log.debug("Wikipedia media-list failed ({}, '{}'): {}", lang, articleTitle, e.getMessage());
        }
        return urls;
    }

    private String fetchLinkedEnglishWikiTitle(String ruTitle) {
        try {
            String url = "https://ru.wikipedia.org/w/api.php?action=query&prop=langlinks&lllang=en&titles="
                + URLEncoder.encode(ruTitle, StandardCharsets.UTF_8) + "&format=json";
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(6))
                .header("User-Agent", "JustAShelf/1.0 (self-hosted catalog)")
                .GET()
                .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) return null;

            JsonNode pages = objectMapper.readTree(resp.body()).path("query").path("pages");
            var it = pages.elements();
            while (it.hasNext()) {
                JsonNode ll = it.next().path("langlinks");
                if (ll.isArray() && !ll.isEmpty()) {
                    String enTitle = ll.get(0).path("*").asText("");
                    if (!enTitle.isBlank()) return enTitle;
                }
            }
        } catch (Exception ignored) {}
        return null;
    }

    private List<String> searchOpenverseImages(String query) {
        List<String> urls = new ArrayList<>();
        try {
            String url = "https://api.openverse.org/v1/images/?q="
                + URLEncoder.encode(query, StandardCharsets.UTF_8) + "&page_size=10";
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(8))
                .header("User-Agent", "JustAShelf/1.0 (self-hosted catalog)")
                .GET()
                .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) return urls;

            JsonNode results = objectMapper.readTree(resp.body()).path("results");
            if (!results.isArray()) return urls;
            for (JsonNode r : results) {
                String u = r.path("thumbnail").asText("");
                if (u.isBlank()) u = r.path("url").asText("");
                if (!u.isBlank()) urls.add(u);
            }
        } catch (Exception e) {
            log.debug("Openverse search failed for '{}': {}", query, e.getMessage());
        }
        return urls;
    }

    private String fetchLinkedEnglishWikiImage(String ruTitle) {
        try {
            String url = "https://ru.wikipedia.org/w/api.php?action=query&prop=langlinks&lllang=en&titles="
                + URLEncoder.encode(ruTitle, StandardCharsets.UTF_8) + "&format=json";
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(5))
                .header("User-Agent", "JustAShelf/1.0 (self-hosted catalog)")
                .GET()
                .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) return null;

            JsonNode pages = objectMapper.readTree(resp.body()).path("query").path("pages");
            var it = pages.elements();
            while (it.hasNext()) {
                JsonNode ll = it.next().path("langlinks");
                if (ll.isArray() && !ll.isEmpty()) {
                    String enTitle = ll.get(0).path("*").asText("");
                    if (!enTitle.isBlank()) {
                        WikiSummary enSummary = fetchWikiSummary("en", enTitle);
                        if (enSummary != null && enSummary.imageUrl() != null) {
                            return enSummary.imageUrl();
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
        return null;
    }

    private OsmPlace searchNominatim(String query) {
        try {
            String url = "https://nominatim.openstreetmap.org/search?q="
                + URLEncoder.encode(query, StandardCharsets.UTF_8)
                + "&format=json&addressdetails=1&accept-language=ru&limit=1";
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(12))
                .header("User-Agent", "JustAShelf/1.0 (self-hosted catalog)")
                .GET()
                .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) return null;
            JsonNode arr = objectMapper.readTree(resp.body());
            if (!arr.isArray() || arr.isEmpty()) return null;

            JsonNode first = arr.get(0);
            JsonNode addr = first.path("address");
            String city = firstNonBlank(
                addr.path("city").asText(""),
                addr.path("town").asText(""),
                addr.path("village").asText(""),
                addr.path("state").asText("")
            );
            String road = addr.path("road").asText("");
            String house = addr.path("house_number").asText("");
            String shortAddr = (!road.isBlank() ? road + (!house.isBlank() ? ", " + house : "") : "");
            return new OsmPlace(
                first.path("display_name").asText(""),
                city,
                shortAddr,
                first.path("lat").asText(""),
                first.path("lon").asText("")
            );
        } catch (Exception e) {
            return null;
        }
    }

    private String firstNonBlank(String... values) {
        for (String v : values) {
            if (v != null && !v.isBlank()) return v;
        }
        return "";
    }

    public String searchWebContext(String query) {
        if (query == null || query.isBlank()) return "";
        String cleanQuery = query.trim().replaceAll("\\s+", " ");
        if (cleanQuery.length() > 140) cleanQuery = cleanQuery.substring(0, 140);

        List<String> snippets = new ArrayList<>();
        try {
            String url = "https://html.duckduckgo.com/html/?q=" + URLEncoder.encode(cleanQuery, StandardCharsets.UTF_8);
            Document doc = Jsoup.connect(url)
                .userAgent(USER_AGENT)
                .header("Accept-Language", "ru-RU,ru;q=0.9,en-US;q=0.8")
                .timeout(8_000)
                .get();

            Elements results = doc.select(".result");
            for (Element r : results) {
                String t = r.select(".result__a").text().trim();
                String s = r.select(".result__snippet").text().trim();
                if (!t.isBlank() || !s.isBlank()) {
                    snippets.add("- " + t + (s.isBlank() ? "" : ": " + s));
                }
                if (snippets.size() >= 4) break;
            }
        } catch (Exception e) {
            log.debug("Web enrichment search skipped for '{}': {}", cleanQuery, e.getMessage());
        }
        return truncate(String.join("\n", snippets), 1500);
    }

    private String resolveUrl(URI base, String candidate) {
        if (candidate == null || candidate.isBlank()) return "";
        String trimmed = candidate.trim();
        if (trimmed.startsWith("//")) return "https:" + trimmed;
        try {
            return base.resolve(trimmed).toString();
        } catch (Exception e) {
            return trimmed;
        }
    }

    private String extractImageFromJsonLd(JsonNode node) {
        if (node == null || node.isMissingNode() || node.isNull()) return "";
        JsonNode img = node.get("image");
        if (img != null) {
            if (img.isTextual() && !img.asText("").isBlank()) return img.asText("");
            if (img.isArray() && !img.isEmpty()) {
                JsonNode first = img.get(0);
                if (first.isTextual()) return first.asText("");
                String u = first.path("url").asText("");
                if (!u.isBlank()) return u;
            }
            if (img.isObject()) {
                String u = img.path("url").asText("");
                if (!u.isBlank()) return u;
            }
        }
        return "";
    }

    private String extractFirstProductImageFromHtml(Document doc, URI base) {
        // Yandex Market high-res mpic images or standard preload image links
        Matcher m = Pattern.compile("https?://avatars\\.mds\\.yandex\\.net/get-mpic/[^\\s\"'\\\\<>&]+/orig").matcher(doc.html());
        if (m.find()) {
            return m.group(0);
        }
        Element preload = doc.selectFirst("link[rel=preload][as=image][href]");
        if (preload != null) {
            String href = preload.attr("href");
            if (!href.isBlank() && !href.toLowerCase().endsWith(".svg")) {
                return resolveUrl(base, href);
            }
        }
        return "";
    }

    private List<String> extractGalleryImagesFromPage(String rawUrl) {
        List<String> urls = new ArrayList<>();
        Set<String> dedup = new LinkedHashSet<>();
        try {
            URI uri = URI.create(rawUrl.trim());
            if ((!"http".equalsIgnoreCase(uri.getScheme()) && !"https".equalsIgnoreCase(uri.getScheme()))
                || StorageService.isPrivateOrLocalHost(uri.getHost())) {
                return urls;
            }
            Connection conn = Jsoup.connect(uri.toString())
                .userAgent(USER_AGENT)
                .header("Accept-Language", "ru-RU,ru;q=0.9,en-US;q=0.8")
                .timeout(10_000)
                .maxBodySize(6 * 1024 * 1024)
                .followRedirects(true);
            if (properties.getProxy().shouldUseRuProxy(uri.toString())) {
                conn.proxy(properties.getProxy().getRuHost(), properties.getProxy().getRuPort());
            }
            Document doc = conn.get();

            // 1. JSON-LD images
            for (Element script : doc.select("script[type=application/ld+json]")) {
                try {
                    JsonNode ld = objectMapper.readTree(script.data().trim());
                    JsonNode img = ld.get("image");
                    if (img != null) {
                        if (img.isTextual() && dedup.add(resolveUrl(uri, img.asText()))) {
                            urls.add(resolveUrl(uri, img.asText()));
                        } else if (img.isArray()) {
                            for (JsonNode el : img) {
                                String s = el.isTextual() ? el.asText("") : el.path("url").asText("");
                                if (!s.isBlank() && dedup.add(resolveUrl(uri, s))) urls.add(resolveUrl(uri, s));
                            }
                        }
                    }
                } catch (Exception ignored) {}
            }

            // 2. Yandex Market /get-mpic/.../orig gallery photos
            Matcher m = Pattern.compile("https?://avatars\\.mds\\.yandex\\.net/get-mpic/[^\\s\"'\\\\<>&]+/orig").matcher(doc.html());
            while (m.find() && urls.size() < 10) {
                String u = m.group(0);
                if (dedup.add(u)) urls.add(u);
            }
        } catch (Exception e) {
            log.debug("Gallery extraction skipped for {}: {}", rawUrl, e.getMessage());
        }
        return urls;
    }

    private String metaContent(Document doc, String... selectors) {
        for (String sel : selectors) {
            Element el = doc.selectFirst(sel);
            if (el != null) {
                String content = el.attr("content");
                if (content != null && !content.isBlank()) {
                    return content.trim();
                }
            }
        }
        return "";
    }

    private String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max);
    }
}
