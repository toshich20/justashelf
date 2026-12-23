package dev.justashelf.repository;

import dev.justashelf.model.Item;
import dev.justashelf.model.ItemStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface ItemRepository extends JpaRepository<Item, Long> {

    @Query("""
        SELECT i FROM Item i
        JOIN FETCH i.category
        JOIN FETCH i.owner
        WHERE i.owner.id = :ownerId
          AND (:categoryId IS NULL OR i.category.id = :categoryId)
          AND (:status IS NULL OR i.status = :status)
          AND (:isPrivate IS NULL OR i.isPrivate = :isPrivate)
        ORDER BY i.createdAt DESC
        """)
    List<Item> findOwnItems(
        @Param("ownerId") Long ownerId,
        @Param("categoryId") Long categoryId,
        @Param("status") ItemStatus status,
        @Param("isPrivate") Boolean isPrivate
    );

    @Query("""
        SELECT i FROM Item i
        JOIN FETCH i.category
        JOIN FETCH i.owner
        WHERE i.owner.id = :ownerId
          AND i.isPrivate = false
          AND (:categoryId IS NULL OR i.category.id = :categoryId)
          AND (:status IS NULL OR i.status = :status)
        ORDER BY i.createdAt DESC
        """)
    List<Item> findPublicItemsForOwner(
        @Param("ownerId") Long ownerId,
        @Param("categoryId") Long categoryId,
        @Param("status") ItemStatus status
    );

    long countByCategoryId(Long categoryId);
    long countByOwnerIdAndCategoryId(Long ownerId, Long categoryId);
    long countByOwnerIdAndCategoryIdAndIsPrivateFalse(Long ownerId, Long categoryId);
    long countByOwnerIdAndIsPrivateFalse(Long ownerId);
}
