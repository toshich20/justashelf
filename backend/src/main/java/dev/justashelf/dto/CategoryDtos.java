package dev.justashelf.dto;

import dev.justashelf.model.FieldDefinition;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;

public class CategoryDtos {
    public record CategoryRequest(
        @NotBlank
        @Size(min = 2, max = 64)
        @Pattern(regexp = "^[a-z0-9_-]+$", message = "Slug: только строчные латинские буквы, цифры, _ и -")
        String slug,
        @NotBlank @Size(max = 100) String name,
        @Size(max = 16) String icon,
        @Size(max = 32) String accentColor,
        @Size(max = 500) String description,
        List<FieldDefinition> fieldSchema
    ) {}

    public record CategoryResponse(
        Long id,
        String slug,
        String name,
        String icon,
        String accentColor,
        String description,
        List<FieldDefinition> fieldSchema,
        boolean isSystem,
        Long itemCount,
        Instant createdAt
    ) {}
}
