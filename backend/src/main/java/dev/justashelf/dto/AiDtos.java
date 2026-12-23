package dev.justashelf.dto;

import java.util.List;
import java.util.Map;

public class AiDtos {
    public record AnalyzeDraftResponse(
        Long categoryId,
        String categorySlug,
        String title,
        String summary,
        String imageUrl,
        String sourceUrl,
        Map<String, Object> metadata,
        List<String> tags,
        String rawInput,
        boolean aiUsed,
        String aiModel,
        String aiNote,
        List<String> pipelineSteps
    ) {}

    public record AiStatusResponse(
        boolean available,
        String baseUrl,
        String model,
        String visionModel,
        boolean webSearchEnabled,
        String message,
        boolean youtubeCookiesConfigured,
        boolean whisperAvailable,
        boolean canManageCookies
    ) {}

    public record CookiesTextRequest(String content) {}

    public record RefreshImageRequest(
        String query,
        String categorySlug,
        String sourceUrl,
        Integer offset
    ) {}

    public record RefreshImageResponse(
        String imageUrl,
        int nextOffset,
        int totalCandidates,
        String source
    ) {}
}
