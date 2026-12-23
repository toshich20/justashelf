package dev.justashelf.service;

import dev.justashelf.config.AppProperties;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ProxySelector;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;

@Service
public class StorageService {
    private static final Logger log = LoggerFactory.getLogger(StorageService.class);
    private static final long MAX_REMOTE_IMAGE_BYTES = 10L * 1024 * 1024;
    private static final Map<String, String> MIME_TO_EXT = Map.of(
        "image/jpeg", ".jpg",
        "image/jpg", ".jpg",
        "image/png", ".png",
        "image/webp", ".webp",
        "image/gif", ".gif",
        "image/avif", ".avif"
    );

    private final Path uploadRoot;
    private final AppProperties properties;
    private final HttpClient httpClient;
    private final HttpClient ruProxyHttpClient;

    public StorageService(AppProperties properties) {
        this.properties = properties;
        this.uploadRoot = Path.of(properties.getStorage().getUploadDir()).toAbsolutePath().normalize();
        this.httpClient = HttpClient.newBuilder()
            .followRedirects(HttpClient.Redirect.NORMAL)
            .connectTimeout(Duration.ofSeconds(8))
            .build();
        this.ruProxyHttpClient = properties.getProxy().isRuProxyEnabled()
            ? HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NORMAL)
                .connectTimeout(Duration.ofSeconds(8))
                .proxy(ProxySelector.of(new InetSocketAddress(
                    properties.getProxy().getRuHost(),
                    properties.getProxy().getRuPort()
                )))
                .build()
            : this.httpClient;
    }

    @PostConstruct
    void init() throws IOException {
        Files.createDirectories(uploadRoot);
    }

    public StoredImage saveUploadedImage(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Файл пустой");
        }
        String contentType = file.getContentType() != null ? file.getContentType().toLowerCase() : "";
        String ext = MIME_TO_EXT.get(contentType);
        if (ext == null) {
            String orig = file.getOriginalFilename() != null ? file.getOriginalFilename().toLowerCase() : "";
            if (orig.endsWith(".png")) { ext = ".png"; contentType = "image/png"; }
            else if (orig.endsWith(".jpg") || orig.endsWith(".jpeg")) { ext = ".jpg"; contentType = "image/jpeg"; }
            else if (orig.endsWith(".webp")) { ext = ".webp"; contentType = "image/webp"; }
            else if (orig.endsWith(".gif")) { ext = ".gif"; contentType = "image/gif"; }
            else {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Поддерживаются только изображения (PNG, JPG, WEBP, GIF)");
            }
        }
        try {
            byte[] bytes = file.getBytes();
            String filename = UUID.randomUUID() + ext;
            Files.write(uploadRoot.resolve(filename), bytes);
            return new StoredImage("/uploads/" + filename, contentType, bytes);
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Не удалось сохранить изображение");
        }
    }

    public String saveBytes(byte[] bytes, String ext) throws IOException {
        if (bytes == null || bytes.length == 0) {
            throw new IOException("Empty media payload");
        }
        String cleanExt = (ext != null && ext.startsWith(".")) ? ext.toLowerCase() : "." + (ext != null ? ext.toLowerCase() : "bin");
        String filename = UUID.randomUUID() + cleanExt;
        Files.write(uploadRoot.resolve(filename), bytes);
        return "/uploads/" + filename;
    }

    public String downloadRemoteImage(String imageUrl) {
        if (imageUrl == null || imageUrl.isBlank()) return null;
        try {
            URI uri = URI.create(imageUrl.trim());
            if (!"http".equalsIgnoreCase(uri.getScheme()) && !"https".equalsIgnoreCase(uri.getScheme())) {
                return null;
            }
            if (isPrivateOrLocalHost(uri.getHost())) {
                return null;
            }
            HttpRequest request = HttpRequest.newBuilder(uri)
                .timeout(Duration.ofSeconds(12))
                .header("User-Agent", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36")
                .GET()
                .build();
            HttpClient client = properties.getProxy().shouldUseRuProxy(imageUrl) ? ruProxyHttpClient : httpClient;
            HttpResponse<byte[]> response = client.send(request, HttpResponse.BodyHandlers.ofByteArray());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                return null;
            }
            byte[] body = response.body();
            if (body == null || body.length == 0 || body.length > MAX_REMOTE_IMAGE_BYTES) {
                return null;
            }
            String contentType = response.headers().firstValue("content-type").orElse("").toLowerCase();
            int semi = contentType.indexOf(';');
            if (semi > 0) contentType = contentType.substring(0, semi).trim();
            String ext = MIME_TO_EXT.get(contentType);
            if (ext == null) {
                String path = uri.getPath() != null ? uri.getPath().toLowerCase() : "";
                if (path.endsWith(".png")) ext = ".png";
                else if (path.endsWith(".webp")) ext = ".webp";
                else if (path.endsWith(".gif")) ext = ".gif";
                else if (path.endsWith(".jpg") || path.endsWith(".jpeg")) ext = ".jpg";
                else return null;
            }
            String filename = UUID.randomUUID() + ext;
            Files.write(uploadRoot.resolve(filename), body);
            return "/uploads/" + filename;
        } catch (Exception e) {
            log.debug("Could not download remote image {}: {}", imageUrl, e.getMessage());
            return null;
        }
    }

    public static boolean isPrivateOrLocalHost(String host) {
        if (host == null || host.isBlank()) return true;
        String lower = host.toLowerCase();
        if (lower.equals("localhost") || lower.endsWith(".local") || lower.endsWith(".internal")) return true;
        try {
            InetAddress addr = InetAddress.getByName(host);
            return addr.isAnyLocalAddress()
                || addr.isLoopbackAddress()
                || addr.isLinkLocalAddress()
                || addr.isSiteLocalAddress();
        } catch (Exception e) {
            return true;
        }
    }

    public record StoredImage(String url, String mimeType, byte[] bytes) {}
}
