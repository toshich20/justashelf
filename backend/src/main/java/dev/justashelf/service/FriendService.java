package dev.justashelf.service;

import dev.justashelf.dto.FriendDtos.*;
import dev.justashelf.model.Friendship;
import dev.justashelf.model.FriendshipStatus;
import dev.justashelf.model.User;
import dev.justashelf.repository.FriendshipRepository;
import dev.justashelf.repository.ItemRepository;
import dev.justashelf.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;

@Service
public class FriendService {
    private final FriendshipRepository friendshipRepository;
    private final UserRepository userRepository;
    private final ItemRepository itemRepository;

    public FriendService(FriendshipRepository friendshipRepository, UserRepository userRepository, ItemRepository itemRepository) {
        this.friendshipRepository = friendshipRepository;
        this.userRepository = userRepository;
        this.itemRepository = itemRepository;
    }

    public FriendsOverview getOverview(Long userId) {
        List<Friendship> all = friendshipRepository.findAllForUser(userId);
        List<FriendEntry> accepted = new ArrayList<>();
        List<FriendEntry> incoming = new ArrayList<>();
        List<FriendEntry> outgoing = new ArrayList<>();

        for (Friendship f : all) {
            boolean isIncoming = Objects.equals(f.getFriend().getId(), userId);
            User other = isIncoming ? f.getUser() : f.getFriend();
            long publicCount = f.getStatus() == FriendshipStatus.ACCEPTED
                ? itemRepository.countByOwnerIdAndIsPrivateFalse(other.getId()) : 0L;

            FriendEntry entry = new FriendEntry(
                f.getId(),
                other.getId(),
                other.getUsername(),
                other.getDisplayName(),
                other.getAvatarUrl(),
                f.getStatus(),
                isIncoming,
                publicCount,
                f.getCreatedAt()
            );

            if (f.getStatus() == FriendshipStatus.ACCEPTED) {
                accepted.add(entry);
            } else if (f.getStatus() == FriendshipStatus.PENDING) {
                if (isIncoming) incoming.add(entry);
                else outgoing.add(entry);
            }
        }
        return new FriendsOverview(accepted, incoming, outgoing);
    }

    public List<UserSearchResult> searchUsers(Long currentUserId, String q) {
        if (q == null || q.trim().length() < 2) {
            return List.of();
        }
        List<User> found = userRepository.searchUsers(q.trim(), currentUserId);
        Map<Long, Friendship> relations = new HashMap<>();
        for (Friendship f : friendshipRepository.findAllForUser(currentUserId)) {
            Long otherId = Objects.equals(f.getUser().getId(), currentUserId) ? f.getFriend().getId() : f.getUser().getId();
            relations.put(otherId, f);
        }

        return found.stream().limit(20).map(u -> {
            Friendship f = relations.get(u.getId());
            String rel = "NONE";
            if (f != null) {
                if (f.getStatus() == FriendshipStatus.ACCEPTED) rel = "FRIEND";
                else if (f.getStatus() == FriendshipStatus.PENDING) {
                    rel = Objects.equals(f.getUser().getId(), currentUserId) ? "PENDING_OUT" : "PENDING_IN";
                }
            }
            return new UserSearchResult(u.getId(), u.getUsername(), u.getDisplayName(), u.getAvatarUrl(), rel);
        }).toList();
    }

    @Transactional
    public FriendEntry sendRequest(Long currentUserId, String targetUsername) {
        User me = userRepository.findById(currentUserId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Пользователь не найден"));
        User target = userRepository.findByUsernameIgnoreCase(targetUsername.trim())
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Пользователь @" + targetUsername + " не найден"));

        if (Objects.equals(me.getId(), target.getId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Нельзя добавить себя в друзья");
        }

        Optional<Friendship> existing = friendshipRepository.findBetween(me.getId(), target.getId());
        if (existing.isPresent()) {
            Friendship f = existing.get();
            if (f.getStatus() == FriendshipStatus.ACCEPTED) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Вы уже друзья");
            }
            if (f.getStatus() == FriendshipStatus.PENDING && Objects.equals(f.getFriend().getId(), me.getId())) {
                // Auto-accept mutual request
                f.setStatus(FriendshipStatus.ACCEPTED);
                f = friendshipRepository.save(f);
                return new FriendEntry(f.getId(), target.getId(), target.getUsername(), target.getDisplayName(),
                    target.getAvatarUrl(), f.getStatus(), false, itemRepository.countByOwnerIdAndIsPrivateFalse(target.getId()), f.getCreatedAt());
            }
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Заявка уже отправлена");
        }

        Friendship f = new Friendship();
        f.setUser(me);
        f.setFriend(target);
        f.setStatus(FriendshipStatus.PENDING);
        f = friendshipRepository.save(f);

        return new FriendEntry(f.getId(), target.getId(), target.getUsername(), target.getDisplayName(),
            target.getAvatarUrl(), f.getStatus(), false, 0L, f.getCreatedAt());
    }

    @Transactional
    public FriendEntry acceptRequest(Long currentUserId, Long friendshipId) {
        Friendship f = friendshipRepository.findById(friendshipId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Заявка не найдена"));
        if (!Objects.equals(f.getFriend().getId(), currentUserId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Подтвердить может только получатель заявки");
        }
        f.setStatus(FriendshipStatus.ACCEPTED);
        f = friendshipRepository.save(f);
        User other = f.getUser();
        return new FriendEntry(f.getId(), other.getId(), other.getUsername(), other.getDisplayName(),
            other.getAvatarUrl(), f.getStatus(), true, itemRepository.countByOwnerIdAndIsPrivateFalse(other.getId()), f.getCreatedAt());
    }

    @Transactional
    public void removeFriendship(Long currentUserId, Long friendshipId) {
        Friendship f = friendshipRepository.findById(friendshipId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Связь не найдена"));
        if (!Objects.equals(f.getUser().getId(), currentUserId) && !Objects.equals(f.getFriend().getId(), currentUserId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Нет доступа");
        }
        friendshipRepository.delete(f);
    }
}
