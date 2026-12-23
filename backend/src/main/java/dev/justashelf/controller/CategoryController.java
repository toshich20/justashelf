package dev.justashelf.controller;

import dev.justashelf.dto.CategoryDtos.*;
import dev.justashelf.security.CurrentUser;
import dev.justashelf.service.CategoryService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/categories")
public class CategoryController {
    private final CategoryService categoryService;

    public CategoryController(CategoryService categoryService) {
        this.categoryService = categoryService;
    }

    @GetMapping
    public List<CategoryResponse> list(@AuthenticationPrincipal CurrentUser user) {
        return categoryService.listForUser(user.id());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public CategoryResponse create(
        @AuthenticationPrincipal CurrentUser user,
        @Valid @RequestBody CategoryRequest req
    ) {
        return categoryService.create(user.id(), req);
    }

    @PutMapping("/{id}")
    public CategoryResponse update(
        @AuthenticationPrincipal CurrentUser user,
        @PathVariable Long id,
        @Valid @RequestBody CategoryRequest req
    ) {
        return categoryService.update(user.id(), id, req);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal CurrentUser user, @PathVariable Long id) {
        categoryService.delete(user.id(), id);
    }
}
