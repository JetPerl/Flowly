package com.flowly.api.security;

import com.flowly.api.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Проверяет, был ли пользовательский JWT отозван глобально (logout-all / смена пароля / удаление аккаунта).
 */
@Component
@RequiredArgsConstructor
public class TokenRevocationService {

    private static final Duration CACHE_TTL = Duration.ofSeconds(30);
    private static final int MAX_CACHE_ENTRIES = 10_000;

    private final UserRepository userRepository;
    private final ConcurrentHashMap<String, CachedRevocation> cache = new ConcurrentHashMap<>();

    public boolean isTokenRevoked(String keycloakId, Instant issuedAt) {
        if (keycloakId == null || keycloakId.isBlank()) {
            return false;
        }
        String normalizedKeycloakId = keycloakId.trim();
        Instant revokedBefore = getRevokedBefore(normalizedKeycloakId);
        if (revokedBefore == null) {
            return false;
        }
        if (issuedAt == null) {
            return true;
        }
        return issuedAt.isBefore(revokedBefore);
    }

    public void recordRevocation(String keycloakId, Instant revokedBefore) {
        if (keycloakId == null || keycloakId.isBlank() || revokedBefore == null) {
            return;
        }
        String normalizedKeycloakId = keycloakId.trim();
        if (cache.size() >= MAX_CACHE_ENTRIES) {
            cache.clear();
        }
        Instant expiresAt = Instant.now().plus(CACHE_TTL);
        cache.compute(normalizedKeycloakId, (key, existing) -> {
            if (existing != null && existing.revokedBefore() != null && existing.revokedBefore().isAfter(revokedBefore)) {
                return new CachedRevocation(existing.revokedBefore(), expiresAt);
            }
            return new CachedRevocation(revokedBefore, expiresAt);
        });
    }

    public void evict(String keycloakId) {
        if (keycloakId != null && !keycloakId.isBlank()) {
            cache.remove(keycloakId.trim());
        }
    }

    private Instant getRevokedBefore(String keycloakId) {
        CachedRevocation cached = cache.get(keycloakId);
        Instant now = Instant.now();
        if (cached != null && !now.isAfter(cached.expiresAt())) {
            return cached.revokedBefore();
        }
        if (cached != null) {
            cache.remove(keycloakId, cached);
        }

        Optional<OffsetDateTime> dbValue = userRepository.findTokensRevokedBeforeByKeycloakId(keycloakId);
        Instant revokedBefore = dbValue.map(OffsetDateTime::toInstant).orElse(null);

        if (cache.size() >= MAX_CACHE_ENTRIES) {
            cache.clear();
        }
        cache.put(keycloakId, new CachedRevocation(revokedBefore, now.plus(CACHE_TTL)));
        return revokedBefore;
    }

    private record CachedRevocation(Instant revokedBefore, Instant expiresAt) {
    }
}

