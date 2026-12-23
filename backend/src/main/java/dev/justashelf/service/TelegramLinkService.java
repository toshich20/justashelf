package dev.justashelf.service;

import dev.justashelf.config.AppProperties;
import dev.justashelf.dto.TelegramDtos.*;
import dev.justashelf.model.TelegramLink;
import dev.justashelf.model.TelegramLinkCode;
import dev.justashelf.model.User;
import dev.justashelf.repository.TelegramLinkCodeRepository;
import dev.justashelf.repository.TelegramLinkRepository;
import dev.justashelf.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

@Service
public class TelegramLinkService {
    private static final Logger log = LoggerFactory.getLogger(TelegramLinkService.class);
    private static final String CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int CODE_LENGTH = 6;
    private static final Duration CODE_TTL = Duration.ofMinutes(15);

    private final SecureRandom random = new SecureRandom();
    private final TelegramLinkRepository linkRepository;
    private final TelegramLinkCodeRepository codeRepository;
    private final UserRepository userRepository;
    private final AppProperties properties;

    public TelegramLinkService(
        TelegramLinkRepository linkRepository,
        TelegramLinkCodeRepository codeRepository,
        UserRepository userRepository,
        AppProperties properties
    ) {
        this.linkRepository = linkRepository;
        this.codeRepository = codeRepository;
        this.userRepository = userRepository;
        this.properties = properties;
    }

    public record LinkConsumptionResult(
        boolean success,
        String message,
        String codeUsed,
        String shelfUsername,
        String shelfDisplayName,
        Long replacedChatId
    ) {}

    public TelegramStatusResponse getStatus(Long userId, String resolvedBotUsername) {
        Optional<TelegramLink> linkOpt = linkRepository.findByUserId(userId);
        String botUser = (resolvedBotUsername != null && !resolvedBotUsername.isBlank())
            ? resolvedBotUsername
            : properties.getTelegram().getBotUsername();
        return new TelegramStatusResponse(
            properties.getTelegram().isEnabled(),
            botUser != null ? botUser : "",
            linkOpt.isPresent(),
            linkOpt.map(TelegramLink::getTelegramUserId).orElse(null),
            linkOpt.map(TelegramLink::getTelegramUsername).orElse(null),
            linkOpt.map(TelegramLink::getLinkedAt).orElse(null)
        );
    }

    @Transactional
    public TelegramCodeResponse generateCode(Long userId, String resolvedBotUsername) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Пользователь не найден"));

        // Invalidate any previous unused codes for this user and prune expired ones
        codeRepository.deleteByExpiresAtBefore(Instant.now());
        List<TelegramLinkCode> oldCodes = codeRepository.findByUserIdAndUsedFalse(userId);
        for (TelegramLinkCode old : oldCodes) {
            old.setUsed(true);
        }
        if (!oldCodes.isEmpty()) {
            codeRepository.saveAll(oldCodes);
        }

        String code = generateUniqueCode();
        Instant expiresAt = Instant.now().plus(CODE_TTL);

        TelegramLinkCode entity = new TelegramLinkCode();
        entity.setUser(user);
        entity.setCode(code);
        entity.setExpiresAt(expiresAt);
        entity.setUsed(false);
        codeRepository.save(entity);

        boolean alreadyLinked = linkRepository.findByUserId(userId).isPresent();
        String botUser = (resolvedBotUsername != null && !resolvedBotUsername.isBlank())
            ? resolvedBotUsername
            : properties.getTelegram().getBotUsername();

        return new TelegramCodeResponse(
            code,
            expiresAt,
            (int) CODE_TTL.toSeconds(),
            alreadyLinked,
            botUser != null ? botUser : ""
        );
    }

    @Transactional
    public LinkConsumptionResult consumeCodeAndLink(String rawCode, Long telegramUserId, Long chatId, String telegramUsername) {
        if (rawCode == null || rawCode.isBlank()) {
            return new LinkConsumptionResult(false, "Пустой код.", null, null, null, null);
        }
        String normalized = rawCode.trim().toUpperCase();
        if (!normalized.matches("^[A-Z0-9]{6}$")) {
            log.warn("Telegram link rejected (invalid format) from tgUserId={}", telegramUserId);
            return new LinkConsumptionResult(false, "Некорректный формат кода (нужны 6 латинских букв/цифр).", null, null, null, null);
        }
        Optional<TelegramLinkCode> codeOpt = codeRepository.findByCodeIgnoreCase(normalized);
        if (codeOpt.isEmpty()) {
            log.warn("Telegram link rejected (code not found: {}) from tgUserId={}", normalized, telegramUserId);
            return new LinkConsumptionResult(false, "Код не найден. Проверьте код или получите новый в веб-интерфейсе JustAShelf.", null, null, null, null);
        }

        TelegramLinkCode linkCode = codeOpt.get();
        if (linkCode.isUsed()) {
            log.warn("Telegram link rejected (code already used: {}) from tgUserId={}", normalized, telegramUserId);
            return new LinkConsumptionResult(false, "Этот код уже был использован. Сгенерируйте новый код в личном кабинете.", null, null, null, null);
        }
        if (linkCode.getExpiresAt().isBefore(Instant.now())) {
            linkCode.setUsed(true);
            codeRepository.save(linkCode);
            log.warn("Telegram link rejected (code expired: {}) from tgUserId={}", normalized, telegramUserId);
            return new LinkConsumptionResult(false, "Срок действия кода истёк (15 минут). Получите новый код в личном кабинете.", null, null, null, null);
        }

        // Verify the target shelf user actually exists in DB
        Optional<User> userOpt = userRepository.findById(linkCode.getUser().getId());
        if (userOpt.isEmpty()) {
            linkCode.setUsed(true);
            codeRepository.save(linkCode);
            log.warn("Telegram link rejected (user not found) for code {} from tgUserId={}", normalized, telegramUserId);
            return new LinkConsumptionResult(false, "Пользователь полки не найден. Зарегистрируйтесь и получите новый код.", null, null, null, null);
        }

        // Mark code consumed (one-time)
        linkCode.setUsed(true);
        codeRepository.save(linkCode);

        User user = userOpt.get();
        Long replacedChatId = null;

        // Enforce 1:1 — revoke previous Telegram binding for this shelf user
        Optional<TelegramLink> existingForUser = linkRepository.findByUserId(user.getId());
        if (existingForUser.isPresent()) {
            TelegramLink prev = existingForUser.get();
            if (!Objects.equals(prev.getTelegramUserId(), telegramUserId)) {
                replacedChatId = prev.getTelegramChatId();
            }
            linkRepository.delete(prev);
            linkRepository.flush();
        }

        // Also remove any previous shelf binding held by this telegramUserId
        Optional<TelegramLink> existingForTg = linkRepository.findByTelegramUserId(telegramUserId);
        if (existingForTg.isPresent()) {
            linkRepository.delete(existingForTg.get());
            linkRepository.flush();
        }

        TelegramLink newLink = new TelegramLink();
        newLink.setUser(user);
        newLink.setTelegramUserId(telegramUserId);
        newLink.setTelegramChatId(chatId);
        newLink.setTelegramUsername(telegramUsername != null && !telegramUsername.isBlank() ? telegramUsername : null);
        newLink.setLinkedAt(Instant.now());
        linkRepository.save(newLink);

        log.info("Telegram link SUCCESS: shelfUser=@{} (id={}) <-> tgUserId={} (@{}) via code {}",
            user.getUsername(), user.getId(), telegramUserId, telegramUsername, normalized);

        return new LinkConsumptionResult(true, "Привязано", normalized, user.getUsername(), user.getDisplayName(), replacedChatId);
    }

    public Optional<TelegramLink> findByTelegramUserId(Long telegramUserId) {
        return linkRepository.findByTelegramUserId(telegramUserId);
    }

    @Transactional
    public void unlinkByUserId(Long userId) {
        linkRepository.deleteByUserId(userId);
    }

    @Transactional
    public boolean unlinkByTelegramUserId(Long telegramUserId) {
        Optional<TelegramLink> existing = linkRepository.findByTelegramUserId(telegramUserId);
        if (existing.isEmpty()) return false;
        linkRepository.delete(existing.get());
        return true;
    }

    private String generateUniqueCode() {
        for (int attempt = 0; attempt < 20; attempt++) {
            StringBuilder sb = new StringBuilder(CODE_LENGTH);
            for (int i = 0; i < CODE_LENGTH; i++) {
                sb.append(CODE_ALPHABET.charAt(random.nextInt(CODE_ALPHABET.length())));
            }
            String candidate = sb.toString();
            if (codeRepository.findByCodeIgnoreCase(candidate).isEmpty()) {
                return candidate;
            }
        }
        throw new IllegalStateException("Failed to generate unique Telegram linking code");
    }
}
