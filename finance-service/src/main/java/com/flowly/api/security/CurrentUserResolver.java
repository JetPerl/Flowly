package com.flowly.api.security;

import com.flowly.api.exception.ConflictException;
import com.flowly.api.exception.ResourceNotFoundException;
import com.flowly.api.model.entity.User;
import com.flowly.api.repository.UserRepository;
import com.flowly.api.utils.SecurityUtils;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionOperations;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Определяет локального пользователя в БД по каноническому идентификатору Keycloak {@code sub}
 * и выполняет атомарный JIT (Just-In-Time) provisioning профиля при первом обращении.
 *
 * <p>Вставка нового профиля выполняется в отдельной {@code REQUIRES_NEW} read-write транзакции,
 * чтобы безопасно отрабатывать даже из {@code @Transactional(readOnly = true)} методов.</p>
 */
@Component
@Slf4j
public class CurrentUserResolver {

    private static final Duration CACHE_TTL = Duration.ofSeconds(60);
    private static final int MAX_CACHE_ENTRIES = 10_000;

    private final UserRepository userRepository;
    private final TransactionOperations requiresNewTx;
    private final String defaultBaseCurrency;
    private final ConcurrentHashMap<String, CachedUserId> userIdCache = new ConcurrentHashMap<>();

    @Autowired
    public CurrentUserResolver(
            UserRepository userRepository,
            PlatformTransactionManager transactionManager,
            @Value("${app.users.default-base-currency:USD}") String defaultBaseCurrency
    ) {
        this(userRepository, buildRequiresNewTemplate(transactionManager), defaultBaseCurrency);
    }

    CurrentUserResolver(
            UserRepository userRepository,
            TransactionOperations requiresNewTx,
            String defaultBaseCurrency
    ) {
        this.userRepository = userRepository;
        this.requiresNewTx = requiresNewTx;
        this.defaultBaseCurrency = normalizeCurrency(defaultBaseCurrency);
    }

    public Integer getCurrentUserId() {
        String keycloakId = SecurityUtils.getCurrentKeycloakId();
        String email = SecurityUtils.getCurrentUserEmail();
        return resolveUserId(keycloakId, email);
    }

    public User getCurrentUser() {
        String keycloakId = SecurityUtils.getCurrentKeycloakId();
        String email = SecurityUtils.getCurrentUserEmail();
        Integer userId = resolveUserId(keycloakId, email);

        Optional<User> existing = userRepository.findById(userId);
        if (existing.isPresent()) {
            return existing.get();
        }

        // Запись могла быть удалена параллельно — сбрасываем кэш и переразрешаем профиль
        evict(keycloakId);
        Integer refreshedUserId = resolveUserId(keycloakId, email);
        return userRepository.findById(refreshedUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Пользователь с ID " + refreshedUserId + " не найден"));
    }

    public Integer resolveUserId(String keycloakId, String rawEmail) {
        if (keycloakId == null || keycloakId.isBlank()) {
            throw new IllegalStateException("В JWT токене отсутствует идентификатор субъекта (sub)");
        }
        String normalizedKeycloakId = keycloakId.trim();

        Integer cached = getCachedUserId(normalizedKeycloakId);
        if (cached != null) {
            return cached;
        }

        Optional<User> existing = userRepository.findByKeycloakId(normalizedKeycloakId);
        if (existing.isPresent()) {
            Integer id = existing.get().getId();
            putCachedUserId(normalizedKeycloakId, id);
            return id;
        }

        Integer provisionedId = provisionUserInNewTransaction(normalizedKeycloakId, rawEmail);
        putCachedUserId(normalizedKeycloakId, provisionedId);
        return provisionedId;
    }

    public void evict(String keycloakId) {
        if (keycloakId != null && !keycloakId.isBlank()) {
            userIdCache.remove(keycloakId.trim());
        }
    }

    private Integer provisionUserInNewTransaction(String keycloakId, String rawEmail) {
        String normalizedEmail = normalizeEmail(rawEmail);
        if (normalizedEmail == null) {
            throw new IllegalStateException("В JWT токене отсутствует email для создания профиля пользователя");
        }

        Integer userId = requiresNewTx.execute(status -> {
            Optional<User> byKeycloak = userRepository.findByKeycloakId(keycloakId);
            if (byKeycloak.isPresent()) {
                return byKeycloak.get().getId();
            }

            Optional<User> byEmail = userRepository.findByEmail(normalizedEmail);
            if (byEmail.isPresent()) {
                User legacyUser = byEmail.get();
                if (legacyUser.getKeycloakId() == null || legacyUser.getKeycloakId().isBlank()) {
                    legacyUser.setKeycloakId(keycloakId);
                    userRepository.saveAndFlush(legacyUser);
                    log.info("Привязан keycloakId={} к существующему профилю id={}", keycloakId, legacyUser.getId());
                    return legacyUser.getId();
                }
                if (keycloakId.equals(legacyUser.getKeycloakId())) {
                    return legacyUser.getId();
                }
                throw new ConflictException("Пользователь с адресом " + normalizedEmail + " уже привязан к другой учётной записи");
            }

            int inserted = userRepository.insertIfAbsent(keycloakId, normalizedEmail, defaultBaseCurrency);
            if (inserted > 0) {
                log.info("JIT provisioning: создан локальный профиль для keycloakId={}", keycloakId);
            }

            return userRepository.findByKeycloakId(keycloakId)
                    .map(User::getId)
                    .orElseThrow(() -> new ConflictException(
                            "Не удалось инициализировать локальный профиль для адреса " + normalizedEmail
                    ));
        });

        if (userId == null) {
            throw new IllegalStateException("Не удалось определить идентификатор пользователя после JIT provisioning");
        }
        return userId;
    }

    private Integer getCachedUserId(String keycloakId) {
        CachedUserId entry = userIdCache.get(keycloakId);
        if (entry == null) {
            return null;
        }
        if (Instant.now().isAfter(entry.expiresAt())) {
            userIdCache.remove(keycloakId, entry);
            return null;
        }
        return entry.userId();
    }

    private void putCachedUserId(String keycloakId, Integer userId) {
        if (userIdCache.size() >= MAX_CACHE_ENTRIES) {
            userIdCache.clear();
        }
        userIdCache.put(keycloakId, new CachedUserId(userId, Instant.now().plus(CACHE_TTL)));
    }

    private static TransactionTemplate buildRequiresNewTemplate(PlatformTransactionManager transactionManager) {
        TransactionTemplate template = new TransactionTemplate(transactionManager);
        template.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        template.setReadOnly(false);
        return template;
    }

    private static String normalizeEmail(String rawEmail) {
        if (rawEmail == null || rawEmail.isBlank()) {
            return null;
        }
        return rawEmail.trim().toLowerCase(Locale.ROOT);
    }

    private static String normalizeCurrency(String rawCurrency) {
        if (rawCurrency == null || rawCurrency.isBlank()) {
            return "USD";
        }
        return rawCurrency.trim().toUpperCase(Locale.ROOT);
    }

    private record CachedUserId(Integer userId, Instant expiresAt) {
    }
}

