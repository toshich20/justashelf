package dev.justashelf.repository;

import dev.justashelf.model.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface UserRepository extends JpaRepository<User, Long> {
    Optional<User> findByUsernameIgnoreCase(String username);
    boolean existsByUsernameIgnoreCase(String username);
    Optional<User> findFirstByOrderByIdAsc();

    @Query("""
        SELECT u FROM User u
        WHERE u.id <> :excludeId
          AND (LOWER(u.username) LIKE LOWER(CONCAT('%', :q, '%'))
               OR LOWER(COALESCE(u.displayName, '')) LIKE LOWER(CONCAT('%', :q, '%')))
        ORDER BY u.username ASC
        """)
    List<User> searchUsers(@Param("q") String q, @Param("excludeId") Long excludeId);
}
