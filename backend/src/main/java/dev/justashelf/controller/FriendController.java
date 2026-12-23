package dev.justashelf.controller;

import dev.justashelf.dto.CategoryDtos.CategoryResponse;
import dev.justashelf.dto.FriendDtos.*;
import dev.justashelf.dto.ItemDtos.ItemResponse;
import dev.justashelf.model.ItemStatus;
import dev.justashelf.security.CurrentUser;
import dev.justashelf.service.CategoryService;
import dev.justashelf.service.FriendService;
import dev.justashelf.service.ItemService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/friends")
public class FriendController {
    private final FriendService friendService;
    private final ItemService itemService;
    private final CategoryService categoryService;

    public FriendController(FriendService friendService, ItemService itemService, CategoryService categoryService) {
        this.friendService = friendService;
        this.itemService = itemService;
        this.categoryService = categoryService;
    }

    @GetMapping
    public FriendsOverview overview(@AuthenticationPrincipal CurrentUser user) {
        return friendService.getOverview(user.id());
    }

    @GetMapping("/search")
    public List<UserSearchResult> search(@AuthenticationPrincipal CurrentUser user, @RequestParam String q) {
        return friendService.searchUsers(user.id(), q);
    }

    @PostMapping("/request")
    @ResponseStatus(HttpStatus.CREATED)
    public FriendEntry request(
        @AuthenticationPrincipal CurrentUser user,
        @Valid @RequestBody FriendRequestPayload payload
    ) {
        return friendService.sendRequest(user.id(), payload.username());
    }

    @PostMapping("/{friendshipId}/accept")
    public FriendEntry accept(@AuthenticationPrincipal CurrentUser user, @PathVariable Long friendshipId) {
        return friendService.acceptRequest(user.id(), friendshipId);
    }

    @DeleteMapping("/{friendshipId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@AuthenticationPrincipal CurrentUser user, @PathVariable Long friendshipId) {
        friendService.removeFriendship(user.id(), friendshipId);
    }

    @GetMapping("/{friendUserId}/categories")
    public List<CategoryResponse> friendCategories(
        @AuthenticationPrincipal CurrentUser user,
        @PathVariable Long friendUserId
    ) {
        return categoryService.listPublicForFriend(user.id(), friendUserId);
    }

    @PostMapping("/{friendUserId}/categories/{categoryId}/clone")
    @ResponseStatus(HttpStatus.CREATED)
    public CategoryResponse cloneCategory(
        @AuthenticationPrincipal CurrentUser user,
        @PathVariable Long friendUserId,
        @PathVariable Long categoryId
    ) {
        return categoryService.cloneFromFriend(user.id(), friendUserId, categoryId);
    }

    @GetMapping("/{friendUserId}/items")
    public List<ItemResponse> friendItems(
        @AuthenticationPrincipal CurrentUser user,
        @PathVariable Long friendUserId,
        @RequestParam(required = false) Long categoryId,
        @RequestParam(required = false) ItemStatus status,
        @RequestParam(required = false) String q,
        @RequestParam(required = false) String tag
    ) {
        return itemService.listFriendPublicItems(user.id(), friendUserId, categoryId, status, q, tag);
    }

    @PostMapping("/{friendUserId}/items/{itemId}/clone")
    @ResponseStatus(HttpStatus.CREATED)
    public ItemResponse cloneItem(
        @AuthenticationPrincipal CurrentUser user,
        @PathVariable Long friendUserId,
        @PathVariable Long itemId
    ) {
        return itemService.cloneFromFriend(user.id(), friendUserId, itemId);
    }
}
