package dev.justashelf.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.Instant;

public class AuthDtos {
    public record RegisterRequest(
        @NotBlank
        @Size(min = 3, max = 32, message = "Логин от 3 до 32 символов")
        @Pattern(regexp = "^[a-zA-Z0-9_.-]+$", message = "Только латиница, цифры и _.-")
        String username,
        @Size(max = 100)
        String displayName,
        @NotBlank
        @Size(min = 6, max = 128, message = "Пароль минимум 6 символов")
        String password
    ) {}

    public record LoginRequest(
        @NotBlank String username,
        @NotBlank String password
    ) {}

    public record UpdateThemeRequest(
        @NotBlank
        @Pattern(regexp = "^(tui|modern)$", message = "Недопустимая тема оформления")
        String theme
    ) {}

    public record UserProfile(
        Long id,
        String username,
        String displayName,
        String avatarUrl,
        String theme,
        Instant createdAt,
        boolean isAdmin
    ) {}

    public record AuthResponse(
        String token,
        UserProfile user
    ) {}
}
