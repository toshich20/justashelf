package dev.justashelf.service;

import dev.justashelf.dto.ItemDtos.*;
import dev.justashelf.model.*;
import dev.justashelf.repository.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;

@Service
public class ItemService {
    private final ItemRepository itemRepository;
    private final CategoryRepository categoryRepository;
    private final UserRepository userRepository;
    private final FriendshipRepository friendshipRepository;
    private final CategoryService categoryService;

    public ItemService(
        ItemRepository itemRepository,
        CategoryRepository categoryRepository,
        UserRepository userRepository,
        FriendshipRepository friendshipRepository,
        CategoryService categoryService
    ) {
        this.itemRepository = itemRepository;
        this.categoryRepository = categoryRepository;
        this.userRepository = userRepository;
        this.friendshipRepository = friendshipRepository;
        this.categoryService = categoryService;
    }

    public List<ItemResponse> listOwnItems(Long userId, Long categoryId, ItemStatus status, Boolean isPrivate, String q, String tag) {
        List<Item> items = itemRepository.findOwnItems(userId, categoryId, status, isPrivate);
        return filterAndMap(items, q, tag);
    }

    public List<ItemResponse> listFriendPublicItems(Long viewerId, Long friendId, Long categoryId, ItemStatus status, String q, String tag) {
        if (!Objects.equals(viewerId, friendId) &&
            !friendshipRepository.existsBetweenWithStatus(viewerId, friendId, FriendshipStatus.ACCEPTED)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Этот пользователь не в списке ваших друзей");
        }
        List<Item> items = itemRepository.findPublicItemsForOwner(friendId, categoryId, status);
        return filterAndMap(items, q, tag);
    }

    public ItemResponse getItem(Long viewerId, Long itemId) {
        Item item = itemRepository.findById(itemId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Объект не найден"));

        boolean isOwner = Objects.equals(item.getOwner().getId(), viewerId);
        if (!isOwner) {
            if (item.isPrivate() || !friendshipRepository.existsBetweenWithStatus(viewerId, item.getOwner().getId(), FriendshipStatus.ACCEPTED)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Нет доступа к этому объекту");
            }
        }
        return toResponse(item);
    }

    @Transactional
    public ItemResponse create(Long userId, ItemRequest req) {
        User owner = userRepository.findById(userId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Пользователь не найден"));
        Category category = categoryRepository.findByIdAndOwnerId(req.categoryId(), userId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Категория не найдена"));

        Item item = new Item();
        item.setOwner(owner);
        applyRequest(item, category, req);
        item = itemRepository.save(item);
        return toResponse(item);
    }

    @Transactional
    public ItemResponse update(Long userId, Long itemId, ItemRequest req) {
        Item item = itemRepository.findById(itemId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Объект не найден"));
        if (!Objects.equals(item.getOwner().getId(), userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Редактировать можно только свои объекты");
        }
        Category category = categoryRepository.findByIdAndOwnerId(req.categoryId(), userId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Категория не найдена"));

        applyRequest(item, category, req);
        item = itemRepository.save(item);
        return toResponse(item);
    }

    @Transactional
    public ItemResponse patchStatus(Long userId, Long itemId, ItemStatus status) {
        Item item = itemRepository.findById(itemId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Объект не найден"));
        if (!Objects.equals(item.getOwner().getId(), userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Менять статус можно только у своих объектов");
        }
        item.setStatus(status);
        item = itemRepository.save(item);
        return toResponse(item);
    }

    @Transactional
    public void delete(Long userId, Long itemId) {
        Item item = itemRepository.findById(itemId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Объект не найден"));
        if (!Objects.equals(item.getOwner().getId(), userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Удалять можно только свои объекты");
        }
        itemRepository.delete(item);
    }

    @Transactional
    public ItemResponse cloneFromFriend(Long viewerId, Long friendId, Long itemId) {
        if (!friendshipRepository.existsBetweenWithStatus(viewerId, friendId, FriendshipStatus.ACCEPTED)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Этот пользователь не в списке ваших друзей");
        }
        Item source = itemRepository.findById(itemId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Объект не найден"));
        if (!Objects.equals(source.getOwner().getId(), friendId) || source.isPrivate()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Невозможно скопировать приватный объект");
        }
        User newOwner = userRepository.findById(viewerId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Пользователь не найден"));
        Category targetCategory = categoryService.findOrCloneCategoryForUser(newOwner, source.getCategory());

        Item copy = new Item();
        copy.setOwner(newOwner);
        copy.setCategory(targetCategory);
        copy.setTitle(source.getTitle());
        copy.setStatus(ItemStatus.SAVED);
        copy.setPrivate(false);
        copy.setSummary(source.getSummary());
        copy.setImageUrl(source.getImageUrl());
        copy.setSourceUrl(source.getSourceUrl());
        copy.setMetadata(new LinkedHashMap<>(source.getMetadata()));
        copy.setTags(new ArrayList<>(source.getTags()));
        copy.setRawInput("Copied from @" + source.getOwner().getUsername());
        copy = itemRepository.save(copy);
        return toResponse(copy);
    }

    private void applyRequest(Item item, Category category, ItemRequest req) {
        item.setCategory(category);
        item.setTitle(req.title().trim());
        item.setStatus(req.status() != null ? req.status() : ItemStatus.SAVED);
        item.setPrivate(Boolean.TRUE.equals(req.isPrivate()));
        item.setSummary(req.summary());
        item.setImageUrl(req.imageUrl() != null && !req.imageUrl().isBlank() ? req.imageUrl().trim() : null);
        item.setSourceUrl(req.sourceUrl() != null && !req.sourceUrl().isBlank() ? req.sourceUrl().trim() : null);
        item.setMetadata(req.metadata() != null ? req.metadata() : Map.of());
        item.setTags(cleanTags(req.tags()));
        if (req.rawInput() != null) {
            item.setRawInput(req.rawInput());
        }
    }

    private List<String> cleanTags(List<String> tags) {
        if (tags == null) return List.of();
        return tags.stream()
            .filter(Objects::nonNull)
            .map(t -> t.trim().toLowerCase().replaceFirst("^#", ""))
            .filter(t -> !t.isBlank())
            .distinct()
            .limit(20)
            .toList();
    }

    private List<ItemResponse> filterAndMap(List<Item> items, String q, String tag) {
        String needle = (q != null && !q.isBlank()) ? q.trim().toLowerCase() : null;
        String tagFilter = (tag != null && !tag.isBlank()) ? tag.trim().toLowerCase().replaceFirst("^#", "") : null;

        return items.stream()
            .filter(item -> {
                if (tagFilter != null) {
                    boolean hasTag = item.getTags() != null && item.getTags().stream()
                        .anyMatch(t -> t.equalsIgnoreCase(tagFilter));
                    if (!hasTag) return false;
                }
                if (needle != null) {
                    boolean matchTitle = item.getTitle() != null && item.getTitle().toLowerCase().contains(needle);
                    boolean matchSummary = item.getSummary() != null && item.getSummary().toLowerCase().contains(needle);
                    boolean matchUrl = item.getSourceUrl() != null && item.getSourceUrl().toLowerCase().contains(needle);
                    boolean matchTags = item.getTags() != null && item.getTags().stream().anyMatch(t -> t.toLowerCase().contains(needle));
                    boolean matchMeta = item.getMetadata() != null && item.getMetadata().values().stream()
                        .filter(Objects::nonNull)
                        .anyMatch(v -> v.toString().toLowerCase().contains(needle));
                    return matchTitle || matchSummary || matchUrl || matchTags || matchMeta;
                }
                return true;
            })
            .map(this::toResponse)
            .toList();
    }

    private ItemResponse toResponse(Item item) {
        return new ItemResponse(
            item.getId(),
            item.getOwner().getId(),
            item.getOwner().getUsername(),
            item.getOwner().getAvatarUrl(),
            item.getCategory().getId(),
            item.getCategory().getSlug(),
            item.getCategory().getName(),
            item.getCategory().getIcon(),
            item.getCategory().getAccentColor(),
            item.getTitle(),
            item.getStatus(),
            item.isPrivate(),
            item.getSummary(),
            item.getImageUrl(),
            item.getSourceUrl(),
            item.getMetadata(),
            item.getTags(),
            item.getRawInput(),
            item.getCreatedAt(),
            item.getUpdatedAt()
        );
    }
}
