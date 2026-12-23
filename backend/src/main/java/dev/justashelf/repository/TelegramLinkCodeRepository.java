package dev.justashelf.repository;

import dev.justashelf.model.TelegramLinkCode;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface TelegramLinkCodeRepository extends JpaRepository<TelegramLinkCode, Long> {
    @Query("SELECT c FROM TelegramLinkCode c JOIN FETCH c.user WHERE UPPER(c.code) = UPPER(:code)")
    Optional<TelegramLinkCode> findByCodeIgnoreCase(@Param("code") String code);

    List<TelegramLinkCode> findByUserIdAndUsedFalse(Long userId);
    void deleteByExpiresAtBefore(Instant cutoff);
}
