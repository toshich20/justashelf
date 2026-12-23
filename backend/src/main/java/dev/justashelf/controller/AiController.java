package dev.justashelf.controller;

import dev.justashelf.dto.AiDtos.*;
import dev.justashelf.security.CurrentUser;
import dev.justashelf.service.AiPipelineService;
import dev.justashelf.service.MediaTranscriptService;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.util.Map;

@RestController
@RequestMapping("/api/ai")
public class AiController {
    private final AiPipelineService aiPipelineService;
    private final MediaTranscriptService mediaTranscriptService;

    public AiController(AiPipelineService aiPipelineService, MediaTranscriptService mediaTranscriptService) {
        this.aiPipelineService = aiPipelineService;
        this.mediaTranscriptService = mediaTranscriptService;
    }

    @GetMapping("/status")
    public AiStatusResponse status(@AuthenticationPrincipal CurrentUser user) {
        return aiPipelineService.getStatus(user != null ? user.id() : null);
    }

    @PostMapping(value = "/analyze", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public AnalyzeDraftResponse analyze(
        @AuthenticationPrincipal CurrentUser user,
        @RequestParam(value = "text", required = false) String text,
        @RequestParam(value = "url", required = false) String url,
        @RequestPart(value = "image", required = false) MultipartFile image,
        @RequestParam(value = "categoryId", required = false) Long preferredCategoryId
    ) {
        return aiPipelineService.analyze(user.id(), text, url, image, preferredCategoryId);
    }

    @PostMapping(value = "/refresh-image", consumes = MediaType.APPLICATION_JSON_VALUE)
    public RefreshImageResponse refreshImage(@RequestBody RefreshImageRequest req) {
        return aiPipelineService.refreshImage(req);
    }

    @PostMapping(value = "/youtube-cookies", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> uploadCookiesFile(
        @AuthenticationPrincipal CurrentUser user,
        @RequestPart("file") MultipartFile file
    ) throws Exception {
        ensureOwner(user);
        mediaTranscriptService.saveYouTubeCookies(file.getBytes());
        return Map.of("configured", true);
    }

    @PostMapping(value = "/youtube-cookies/text", consumes = MediaType.APPLICATION_JSON_VALUE)
    public Map<String, Object> uploadCookiesText(
        @AuthenticationPrincipal CurrentUser user,
        @RequestBody CookiesTextRequest req
    ) {
        ensureOwner(user);
        if (req == null || req.content() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Пустой текст cookies");
        }
        mediaTranscriptService.saveYouTubeCookies(req.content().getBytes(StandardCharsets.UTF_8));
        return Map.of("configured", true);
    }

    @DeleteMapping("/youtube-cookies")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteCookies(@AuthenticationPrincipal CurrentUser user) {
        ensureOwner(user);
        mediaTranscriptService.deleteYouTubeCookies();
    }

    private void ensureOwner(CurrentUser user) {
        if (user == null || !aiPipelineService.isServerOwner(user.id())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Управлять YouTube cookies может только владелец сервера");
        }
    }
}
