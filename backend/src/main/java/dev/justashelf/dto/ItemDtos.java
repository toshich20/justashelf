package dev.justashelf.dto;

import dev.justashelf.model.ItemStatus;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.Map;

public class ItemDtos {
    public record ItemRequest(
        @NotNull Long categoryId,
        @NotBlank @Size(max = 255) String title,
        ItemStatus status,
        Boolean isPrivate,
        String summary,
        @Size(max = 512) String imageUrl,
        @Size(max = 1024) String sourceUrl,
        Map<String, Object> metadata,
        List<String> tags,
        String rawInput
    ) {}

    public record StatusPatchRequest(@NotNull ItemStatus status) {}

    public record ItemResponse(
        Long id,
        Long ownerId,
        String ownerUsername,
        String ownerAvatarUrl,
        Long categoryId,
        String categorySlug,
        String categoryName,
        String categoryIcon,
        String categoryColor,
        String title,
        ItemStatus status,
        boolean isPrivate,
        String summary,
        String imageUrl,
        String sourceUrl,
        Map<String, Object> metadata,
        List<String> tags,
        String rawInput,
        Instant createdAt,
        Instant updatedAt
    ) {}
}
