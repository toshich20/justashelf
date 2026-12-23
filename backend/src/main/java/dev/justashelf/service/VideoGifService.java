package dev.justashelf.service;

import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;

@Service
public class VideoGifService {
    private static final Logger log = LoggerFactory.getLogger(VideoGifService.class);

    public static final int MAX_CLIP_SECONDS = 15;
    private static final long MAX_DOWNLOAD_BYTES = 50L * 1024 * 1024;
    private static final long SOFT_MAX_GIF_BYTES = 8L * 1024 * 1024;
    private static final long FFMPEG_TIMEOUT_SECONDS = 60;
    private static final String USER_AGENT =
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    private final StorageService storageService;
    private final HttpClient httpClient;

    public VideoGifService(StorageService storageService) {
        this.storageService = storageService;
        this.httpClient = HttpClient.newBuilder()
            .followRedirects(HttpClient.Redirect.NORMAL)
            .connectTimeout(Duration.ofSeconds(10))
            .build();
    }

    public record GifCoverResult(String gifUrl, byte[] keyframeJpeg, long gifSizeBytes) {}

    public GifCoverResult convertVideoBytesToGif(byte[] videoBytes, String extHint, boolean extractKeyframe) {
        if (videoBytes == null || videoBytes.length == 0) return null;
        Path tmpDir = null;
        try {
            tmpDir = Files.createTempDirectory("justashelf-gif-");
            String ext = normalizeVideoExt(extHint);
            Path input = tmpDir.resolve("input" + ext);
            Files.write(input, videoBytes);
            return convertVideoFileToGif(tmpDir, input, extractKeyframe);
        } catch (Exception e) {
            log.warn("Failed to convert video bytes to GIF: {}", e.getMessage());
            return null;
        } finally {
            deleteRecursively(tmpDir);
        }
    }

    public GifCoverResult convertRemoteVideoUrlToGif(String videoUrl, boolean extractKeyframe) {
        if (videoUrl == null || videoUrl.isBlank()) return null;
        Path tmpDir = null;
        try {
            URI uri = URI.create(videoUrl.trim());
            if (!"http".equalsIgnoreCase(uri.getScheme()) && !"https".equalsIgnoreCase(uri.getScheme())) {
                return null;
            }
            if (StorageService.isPrivateOrLocalHost(uri.getHost())) {
                return null;
            }

            tmpDir = Files.createTempDirectory("justashelf-gif-");
            Path input = tmpDir.resolve("input.mp4");

            HttpRequest req = HttpRequest.newBuilder(uri)
                .timeout(Duration.ofSeconds(45))
                .header("User-Agent", USER_AGENT)
                .GET()
                .build();
            HttpResponse<InputStream> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofInputStream());
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                log.debug("Remote video HTTP {} for {}", resp.statusCode(), videoUrl);
                return null;
            }

            long total = 0;
            try (InputStream in = resp.body(); OutputStream out = Files.newOutputStream(input)) {
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) != -1) {
                    total += n;
                    if (total > MAX_DOWNLOAD_BYTES) {
                        log.warn("Remote video exceeded {} MB limit: {}", MAX_DOWNLOAD_BYTES / (1024 * 1024), videoUrl);
                        return null;
                    }
                    out.write(buf, 0, n);
                }
            }
            if (total == 0) return null;

            return convertVideoFileToGif(tmpDir, input, extractKeyframe);
        } catch (Exception e) {
            log.warn("Failed to download/convert remote video {}: {}", videoUrl, e.getMessage());
            return null;
        } finally {
            deleteRecursively(tmpDir);
        }
    }

    public String extractTelegramEmbedVideoUrl(String telegramPostUrl) {
        if (telegramPostUrl == null || telegramPostUrl.isBlank()) return null;
        try {
            String clean = telegramPostUrl.trim().split("\\?")[0];
            String embedUrl = clean + "?embed=1";
            Document doc = Jsoup.connect(embedUrl)
                .userAgent(USER_AGENT)
                .timeout(12_000)
                .followRedirects(true)
                .get();
            Element video = doc.selectFirst("video[src], video source[src]");
            if (video != null) {
                String src = video.absUrl("src");
                if (src.isBlank()) src = video.attr("src");
                if (src != null && src.startsWith("http")) {
                    return src;
                }
            }
        } catch (Exception e) {
            log.debug("Could not extract Telegram embed video URL for {}: {}", telegramPostUrl, e.getMessage());
        }
        return null;
    }

    public boolean looksLikeVideoUrl(String url) {
        if (url == null || url.isBlank()) return false;
        String lower = url.toLowerCase();
        int q = lower.indexOf('?');
        String path = q > 0 ? lower.substring(0, q) : lower;
        return path.endsWith(".mp4") || path.endsWith(".webm") || path.endsWith(".mov") || path.endsWith(".m4v");
    }

    private GifCoverResult convertVideoFileToGif(Path tmpDir, Path inputVideo, boolean extractKeyframe) throws Exception {
        Path outputGif = tmpDir.resolve("cover.gif");
        boolean ok = runFfmpegGif(inputVideo, outputGif, 480, 10, 128);
        if (!ok || !Files.isRegularFile(outputGif) || Files.size(outputGif) == 0) {
            return null;
        }

        // If GIF turned out too heavy (> 8 MB), re-encode more compactly so UI & Telegram stay snappy
        if (Files.size(outputGif) > SOFT_MAX_GIF_BYTES) {
            Path compactGif = tmpDir.resolve("cover-compact.gif");
            if (runFfmpegGif(inputVideo, compactGif, 360, 8, 96)
                && Files.isRegularFile(compactGif)
                && Files.size(compactGif) > 0
                && Files.size(compactGif) < Files.size(outputGif)) {
                outputGif = compactGif;
            }
        }

        byte[] gifBytes = Files.readAllBytes(outputGif);
        String storedUrl = storageService.saveBytes(gifBytes, ".gif");

        byte[] keyframeJpeg = null;
        if (extractKeyframe) {
            keyframeJpeg = extractKeyframeJpeg(tmpDir, inputVideo);
        }

        log.info("Converted video to {}-sec max GIF cover: {} ({} KB)",
            MAX_CLIP_SECONDS, storedUrl, gifBytes.length / 1024);
        return new GifCoverResult(storedUrl, keyframeJpeg, gifBytes.length);
    }

    private boolean runFfmpegGif(Path input, Path output, int maxWidth, int fps, int maxColors) {
        String filter = String.format(
            "fps=%d,scale='min(%d,iw)':-2:flags=lanczos,split[s0][s1];"
                + "[s0]palettegen=max_colors=%d:stats_mode=diff[p];"
                + "[s1][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle",
            fps, maxWidth, maxColors
        );
        List<String> cmd = List.of(
            "ffmpeg", "-y", "-v", "error",
            "-i", input.toString(),
            "-t", String.valueOf(MAX_CLIP_SECONDS),
            "-vf", filter,
            "-loop", "0",
            output.toString()
        );
        return runCommand(cmd, FFMPEG_TIMEOUT_SECONDS);
    }

    private byte[] extractKeyframeJpeg(Path tmpDir, Path inputVideo) {
        Path frame = tmpDir.resolve("keyframe.jpg");
        // Try at 1s first (avoids black fade-in frames), fallback to 0s for very short clips
        if (!runCommand(List.of(
            "ffmpeg", "-y", "-v", "error",
            "-ss", "1", "-i", inputVideo.toString(),
            "-vframes", "1", "-vf", "scale='min(960,iw)':-2", "-q:v", "3",
            frame.toString()
        ), 15) || !Files.isRegularFile(frame)) {
            runCommand(List.of(
                "ffmpeg", "-y", "-v", "error",
                "-i", inputVideo.toString(),
                "-vframes", "1", "-vf", "scale='min(960,iw)':-2", "-q:v", "3",
                frame.toString()
            ), 15);
        }
        try {
            if (Files.isRegularFile(frame) && Files.size(frame) > 0) {
                return Files.readAllBytes(frame);
            }
        } catch (IOException ignored) {}
        return null;
    }

    private boolean runCommand(List<String> cmd, long timeoutSec) {
        Process proc = null;
        try {
            ProcessBuilder pb = new ProcessBuilder(cmd);
            pb.redirectErrorStream(true);
            proc = pb.start();
            String output = new String(proc.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            boolean finished = proc.waitFor(timeoutSec, TimeUnit.SECONDS);
            if (!finished) {
                proc.destroyForcibly();
                log.warn("ffmpeg timed out after {}s", timeoutSec);
                return false;
            }
            if (proc.exitValue() != 0) {
                log.warn("ffmpeg exited with {}: {}", proc.exitValue(), output.trim());
                return false;
            }
            return true;
        } catch (Exception e) {
            if (proc != null) proc.destroyForcibly();
            log.warn("ffmpeg invocation failed: {}", e.getMessage());
            return false;
        }
    }

    private static String normalizeVideoExt(String hint) {
        if (hint == null || hint.isBlank()) return ".mp4";
        String lower = hint.toLowerCase();
        if (lower.endsWith(".webm") || lower.contains("webm")) return ".webm";
        if (lower.endsWith(".mov") || lower.contains("quicktime")) return ".mov";
        if (lower.endsWith(".mkv") || lower.contains("matroska")) return ".mkv";
        if (lower.endsWith(".gif") || lower.contains("gif")) return ".gif";
        return ".mp4";
    }

    private static void deleteRecursively(Path dir) {
        if (dir == null || !Files.exists(dir)) return;
        try (Stream<Path> walk = Files.walk(dir)) {
            walk.sorted(Comparator.reverseOrder()).forEach(p -> {
                try { Files.deleteIfExists(p); } catch (IOException ignored) {}
            });
        } catch (IOException ignored) {}
    }
}
