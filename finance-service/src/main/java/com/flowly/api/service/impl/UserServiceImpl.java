package com.flowly.api.service.impl;

import com.flowly.api.exception.BusinessValidationException;
import com.flowly.api.mapper.UserMapper;
import com.flowly.api.model.dto.UserDto;
import com.flowly.api.model.entity.User;
import com.flowly.api.model.request.user.UserUpdateRequest;
import com.flowly.api.repository.UserRepository;
import com.flowly.api.security.CurrentUserResolver;
import com.flowly.api.service.FileStorageService;
import com.flowly.api.service.UserService;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDate;
import java.util.Locale;

@Service
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class UserServiceImpl implements UserService {

    private static final LocalDate MIN_BIRTH_DATE = LocalDate.of(1900, 1, 1);

    UserRepository userRepository;
    UserMapper userMapper;
    CurrentUserResolver currentUserResolver;
    FileStorageService fileStorageService;

    @Override
    @Transactional(readOnly = true)
    public UserDto getCurrentUser() {
        User user = currentUserResolver.getCurrentUser();
        return userMapper.toDto(user);
    }

    @Override
    @Transactional
    public UserDto updateCurrentUser(UserUpdateRequest request) {
        User user = currentUserResolver.getCurrentUser();

        if (request.baseCurrency() != null && !request.baseCurrency().isBlank()) {
            user.setBaseCurrency(request.baseCurrency().trim().toUpperCase(Locale.ROOT));
        }

        if (request.fullName() != null) {
            String trimmed = request.fullName().trim();
            user.setFullName(trimmed.isEmpty() ? null : trimmed);
        }

        if (request.country() != null) {
            String trimmed = request.country().trim();
            user.setCountry(trimmed.isEmpty() ? null : trimmed);
        }

        if (Boolean.TRUE.equals(request.clearBirthDate())) {
            user.setBirthDate(null);
        } else if (request.birthDate() != null) {
            validateBirthDate(request.birthDate());
            user.setBirthDate(request.birthDate());
        }

        if (Boolean.TRUE.equals(request.clearGender())) {
            user.setGender(null);
        } else if (request.gender() != null) {
            user.setGender(request.gender());
        }

        if (request.onboardingCompleted() != null) {
            user.setOnboardingCompleted(request.onboardingCompleted());
        }

        User saved = userRepository.save(user);
        return userMapper.toDto(saved);
    }

    @Override
    @Transactional
    public UserDto uploadAvatar(MultipartFile file) {
        User user = currentUserResolver.getCurrentUser();
        String previousAvatarUrl = user.getAvatarUrl();
        String newAvatarUrl = fileStorageService.storeAvatar(user.getKeycloakId(), file);

        try {
            user.setAvatarUrl(newAvatarUrl);
            User saved = userRepository.saveAndFlush(user);
            scheduleAvatarCleanup(previousAvatarUrl);
            return userMapper.toDto(saved);
        } catch (RuntimeException ex) {
            fileStorageService.deleteAvatarSafely(newAvatarUrl);
            throw ex;
        }
    }

    @Override
    @Transactional
    public UserDto deleteAvatar() {
        User user = currentUserResolver.getCurrentUser();
        String previousAvatarUrl = user.getAvatarUrl();

        user.setAvatarUrl(null);
        User saved = userRepository.saveAndFlush(user);
        scheduleAvatarCleanup(previousAvatarUrl);
        return userMapper.toDto(saved);
    }

    private void validateBirthDate(LocalDate birthDate) {
        if (birthDate.isAfter(LocalDate.now())) {
            throw new BusinessValidationException("Дата рождения не может быть в будущем");
        }
        if (birthDate.isBefore(MIN_BIRTH_DATE)) {
            throw new BusinessValidationException("Дата рождения не может быть раньше 01.01.1900");
        }
    }

    private void scheduleAvatarCleanup(String avatarUrl) {
        if (avatarUrl == null || avatarUrl.isBlank()) {
            return;
        }
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    fileStorageService.deleteAvatarSafely(avatarUrl);
                }
            });
        } else {
            fileStorageService.deleteAvatarSafely(avatarUrl);
        }
    }
}
