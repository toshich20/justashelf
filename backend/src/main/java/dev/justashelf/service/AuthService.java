package dev.justashelf.service;

import dev.justashelf.dto.AuthDtos.*;
import dev.justashelf.model.User;
import dev.justashelf.repository.UserRepository;
import dev.justashelf.security.JwtService;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.util.Objects;

@Service
public class AuthService {
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final CategoryService categoryService;
    private final StorageService storageService;

    public AuthService(
        UserRepository userRepository,
        PasswordEncoder passwordEncoder,
        JwtService jwtService,
        CategoryService categoryService,
        StorageService storageService
    ) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.categoryService = categoryService;
        this.storageService = storageService;
    }

    @Transactional
    public AuthResponse register(RegisterRequest req) {
        String normalized = req.username().trim().toLowerCase();
        if (userRepository.existsByUsernameIgnoreCase(normalized)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Пользователь с таким логином уже существует");
        }
        User user = new User();
        user.setUsername(normalized);
        user.setDisplayName(req.displayName() != null && !req.displayName().isBlank()
            ? req.displayName().trim() : normalized);
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        user = userRepository.save(user);
        categoryService.seedDefaultCategoriesForUser(user);

        String token = jwtService.generateToken(user.getId(), user.getUsername());
        return new AuthResponse(token, toProfile(user));
    }

    public AuthResponse login(LoginRequest req) {
        String normalized = req.username().trim().toLowerCase();
        User user = userRepository.findByUsernameIgnoreCase(normalized)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Неверный логин или пароль"));
        if (!passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Неверный логин или пароль");
        }
        String token = jwtService.generateToken(user.getId(), user.getUsername());
        return new AuthResponse(token, toProfile(user));
    }

    public UserProfile getProfile(Long userId) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Пользователь не найден"));
        return toProfile(user);
    }

    @Transactional
    public UserProfile updateAvatar(Long userId, MultipartFile file) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Пользователь не найден"));
        StorageService.StoredImage stored = storageService.saveUploadedImage(file);
        user.setAvatarUrl(stored.url());
        user = userRepository.save(user);
        return toProfile(user);
    }

    @Transactional
    public UserProfile deleteAvatar(Long userId) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Пользователь не найден"));
        user.setAvatarUrl(null);
        user = userRepository.save(user);
        return toProfile(user);
    }

    @Transactional
    public UserProfile updateTheme(Long userId, String theme) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Пользователь не найден"));
        String normalized = switch (theme == null ? "" : theme.trim().toLowerCase()) {
            case "polinni_dark", "modern" -> "polinni_dark";
            case "polinni_light" -> "polinni_light";
            default -> "tui";
        };
        user.setTheme(normalized);
        user = userRepository.save(user);
        return toProfile(user);
    }

    @Transactional
    public UserProfile updateAccentColor(Long userId, String accentColor) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Пользователь не найден"));
        String normalized = (accentColor == null || accentColor.isBlank())
            ? null
            : accentColor.trim().toLowerCase();
        user.setAccentColor(normalized);
        user = userRepository.save(user);
        return toProfile(user);
    }

    public boolean isAdmin(Long userId) {
        if (userId == null) return false;
        return userRepository.findFirstByOrderByIdAsc()
            .map(u -> Objects.equals(u.getId(), userId))
            .orElse(false);
    }

    public UserProfile toProfile(User user) {
        return new UserProfile(
            user.getId(),
            user.getUsername(),
            user.getDisplayName(),
            user.getAvatarUrl(),
            user.getTheme() != null ? user.getTheme() : "tui",
            user.getAccentColor(),
            user.getCreatedAt(),
            isAdmin(user.getId())
        );
    }
}
