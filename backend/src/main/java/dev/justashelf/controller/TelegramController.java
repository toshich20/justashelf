package dev.justashelf.controller;

import dev.justashelf.dto.TelegramDtos.*;
import dev.justashelf.security.CurrentUser;
import dev.justashelf.service.TelegramBotService;
import dev.justashelf.service.TelegramLinkService;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/telegram")
public class TelegramController {
    private final TelegramLinkService linkService;
    private final TelegramBotService botService;

    public TelegramController(TelegramLinkService linkService, TelegramBotService botService) {
        this.linkService = linkService;
        this.botService = botService;
    }

    @GetMapping("/status")
    public TelegramStatusResponse status(@AuthenticationPrincipal CurrentUser user) {
        return linkService.getStatus(user.id(), botService.getResolvedBotUsername());
    }

    @PostMapping("/code")
    @ResponseStatus(HttpStatus.CREATED)
    public TelegramCodeResponse generateCode(@AuthenticationPrincipal CurrentUser user) {
        return linkService.generateCode(user.id(), botService.getResolvedBotUsername());
    }

    @DeleteMapping("/link")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unlink(@AuthenticationPrincipal CurrentUser user) {
        linkService.unlinkByUserId(user.id());
    }
}
