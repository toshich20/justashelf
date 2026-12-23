package dev.justashelf.repository;

import dev.justashelf.model.TelegramLink;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

public interface TelegramLinkRepository extends JpaRepository<TelegramLink, Long> {
    @Query("SELECT l FROM TelegramLink l JOIN FETCH l.user WHERE l.user.id = :userId")
    Optional<TelegramLink> findByUserId(@Param("userId") Long userId);

    @Query("SELECT l FROM TelegramLink l JOIN FETCH l.user WHERE l.telegramUserId = :tgUserId")
    Optional<TelegramLink> findByTelegramUserId(@Param("tgUserId") Long tgUserId);

    void deleteByUserId(Long userId);
    void deleteByTelegramUserId(Long tgUserId);
}
