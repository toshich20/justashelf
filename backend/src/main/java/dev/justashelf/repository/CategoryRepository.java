package dev.justashelf.repository;

import dev.justashelf.model.Category;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface CategoryRepository extends JpaRepository<Category, Long> {
    List<Category> findByOwnerIdOrderByIdAsc(Long ownerId);
    Optional<Category> findByIdAndOwnerId(Long id, Long ownerId);
    Optional<Category> findByOwnerIdAndSlugIgnoreCase(Long ownerId, String slug);
    boolean existsByOwnerIdAndSlugIgnoreCase(Long ownerId, String slug);
}
