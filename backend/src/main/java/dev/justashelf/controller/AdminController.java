package dev.justashelf.controller;

import dev.justashelf.dto.AdminDtos.*;
import dev.justashelf.security.CurrentUser;
import dev.justashelf.service.AdminService;
import dev.justashelf.service.AuthService;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin")
public class AdminController {
    private final AdminService adminService;
    private final AuthService authService;

    public AdminController(AdminService adminService, AuthService authService) {
        this.adminService = adminService;
        this.authService = authService;
    }

    @GetMapping("/overview")
    public AdminOverview overview(@AuthenticationPrincipal CurrentUser user) {
        ensureAdmin(user);
        return adminService.getOverview();
    }

    @PostMapping("/storage/cleanup-orphans")
    public OrphanCleanupResult cleanupOrphans(@AuthenticationPrincipal CurrentUser user) {
        ensureAdmin(user);
        return adminService.cleanupOrphanedUploads();
    }

    private void ensureAdmin(CurrentUser user) {
        if (user == null || !authService.isAdmin(user.id())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Доступ разрешён только администратору сервиса");
        }
    }
}
