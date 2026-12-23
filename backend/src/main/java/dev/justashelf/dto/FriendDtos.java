package dev.justashelf.dto;

import dev.justashelf.model.FriendshipStatus;
import jakarta.validation.constraints.NotBlank;

import java.time.Instant;
import java.util.List;

public class FriendDtos {
    public record FriendRequestPayload(@NotBlank String username) {}

    public record FriendEntry(
        Long friendshipId,
        Long userId,
        String username,
        String displayName,
        String avatarUrl,
        FriendshipStatus status,
        boolean incoming,
        long publicItemCount,
        Instant since
    ) {}

    public record FriendsOverview(
        List<FriendEntry> friends,
        List<FriendEntry> incomingRequests,
        List<FriendEntry> outgoingRequests
    ) {}

    public record UserSearchResult(
        Long id,
        String username,
        String displayName,
        String avatarUrl,
        String relation // NONE, FRIEND, PENDING_OUT, PENDING_IN
    ) {}
}
