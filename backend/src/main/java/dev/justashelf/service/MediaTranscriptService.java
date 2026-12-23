package dev.justashelf.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.justashelf.config.AppProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermission;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;

@Service
public class MediaTranscriptService {
    private static final Logger log = LoggerFactory.getLogger(MediaTranscriptService.class);

    private final AppProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    public MediaTranscriptService(AppProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(8))
            .build();
    }

    public record TranscriptResult(
        String text,
        String source, // "subtitles", "whisper", "auth_required", "none"
        String note
    ) {}

    public Path getCookiesPath() {
        return Path.of(properties.getMedia().getYoutubeCookiesPath()).toAbsolutePath().normalize();
    }

    public boolean hasYouTubeCookies() {
        try {
            Path p = getCookiesPath();
            return Files.isRegularFile(p) && Files.size(p) > 30;
        } catch (IOException e) {
            return false;
        }
    }

    public void saveYouTubeCookies(byte[] rawBytes) {
        if (rawBytes == null || rawBytes.length < 30) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Файл cookies.txt пустой или слишком короткий");
        }
        if (rawBytes.length > 2 * 1024 * 1024) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Файл cookies.txt слишком большой (макс. 2 МБ)");
        }
        String text = new String(rawBytes, StandardCharsets.UTF_8);
        boolean looksLikeNetscape = text.contains("\t") && (
            text.toLowerCase().contains("youtube.com")
                || text.toLowerCase().contains("google.com")
                || text.contains("Netscape")
        );
        if (!looksLikeNetscape) {
            throw new ResponseStatusException(
                HttpStatus.BAD_REQUEST,
                "Ожидается файл в формате Netscape cookies.txt с куками youtube.com"
            );
        }
        try {
            Path p = getCookiesPath();
            Files.createDirectories(p.getParent());
            Files.write(p, rawBytes, StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING);
            try {
                Files.setPosixFilePermissions(p, Set.of(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE));
            } catch (UnsupportedOperationException ignored) {}
            log.info("YouTube cookies saved ({} bytes)", rawBytes.length);
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Не удалось сохранить cookies.txt: " + e.getMessage());
        }
    }

    public void deleteYouTubeCookies() {
        try {
            Files.deleteIfExists(getCookiesPath());
            log.info("YouTube cookies deleted");
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Не удалось удалить cookies.txt");
        }
    }

    public boolean isWhisperAvailable() {
        String base = trimTrailingSlash(properties.getMedia().getWhisperBaseUrl());
        if (base.isBlank()) return false;
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create(base + "/models"))
                .timeout(Duration.ofSeconds(3))
                .GET()
                .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            return resp.statusCode() >= 200 && resp.statusCode() < 300;
        } catch (Exception e) {
            return false;
        }
    }

    public boolean isSupportedVideoUrl(String url) {
        if (url == null || url.isBlank()) return false;
        String lower = url.toLowerCase();
        return lower.contains("youtube.com/")
            || lower.contains("youtu.be/")
            || lower.contains("tiktok.com/")
            || lower.contains("instagram.com/reel")
            || lower.contains("vk.com/clip")
            || lower.contains("vkvideo.ru/")
            || lower.contains("rutube.ru/");
    }

    public TranscriptResult extractVideoTranscript(String url) {
        if (!isSupportedVideoUrl(url)) {
            return new TranscriptResult("", "none", "");
        }

        Path tempDir = null;
        try {
            tempDir = Files.createTempDirectory("justashelf-yt-");

            // 1. Try YouTube/platform subtitles first (very fast, no audio download needed)
            List<String> subCmd = buildBaseYtDlpCmd();
            subCmd.addAll(List.of(
                "--skip-download",
                "--write-subs",
                "--write-auto-subs",
                "--sub-langs", "ru,ru-orig,en,en-orig",
                "--sub-format", "vtt",
                "-o", "%(id)s.%(ext)s",
                url
            ));
            CmdResult subRes = runProcess(subCmd, tempDir, 35);
            String vttText = readBestVtt(tempDir);
            if (vttText.length() >= 30) {
                log.info("Extracted subtitles via yt-dlp ({} chars) for {}", vttText.length(), url);
                return new TranscriptResult(truncate(vttText, 3500), "subtitles", "Субтитры видео извлечены");
            }

            boolean authNeeded = isAuthError(subRes.output());

            // 2. Fallback: download audio and transcribe with local Faster-Whisper
            if (!authNeeded && isWhisperAvailable()) {
                // Check video duration first so we don't download multi-hour videos
                List<String> durCmd = buildBaseYtDlpCmd();
                durCmd.addAll(List.of("--skip-download", "--print", "duration", url));
                CmdResult durRes = runProcess(durCmd, tempDir, 20);
                double duration = parseDuration(durRes.output());
                int maxDur = properties.getMedia().getMaxAudioDurationSeconds();

                if (duration > maxDur) {
                    return new TranscriptResult("", "none",
                        "Видео длиннее " + (maxDur / 60) + " мин — аудио-транскрибация пропущена");
                }
                if (isAuthError(durRes.output())) {
                    authNeeded = true;
                } else {
                    List<String> audioCmd = buildBaseYtDlpCmd();
                    audioCmd.addAll(List.of(
                        "-f", "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio",
                        "--max-filesize", "20M",
                        "-o", "audio.%(ext)s",
                        url
                    ));
                    CmdResult audioRes = runProcess(audioCmd, tempDir, 60);
                    if (isAuthError(audioRes.output())) {
                        authNeeded = true;
                    } else {
                        Path audioFile = findAudioFile(tempDir);
                        if (audioFile != null) {
                            String transcript = transcribeWithWhisper(audioFile);
                            if (transcript.length() >= 15) {
                                log.info("Transcribed audio via Whisper ({} chars) for {}", transcript.length(), url);
                                return new TranscriptResult(
                                    truncate(transcript, 3500),
                                    "whisper",
                                    "Речь из видео расшифрована через Whisper"
                                );
                            }
                        }
                    }
                }
            }

            if (authNeeded) {
                String msg = hasYouTubeCookies()
                    ? "YouTube cookies устарели — обновите cookies.txt в [YT: auth]"
                    : "Для извлечения речи/субтитров YouTube загрузите cookies.txt в [YT: auth]";
                return new TranscriptResult("", "auth_required", msg);
            }

            return new TranscriptResult("", "none", "");
        } catch (Exception e) {
            log.warn("Transcript extraction failed for {}: {}", url, e.getMessage());
            return new TranscriptResult("", "none", "");
        } finally {
            deleteRecursively(tempDir);
        }
    }

    private List<String> buildBaseYtDlpCmd() {
        List<String> cmd = new ArrayList<>();
        cmd.add("yt-dlp");
        cmd.add("--no-playlist");
        cmd.add("--no-warnings");
        cmd.add("--js-runtimes");
        cmd.add("node");
        if (hasYouTubeCookies()) {
            cmd.add("--cookies");
            cmd.add(getCookiesPath().toString());
        }
        return cmd;
    }

    private String transcribeWithWhisper(Path audioFile) throws Exception {
        String endpoint = trimTrailingSlash(properties.getMedia().getWhisperBaseUrl()) + "/audio/transcriptions";
        String boundary = "----JustAShelfBoundary" + UUID.randomUUID().toString().replace("-", "");
        byte[] fileBytes = Files.readAllBytes(audioFile);
        String filename = audioFile.getFileName().toString();

        ByteArrayOutputStream body = new ByteArrayOutputStream();
        writeFormField(body, boundary, "model", properties.getMedia().getWhisperModel());
        writeFormField(body, boundary, "response_format", "json");

        body.write(("--" + boundary + "\r\n").getBytes(StandardCharsets.UTF_8));
        body.write(("Content-Disposition: form-data; name=\"file\"; filename=\"" + filename + "\"\r\n").getBytes(StandardCharsets.UTF_8));
        body.write("Content-Type: application/octet-stream\r\n\r\n".getBytes(StandardCharsets.UTF_8));
        body.write(fileBytes);
        body.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));

        HttpRequest req = HttpRequest.newBuilder(URI.create(endpoint))
            .timeout(Duration.ofSeconds(90))
            .header("Content-Type", "multipart/form-data; boundary=" + boundary)
            .POST(HttpRequest.BodyPublishers.ofByteArray(body.toByteArray()))
            .build();

        HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            log.warn("Whisper HTTP {}: {}", resp.statusCode(), truncate(resp.body(), 300));
            return "";
        }
        JsonNode root = objectMapper.readTree(resp.body());
        return root.path("text").asText("").trim();
    }

    private void writeFormField(ByteArrayOutputStream out, String boundary, String name, String value) throws IOException {
        out.write(("--" + boundary + "\r\n").getBytes(StandardCharsets.UTF_8));
        out.write(("Content-Disposition: form-data; name=\"" + name + "\"\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        out.write((value + "\r\n").getBytes(StandardCharsets.UTF_8));
    }

    private String readBestVtt(Path dir) throws IOException {
        try (Stream<Path> files = Files.list(dir)) {
            List<Path> vtts = files.filter(p -> p.toString().endsWith(".vtt")).toList();
            if (vtts.isEmpty()) return "";
            Path chosen = vtts.stream()
                .filter(p -> p.getFileName().toString().contains(".ru"))
                .findFirst()
                .orElse(vtts.getFirst());
            String raw = Files.readString(chosen, StandardCharsets.UTF_8);
            return cleanVtt(raw);
        }
    }

    private String cleanVtt(String raw) {
        List<String> lines = new ArrayList<>();
        String prev = "";
        for (String line : raw.split("\\R")) {
            String trimmed = line.trim();
            if (trimmed.isEmpty()
                || trimmed.startsWith("WEBVTT")
                || trimmed.startsWith("Kind:")
                || trimmed.startsWith("Language:")
                || trimmed.startsWith("NOTE")
                || trimmed.contains("-->")) {
                continue;
            }
            // Strip VTT inline tags like <00:00:01.200><c>word</c>
            String cleaned = trimmed.replaceAll("<[^>]+>", "")
                .replace("&nbsp;", " ")
                .replace("&amp;", "&")
                .replaceAll("\\s+", " ")
                .trim();
            if (cleaned.isEmpty() || cleaned.equals(prev)) continue;
            // Avoid rolling-window duplicates where current line starts with previous line
            if (!prev.isEmpty() && cleaned.startsWith(prev) && !lines.isEmpty()) {
                lines.set(lines.size() - 1, cleaned);
            } else if (!prev.isEmpty() && prev.endsWith(cleaned)) {
                continue;
            } else {
                lines.add(cleaned);
            }
            prev = cleaned;
        }
        return String.join(" ", lines).replaceAll("\\s+", " ").trim();
    }

    private Path findAudioFile(Path dir) throws IOException {
        try (Stream<Path> files = Files.list(dir)) {
            return files
                .filter(Files::isRegularFile)
                .filter(p -> p.getFileName().toString().startsWith("audio.") && !p.toString().endsWith(".part"))
                .findFirst()
                .orElse(null);
        }
    }

    private double parseDuration(String output) {
        if (output == null) return 0;
        for (String line : output.split("\\R")) {
            try {
                return Double.parseDouble(line.trim());
            } catch (NumberFormatException ignored) {}
        }
        return 0;
    }

    private boolean isAuthError(String output) {
        if (output == null) return false;
        String l = output.toLowerCase();
        return l.contains("sign in to confirm")
            || l.contains("login_required")
            || l.contains("cookies-from-browser")
            || l.contains("not a bot");
    }

    private record CmdResult(int exitCode, String output) {}

    private CmdResult runProcess(List<String> cmd, Path workDir, int timeoutSeconds) throws Exception {
        ProcessBuilder pb = new ProcessBuilder(cmd);
        pb.directory(workDir.toFile());
        pb.redirectErrorStream(true);
        Process p = pb.start();
        String output = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        boolean finished = p.waitFor(timeoutSeconds, TimeUnit.SECONDS);
        if (!finished) {
            p.destroyForcibly();
            return new CmdResult(-1, "timeout");
        }
        return new CmdResult(p.exitValue(), output);
    }

    private void deleteRecursively(Path dir) {
        if (dir == null) return;
        try (Stream<Path> walk = Files.walk(dir)) {
            walk.sorted(Comparator.reverseOrder()).forEach(p -> {
                try { Files.deleteIfExists(p); } catch (IOException ignored) {}
            });
        } catch (IOException ignored) {}
    }

    private String trimTrailingSlash(String s) {
        if (s == null) return "";
        return s.endsWith("/") ? s.substring(0, s.length() - 1) : s;
    }

    private String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max);
    }
}
