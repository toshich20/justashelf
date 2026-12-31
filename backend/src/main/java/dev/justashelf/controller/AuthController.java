package dev.justashelf.controller;

import dev.justashelf.dto.AuthDtos.*;
import dev.justashelf.security.CurrentUser;
import dev.justashelf.service.AuthService;
import jakarta.validation.Valid;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/register")
    public AuthResponse register(@Valid @RequestBody RegisterRequest req) {
        return authService.register(req);
    }

    @PostMapping("/login")
    public AuthResponse login(@Valid @RequestBody LoginRequest req) {
        return authService.login(req);
    }

    @GetMapping("/me")
    public UserProfile me(@AuthenticationPrincipal CurrentUser user) {
        return authService.getProfile(user.id());
    }

    @PostMapping(value = "/me/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public UserProfile uploadAvatar(
        @AuthenticationPrincipal CurrentUser user,
        @RequestPart("file") MultipartFile file
    ) {
        return authService.updateAvatar(user.id(), file);
    }

    @DeleteMapping("/me/avatar")
    public UserProfile deleteAvatar(@AuthenticationPrincipal CurrentUser user) {
        return authService.deleteAvatar(user.id());
    }

    @PatchMapping("/me/theme")
    public UserProfile updateTheme(
        @AuthenticationPrincipal CurrentUser user,
        @Valid @RequestBody UpdateThemeRequest req
    ) {
        return authService.updateTheme(user.id(), req.theme());
    }

    @PatchMapping("/me/accent-color")
    public UserProfile updateAccentColor(
        @AuthenticationPrincipal CurrentUser user,
        @Valid @RequestBody UpdateAccentColorRequest req
    ) {
        return authService.updateAccentColor(user.id(), req.accentColor());
    }
}
