package dev.justashelf.repository;

import dev.justashelf.model.Friendship;
import dev.justashelf.model.FriendshipStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface FriendshipRepository extends JpaRepository<Friendship, Long> {

    @Query("""
        SELECT f FROM Friendship f
        JOIN FETCH f.user
        JOIN FETCH f.friend
        WHERE (f.user.id = :userId OR f.friend.id = :userId)
        ORDER BY f.createdAt DESC
        """)
    List<Friendship> findAllForUser(@Param("userId") Long userId);

    @Query("""
        SELECT f FROM Friendship f
        WHERE (f.user.id = :a AND f.friend.id = :b)
           OR (f.user.id = :b AND f.friend.id = :a)
        """)
    Optional<Friendship> findBetween(@Param("a") Long a, @Param("b") Long b);

    @Query("""
        SELECT CASE WHEN COUNT(f) > 0 THEN true ELSE false END
        FROM Friendship f
        WHERE f.status = :status
          AND ((f.user.id = :a AND f.friend.id = :b)
            OR (f.user.id = :b AND f.friend.id = :a))
        """)
    boolean existsBetweenWithStatus(@Param("a") Long a, @Param("b") Long b, @Param("status") FriendshipStatus status);
}
