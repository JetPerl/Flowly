package com.flowly.api.service.impl;

import com.flowly.api.model.entity.User;
import com.flowly.api.repository.OperationRepository;
import com.flowly.api.repository.UserRepository;
import com.flowly.api.security.CurrentUserResolver;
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
    FileStorageService fileStorageService;
    CurrentUserResolver currentUserResolver;

    @Override
    @PreAuthorize("hasRole('INTERNAL_SERVICE')")
    @Transactional
    public void deleteUserByKeycloakId(UUID keycloakId) {
        if (keycloakId == null) {
            throw new IllegalArgumentException("Идентификатор keycloakId не может быть пустым");
        }
        String normalizedKeycloakId = keycloakId.toString();

        Optional<User> existing = userRepository.findByKeycloakId(normalizedKeycloakId);
        if (existing.isEmpty()) {
            currentUserResolver.evict(normalizedKeycloakId);
            log.info("Внутреннее удаление: пользователь с keycloakId={} не найден (идемпотентно)", normalizedKeycloakId);
            return;
        }

        User user = existing.get();
        List<String> photoUrls = operationRepository.findPhotoUrlsByUserId(user.getId());

        userRepository.delete(user);
        userRepository.flush();
        currentUserResolver.evict(normalizedKeycloakId);

        scheduleFileCleanup(photoUrls);
        log.info("Внутреннее удаление: удалены данные пользователя id={}, keycloakId={}, файлов чеков={}",
                user.getId(), normalizedKeycloakId, photoUrls.size());
    }

    private void scheduleFileCleanup(List<String> photoUrls) {
        if (photoUrls == null || photoUrls.isEmpty()) {
            return;
        }
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    fileStorageService.deleteFilesSafely(photoUrls);
                }
            });
        } else {
            fileStorageService.deleteFilesSafely(photoUrls);
        }
    }
}
