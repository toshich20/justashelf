package dev.justashelf.service;

import dev.justashelf.dto.CategoryDtos.*;
import dev.justashelf.model.Category;
import dev.justashelf.model.FieldDefinition;
import dev.justashelf.model.FriendshipStatus;
import dev.justashelf.model.User;
import dev.justashelf.repository.CategoryRepository;
import dev.justashelf.repository.FriendshipRepository;
import dev.justashelf.repository.ItemRepository;
import dev.justashelf.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

@Service
public class CategoryService {
    private static final Set<String> ALLOWED_TYPES = Set.of("string", "number", "url", "list", "boolean");

    private final CategoryRepository categoryRepository;
    private final ItemRepository itemRepository;
    private final UserRepository userRepository;
    private final FriendshipRepository friendshipRepository;

    public CategoryService(
        CategoryRepository categoryRepository,
        ItemRepository itemRepository,
        UserRepository userRepository,
        FriendshipRepository friendshipRepository
    ) {
        this.categoryRepository = categoryRepository;
        this.itemRepository = itemRepository;
        this.userRepository = userRepository;
        this.friendshipRepository = friendshipRepository;
    }

    public List<CategoryResponse> listForUser(Long userId) {
        return categoryRepository.findByOwnerIdOrderByIdAsc(userId).stream()
            .map(c -> toResponse(c, itemRepository.countByOwnerIdAndCategoryId(userId, c.getId())))
            .toList();
    }

    public List<CategoryResponse> listPublicForFriend(Long viewerId, Long friendId) {
        if (!Objects.equals(viewerId, friendId) &&
            !friendshipRepository.existsBetweenWithStatus(viewerId, friendId, FriendshipStatus.ACCEPTED)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Этот пользователь не в списке ваших друзей");
        }
        return categoryRepository.findByOwnerIdOrderByIdAsc(friendId).stream()
            .map(c -> toResponse(c, itemRepository.countByOwnerIdAndCategoryIdAndIsPrivateFalse(friendId, c.getId())))
            .toList();
    }

    @Transactional
    public CategoryResponse create(Long userId, CategoryRequest req) {
        String slug = req.slug().trim().toLowerCase();
        if (categoryRepository.existsByOwnerIdAndSlugIgnoreCase(userId, slug)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Категория с таким slug уже существует");
        }
        User owner = userRepository.findById(userId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Пользователь не найден"));

        Category category = new Category();
        category.setOwner(owner);
        category.setCreatedBy(owner);
        category.setSlug(slug);
        category.setName(req.name().trim());
        category.setIcon(req.icon() != null && !req.icon().isBlank() ? req.icon().trim() : "#");
        category.setAccentColor(req.accentColor() != null && !req.accentColor().isBlank() ? req.accentColor().trim() : "#7dcfff");
        category.setDescription(req.description());
        category.setFieldSchema(sanitizeSchema(req.fieldSchema()));
        category.setSystem(false);
        category = categoryRepository.save(category);
        return toResponse(category, 0L);
    }

    @Transactional
    public CategoryResponse update(Long userId, Long categoryId, CategoryRequest req) {
        Category category = categoryRepository.findByIdAndOwnerId(categoryId, userId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Категория не найдена"));

        String newSlug = req.slug().trim().toLowerCase();
        if (!category.getSlug().equalsIgnoreCase(newSlug)
            && categoryRepository.existsByOwnerIdAndSlugIgnoreCase(userId, newSlug)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Категория с таким slug уже существует");
        }
        category.setSlug(newSlug);
        category.setName(req.name().trim());
        if (req.icon() != null && !req.icon().isBlank()) category.setIcon(req.icon().trim());
        if (req.accentColor() != null && !req.accentColor().isBlank()) category.setAccentColor(req.accentColor().trim());
        category.setDescription(req.description());
        category.setFieldSchema(sanitizeSchema(req.fieldSchema()));

        category = categoryRepository.save(category);
        return toResponse(category, itemRepository.countByOwnerIdAndCategoryId(userId, category.getId()));
    }

    @Transactional
    public void delete(Long userId, Long categoryId) {
        Category category = categoryRepository.findByIdAndOwnerId(categoryId, userId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Категория не найдена"));

        long count = itemRepository.countByOwnerIdAndCategoryId(userId, categoryId);
        if (count > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Нельзя удалить категорию: в ней есть объекты (" + count + ")");
        }
        categoryRepository.delete(category);
    }

    @Transactional
    public CategoryResponse cloneFromFriend(Long viewerId, Long friendId, Long categoryId) {
        if (!friendshipRepository.existsBetweenWithStatus(viewerId, friendId, FriendshipStatus.ACCEPTED)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Этот пользователь не в списке ваших друзей");
        }
        Category source = categoryRepository.findByIdAndOwnerId(categoryId, friendId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Категория друга не найдена"));
        User viewer = userRepository.findById(viewerId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Пользователь не найден"));

        Category copy = copyCategoryForUser(viewer, source, true);
        return toResponse(copy, 0L);
    }

    @Transactional
    public Category findOrCloneCategoryForUser(User targetUser, Category sourceCategory) {
        Optional<Category> existing = categoryRepository.findByOwnerIdAndSlugIgnoreCase(
            targetUser.getId(), sourceCategory.getSlug());
        if (existing.isPresent()) {
            return existing.get();
        }
        return copyCategoryForUser(targetUser, sourceCategory, false);
    }

    @Transactional
    public void seedDefaultCategoriesForUser(User user) {
        List<Category> defaults = List.of(
            buildDefaultCategory(
                user, "movie", "Фильмы и сериалы", "▶", "#bb9af7",
                "Фильмы, сериалы, аниме и документалки",
                List.of(
                    new FieldDefinition("year", "Год", "number", false, "2024"),
                    new FieldDefinition("rating", "Рейтинг", "number", false, "8.4"),
                    new FieldDefinition("genre", "Жанры", "list", false, "Sci-Fi, Thriller"),
                    new FieldDefinition("director", "Режиссёр / шоураннер", "string", false, "Denis Villeneuve"),
                    new FieldDefinition("where_to_watch", "Где смотреть", "string", false, "Кинопоиск / Netflix / TorrServer")
                )
            ),
            buildDefaultCategory(
                user, "place", "Места", "◈", "#73daca",
                "Кафе, рестораны, бары, локации и маршруты",
                List.of(
                    new FieldDefinition("city", "Город", "string", false, "Москва"),
                    new FieldDefinition("address", "Адрес", "string", false, "ул. Покровка, 17"),
                    new FieldDefinition("place_type", "Тип заведения", "string", false, "Кофейня / Бар / Парк"),
                    new FieldDefinition("coordinates", "Координаты", "string", false, "55.7558, 37.6173"),
                    new FieldDefinition("working_hours", "Часы работы", "string", false, "09:00–23:00"),
                    new FieldDefinition("map_url", "Ссылка на карту", "url", false, "https://yandex.ru/maps/...")
                )
            ),
            buildDefaultCategory(
                user, "product", "Покупки / вишлист", "¤", "#e0af68",
                "Гаджеты, вещи, подарки и списки покупок",
                List.of(
                    new FieldDefinition("price", "Цена", "string", false, "12 990 ₽"),
                    new FieldDefinition("store", "Магазин", "string", false, "Ozon / DNS / Amazon"),
                    new FieldDefinition("shop_url", "Ссылка на магазин", "url", false, "https://...")
                )
            ),
            buildDefaultCategory(
                user, "recipe", "Рецепты", "♨", "#ff9e64",
                "Рецепты блюд, напитков и соусов",
                List.of(
                    new FieldDefinition("prep_time", "Время приготовления", "string", false, "30 мин"),
                    new FieldDefinition("servings", "Порций", "number", false, "2"),
                    new FieldDefinition("ingredients", "Ингредиенты", "list", false, "Паста 200г, сыр 100г"),
                    new FieldDefinition("steps", "Шаги приготовления", "list", false, "1. Отварить пасту")
                )
            ),
            buildDefaultCategory(
                user, "knowledge", "Книги, статьи", "§", "#7dcfff",
                "Книги, статьи, гайды и полезные материалы",
                List.of(
                    new FieldDefinition("author", "Автор / разработчик", "string", false, "Martin Kleppmann"),
                    new FieldDefinition("kind", "Формат", "string", false, "Книга / Статья / Инструмент"),
                    new FieldDefinition("year", "Год", "number", false, "2025"),
                    new FieldDefinition("key_takeaways", "Ключевые тезисы", "list", false, "Главная идея")
                )
            ),
            buildDefaultCategory(
                user, "services", "Сервисы", "⚡", "#f7768e",
                "Различные сервисы, упрощающие жизнь, инструменты для кодинга, творчества и другого",
                List.of(
                    new FieldDefinition("name", "Название сервиса", "string", false, "JustAShelf"),
                    new FieldDefinition("link", "Ссылка", "url", false, "https://justashelf.tohaserver.com/")
                )
            )
        );
        categoryRepository.saveAll(defaults);
    }

    private Category copyCategoryForUser(User targetUser, Category source, boolean appendCopyLabelOnCollision) {
        String baseSlug = source.getSlug().trim().toLowerCase();
        String slug = baseSlug;
        boolean collided = false;
        int suffix = 2;
        while (categoryRepository.existsByOwnerIdAndSlugIgnoreCase(targetUser.getId(), slug)) {
            collided = true;
            String candidate = baseSlug + "_" + suffix;
            if (candidate.length() > 64) {
                candidate = baseSlug.substring(0, Math.max(1, 64 - ("_" + suffix).length())) + "_" + suffix;
            }
            slug = candidate;
            suffix++;
        }

        String name = source.getName();
        if (collided && appendCopyLabelOnCollision) {
            String suffixLabel = " (копия)";
            name = (name.length() + suffixLabel.length() <= 100) ? name + suffixLabel : name;
        }

        List<FieldDefinition> clonedFields = new ArrayList<>();
        if (source.getFieldSchema() != null) {
            for (FieldDefinition f : source.getFieldSchema()) {
                clonedFields.add(new FieldDefinition(f.key(), f.label(), f.type(), f.required(), f.placeholder()));
            }
        }

        Category copy = new Category();
        copy.setOwner(targetUser);
        copy.setCreatedBy(targetUser);
        copy.setSlug(slug);
        copy.setName(name);
        copy.setIcon(source.getIcon());
        copy.setAccentColor(source.getAccentColor());
        copy.setDescription(source.getDescription());
        copy.setFieldSchema(clonedFields);
        copy.setSystem(false);
        return categoryRepository.save(copy);
    }

    private Category buildDefaultCategory(
        User owner,
        String slug,
        String name,
        String icon,
        String accentColor,
        String description,
        List<FieldDefinition> fields
    ) {
        Category c = new Category();
        c.setOwner(owner);
        c.setCreatedBy(owner);
        c.setSlug(slug);
        c.setName(name);
        c.setIcon(icon);
        c.setAccentColor(accentColor);
        c.setDescription(description);
        c.setFieldSchema(new ArrayList<>(fields));
        c.setSystem(false);
        return c;
    }

    private List<FieldDefinition> sanitizeSchema(List<FieldDefinition> fields) {
        if (fields == null) return List.of();
        return fields.stream()
            .filter(f -> f != null && f.key() != null && !f.key().isBlank())
            .map(f -> {
                String cleanKey = f.key().trim().toLowerCase().replaceAll("[^a-z0-9_]", "_");
                String cleanType = f.type() != null && ALLOWED_TYPES.contains(f.type().toLowerCase())
                    ? f.type().toLowerCase() : "string";
                String label = f.label() != null && !f.label().isBlank() ? f.label().trim() : cleanKey;
                return new FieldDefinition(cleanKey, label, cleanType, f.required(), f.placeholder());
            })
            .toList();
    }

    private CategoryResponse toResponse(Category c, long count) {
        return new CategoryResponse(
            c.getId(),
            c.getSlug(),
            c.getName(),
            c.getIcon(),
            c.getAccentColor(),
            c.getDescription(),
            c.getFieldSchema(),
            c.isSystem(),
            count,
            c.getCreatedAt()
        );
    }
}
