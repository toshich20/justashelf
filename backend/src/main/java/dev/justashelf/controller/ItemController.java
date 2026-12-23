package dev.justashelf.controller;

import dev.justashelf.dto.ItemDtos.*;
import dev.justashelf.model.ItemStatus;
import dev.justashelf.security.CurrentUser;
import dev.justashelf.service.ItemService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/items")
public class ItemController {
    private final ItemService itemService;

    public ItemController(ItemService itemService) {
        this.itemService = itemService;
    }

    @GetMapping
    public List<ItemResponse> listOwn(
        @AuthenticationPrincipal CurrentUser user,
        @RequestParam(required = false) Long categoryId,
        @RequestParam(required = false) ItemStatus status,
        @RequestParam(required = false) Boolean isPrivate,
        @RequestParam(required = false) String q,
        @RequestParam(required = false) String tag
    ) {
        return itemService.listOwnItems(user.id(), categoryId, status, isPrivate, q, tag);
    }

    @GetMapping("/{id}")
    public ItemResponse getOne(@AuthenticationPrincipal CurrentUser user, @PathVariable Long id) {
        return itemService.getItem(user.id(), id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ItemResponse create(@AuthenticationPrincipal CurrentUser user, @Valid @RequestBody ItemRequest req) {
        return itemService.create(user.id(), req);
    }

    @PutMapping("/{id}")
    public ItemResponse update(
        @AuthenticationPrincipal CurrentUser user,
        @PathVariable Long id,
        @Valid @RequestBody ItemRequest req
    ) {
        return itemService.update(user.id(), id, req);
    }

    @PatchMapping("/{id}/status")
    public ItemResponse patchStatus(
        @AuthenticationPrincipal CurrentUser user,
        @PathVariable Long id,
        @Valid @RequestBody StatusPatchRequest req
    ) {
        return itemService.patchStatus(user.id(), id, req.status());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal CurrentUser user, @PathVariable Long id) {
        itemService.delete(user.id(), id);
    }
}
