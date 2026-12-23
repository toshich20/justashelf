package dev.justashelf.dto;

import java.time.Instant;

public class TelegramDtos {
    public record TelegramStatusResponse(
        boolean botConfigured,
        String botUsername,
        boolean linked,
        Long telegramUserId,
        String telegramUsername,
        Instant linkedAt
    ) {}

    public record TelegramCodeResponse(
        String code,
        Instant expiresAt,
        int expiresInSeconds,
        boolean alreadyLinked,
        String botUsername
    ) {}
}
