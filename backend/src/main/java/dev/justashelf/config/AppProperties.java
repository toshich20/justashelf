package dev.justashelf.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.net.URI;
import java.util.Arrays;
import java.util.List;

@ConfigurationProperties(prefix = "app")
public class AppProperties {
    private Jwt jwt = new Jwt();
    private Storage storage = new Storage();
    private Ai ai = new Ai();
    private Media media = new Media();
    private Proxy proxy = new Proxy();
    private Telegram telegram = new Telegram();

    public Jwt getJwt() { return jwt; }
    public void setJwt(Jwt jwt) { this.jwt = jwt; }

    public Storage getStorage() { return storage; }
    public void setStorage(Storage storage) { this.storage = storage; }

    public Ai getAi() { return ai; }
    public void setAi(Ai ai) { this.ai = ai; }

    public Media getMedia() { return media; }
    public void setMedia(Media media) { this.media = media; }

    public Proxy getProxy() { return proxy; }
    public void setProxy(Proxy proxy) { this.proxy = proxy; }

    public Telegram getTelegram() { return telegram; }
    public void setTelegram(Telegram telegram) { this.telegram = telegram; }

    public static class Jwt {
        private String secret;
        private long expirationMs = 2592000000L;

        public String getSecret() { return secret; }
        public void setSecret(String secret) { this.secret = secret; }

        public long getExpirationMs() { return expirationMs; }
        public void setExpirationMs(long expirationMs) { this.expirationMs = expirationMs; }
    }

    public static class Storage {
        private String uploadDir = "/app/uploads";
        private boolean orphanCleanupEnabled = true;
        private String orphanCleanupCron = "0 0 15 * * *";
        private String orphanCleanupZone = "Europe/Moscow";

        public String getUploadDir() { return uploadDir; }
        public void setUploadDir(String uploadDir) { this.uploadDir = uploadDir; }

        public boolean isOrphanCleanupEnabled() { return orphanCleanupEnabled; }
        public void setOrphanCleanupEnabled(boolean orphanCleanupEnabled) { this.orphanCleanupEnabled = orphanCleanupEnabled; }

        public String getOrphanCleanupCron() { return orphanCleanupCron; }
        public void setOrphanCleanupCron(String orphanCleanupCron) { this.orphanCleanupCron = orphanCleanupCron; }

        public String getOrphanCleanupZone() { return orphanCleanupZone; }
        public void setOrphanCleanupZone(String orphanCleanupZone) { this.orphanCleanupZone = orphanCleanupZone; }
    }

    public static class Ai {
        private String baseUrl = "http://ollama:11434/v1";
        private String apiKey = "ollama";
        private String model = "gemma3:4b";
        private String visionModel = "gemma3:4b";
        private int timeoutSeconds = 150;
        private boolean webSearchEnabled = true;

        private boolean cloudEnabled = false;
        private String cloudBaseUrl = "https://generativelanguage.googleapis.com/v1beta/openai";
        private String cloudApiKey = "";
        private String cloudModels = "gemini-3.5-flash-lite,gemini-3.1-flash-lite";
        private int cloudTimeoutSeconds = 35;
        private int cloudCooldownMinutes = 20;

        public String getBaseUrl() { return baseUrl; }
        public void setBaseUrl(String baseUrl) { this.baseUrl = baseUrl; }

        public String getApiKey() { return apiKey; }
        public void setApiKey(String apiKey) { this.apiKey = apiKey; }

        public String getModel() { return model; }
        public void setModel(String model) { this.model = model; }

        public String getVisionModel() { return visionModel; }
        public void setVisionModel(String visionModel) { this.visionModel = visionModel; }

        public int getTimeoutSeconds() { return timeoutSeconds; }
        public void setTimeoutSeconds(int timeoutSeconds) { this.timeoutSeconds = timeoutSeconds; }

        public boolean isWebSearchEnabled() { return webSearchEnabled; }
        public void setWebSearchEnabled(boolean webSearchEnabled) { this.webSearchEnabled = webSearchEnabled; }

        public boolean isCloudEnabled() { return cloudEnabled; }
        public void setCloudEnabled(boolean cloudEnabled) { this.cloudEnabled = cloudEnabled; }

        public String getCloudBaseUrl() { return cloudBaseUrl; }
        public void setCloudBaseUrl(String cloudBaseUrl) { this.cloudBaseUrl = cloudBaseUrl; }

        public String getCloudApiKey() { return cloudApiKey; }
        public void setCloudApiKey(String cloudApiKey) { this.cloudApiKey = cloudApiKey; }

        public String getCloudModels() { return cloudModels; }
        public void setCloudModels(String cloudModels) { this.cloudModels = cloudModels; }

        public int getCloudTimeoutSeconds() { return cloudTimeoutSeconds; }
        public void setCloudTimeoutSeconds(int cloudTimeoutSeconds) { this.cloudTimeoutSeconds = cloudTimeoutSeconds; }

        public int getCloudCooldownMinutes() { return cloudCooldownMinutes; }
        public void setCloudCooldownMinutes(int cloudCooldownMinutes) { this.cloudCooldownMinutes = cloudCooldownMinutes; }

        public List<String> getCloudModelList() {
            if (cloudModels == null || cloudModels.isBlank()) return List.of();
            return Arrays.stream(cloudModels.split("[,;\\s]+"))
                .map(String::trim)
                .filter(s -> !s.isBlank())
                .toList();
        }

        public boolean isCloudConfigured() {
            return cloudEnabled
                && cloudApiKey != null && !cloudApiKey.isBlank()
                && cloudBaseUrl != null && !cloudBaseUrl.isBlank()
                && !getCloudModelList().isEmpty();
        }
    }

    public static class Media {
        private String youtubeCookiesPath = "/app/config/youtube-cookies.txt";
        private String whisperBaseUrl = "http://172.30.0.10:8000/v1";
        private String whisperModel = "Systran/faster-whisper-small";
        private int maxAudioDurationSeconds = 600;

        public String getYoutubeCookiesPath() { return youtubeCookiesPath; }
        public void setYoutubeCookiesPath(String youtubeCookiesPath) { this.youtubeCookiesPath = youtubeCookiesPath; }

        public String getWhisperBaseUrl() { return whisperBaseUrl; }
        public void setWhisperBaseUrl(String whisperBaseUrl) { this.whisperBaseUrl = whisperBaseUrl; }

        public String getWhisperModel() { return whisperModel; }
        public void setWhisperModel(String whisperModel) { this.whisperModel = whisperModel; }

        public int getMaxAudioDurationSeconds() { return maxAudioDurationSeconds; }
        public void setMaxAudioDurationSeconds(int maxAudioDurationSeconds) { this.maxAudioDurationSeconds = maxAudioDurationSeconds; }
    }

    public static class Proxy {
        public static final List<String> DEFAULT_RU_DOMAINS = List.of(
            "market.yandex.ru", "yandex.ru", "ya.ru", "avatars.mds.yandex.net", "yastatic.net",
            "ozon.ru", "ozone.ru", "wildberries.ru", "wb.ru", "wbbasket.ru", "wbstatic.net",
            "dns-shop.ru", "mvideo.ru", "eldorado.ru", "citilink.ru",
            "megamarket.ru", "sbermegamarket.ru", "avito.ru", "avito.st",
            "lamoda.ru", "detmir.ru", "goldapple.ru", "sportmaster.ru", "vseinstrumenti.ru",
            "2gis.ru", "kinopoisk.ru", "afisha.ru", "kudago.com", "vk.com", "dzen.ru",
            "sima-land.ru", "lemanapro.ru", "leroymerlin.ru", "petrovich.ru",
            "vkusvill.ru", "samokat.ru", "perekrestok.ru", "lenta.com", "kuper.ru"
        );

        private String ruHost = "172.30.0.52";
        private int ruPort = 8888;
        private String ruDomains = "";

        public String getRuHost() { return ruHost; }
        public void setRuHost(String ruHost) { this.ruHost = ruHost; }

        public int getRuPort() { return ruPort; }
        public void setRuPort(int ruPort) { this.ruPort = ruPort; }

        public String getRuDomains() { return ruDomains; }
        public void setRuDomains(String ruDomains) { this.ruDomains = ruDomains; }

        public boolean isRuProxyEnabled() {
            return ruHost != null && !ruHost.isBlank() && ruPort > 0;
        }

        public List<String> getEffectiveRuDomains() {
            if (ruDomains == null || ruDomains.isBlank()) {
                return DEFAULT_RU_DOMAINS;
            }
            return Arrays.stream(ruDomains.split("[,;\\s]+"))
                .map(s -> s.trim().toLowerCase())
                .filter(s -> !s.isBlank())
                .toList();
        }

        public boolean shouldUseRuProxy(String rawUrl) {
            if (!isRuProxyEnabled() || rawUrl == null || rawUrl.isBlank()) return false;
            try {
                String host = URI.create(rawUrl.trim()).getHost();
                if (host == null || host.isBlank()) return false;
                String lower = host.toLowerCase();
                for (String domain : getEffectiveRuDomains()) {
                    if (lower.equals(domain) || lower.endsWith("." + domain)) {
                        return true;
                    }
                }
            } catch (Exception ignored) {}
            return false;
        }
    }

    public static class Telegram {
        private String botToken = "";
        private String botUsername = "";
        private String publicUrl = "https://justashelf.tohaserver.com";

        public String getBotToken() { return botToken; }
        public void setBotToken(String botToken) { this.botToken = botToken; }

        public String getBotUsername() { return botUsername; }
        public void setBotUsername(String botUsername) { this.botUsername = botUsername; }

        public String getPublicUrl() { return publicUrl; }
        public void setPublicUrl(String publicUrl) { this.publicUrl = publicUrl; }

        public boolean isEnabled() {
            return botToken != null && !botToken.isBlank();
        }
    }
}
