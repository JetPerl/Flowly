package com.flowly.api.service.impl;

import com.flowly.api.model.entity.User;
import com.flowly.api.repository.IdempotencyKeyRepository;
import com.flowly.api.repository.OperationRepository;
import com.flowly.api.repository.UserRepository;
import com.flowly.api.security.CurrentUserResolver;
import com.flowly.api.security.TokenRevocationService;
import com.flowly.api.service.FileStorageService;
import com.flowly.api.service.InternalUserService;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
@Slf4j
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class InternalUserServiceImpl implements InternalUserService {

    UserRepository userRepository;
    OperationRepository operationRepository;
    IdempotencyKeyRepository idempotencyKeyRepository;
    FileStorageService fileStorageService;
    CurrentUserResolver currentUserResolver;
    TokenRevocationService tokenRevocationService;

    @Override
    @PreAuthorize("hasRole('INTERNAL_SERVICE')")
    @Transactional
    public void deleteUserByKeycloakId(UUID keycloakId) {
        if (keycloakId == null) {
            throw new IllegalArgumentException("Идентификатор keycloakId не может быть пустым");
        }
        String normalizedKeycloakId = keycloakId.toString();
        idempotencyKeyRepository.deleteByUserKeycloakId(normalizedKeycloakId);
        tokenRevocationService.recordRevocation(
                normalizedKeycloakId,
                Instant.now().truncatedTo(ChronoUnit.SECONDS).plusSeconds(1)
        );

        Optional<User> existing = userRepository.findByKeycloakId(normalizedKeycloakId);
        if (existing.isEmpty()) {
            currentUserResolver.evict(normalizedKeycloakId);
            log.info("Внутреннее удаление: пользователь с keycloakId={} не найден (идемпотентно)", normalizedKeycloakId);
            return;
        }

        User user = existing.get();
        String avatarUrl = user.getAvatarUrl();
        List<String> photoUrls = operationRepository.findPhotoUrlsByUserId(user.getId());

        userRepository.delete(user);
        userRepository.flush();
        currentUserResolver.evict(normalizedKeycloakId);

        scheduleFileCleanup(photoUrls, avatarUrl);
        log.info("Внутреннее удаление: удалены данные пользователя id={}, keycloakId={}, файлов чеков={}",
                user.getId(), normalizedKeycloakId, photoUrls.size());
    }

    @Override
    @PreAuthorize("hasRole('INTERNAL_SERVICE')")
    @Transactional
    public void revokeUserTokens(UUID keycloakId, Instant revokedBefore) {
        if (keycloakId == null) {
            throw new IllegalArgumentException("Идентификатор keycloakId не может быть пустым");
        }
        String normalizedKeycloakId = keycloakId.toString();
        Instant effective = revokedBefore != null
                ? revokedBefore
                : Instant.now().truncatedTo(ChronoUnit.SECONDS).plusSeconds(1);

        Optional<User> existing = userRepository.findByKeycloakId(normalizedKeycloakId);
        if (existing.isPresent()) {
            User user = existing.get();
            if (user.getTokensRevokedBefore() == null
                    || effective.isAfter(user.getTokensRevokedBefore().toInstant())) {
                user.setTokensRevokedBefore(effective.atOffset(ZoneOffset.UTC));
                userRepository.saveAndFlush(user);
            }
        }

        tokenRevocationService.recordRevocation(normalizedKeycloakId, effective);
        log.info("Внутренний отзыв токенов: keycloakId={}, revokedBefore={}", normalizedKeycloakId, effective);
    }

    private void scheduleFileCleanup(List<String> photoUrls, String avatarUrl) {
        boolean hasPhotos = photoUrls != null && !photoUrls.isEmpty();
        boolean hasAvatar = avatarUrl != null && !avatarUrl.isBlank();
        if (!hasPhotos && !hasAvatar) {
            return;
        }
        Runnable cleanup = () -> {
            if (hasPhotos) {
                fileStorageService.deleteFilesSafely(photoUrls);
            }
            if (hasAvatar) {
                fileStorageService.deleteAvatarSafely(avatarUrl);
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    cleanup.run();
                }
            });
        } else {
            cleanup.run();
        }
    }
}
