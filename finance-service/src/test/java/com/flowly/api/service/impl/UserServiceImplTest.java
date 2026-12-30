package com.flowly.api.service.impl;

import com.flowly.api.exception.BusinessValidationException;
import com.flowly.api.exception.ResourceNotFoundException;
import com.flowly.api.mapper.UserMapper;
import com.flowly.api.model.dto.UserDto;
import com.flowly.api.model.entity.User;
import com.flowly.api.model.enums.Gender;
import com.flowly.api.model.request.user.UserUpdateRequest;
import com.flowly.api.repository.UserRepository;
import com.flowly.api.security.CurrentUserResolver;
import com.flowly.api.service.FileStorageService;
import com.flowly.api.support.AbstractServiceTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mapstruct.factory.Mappers;
import org.mockito.Mock;
import org.springframework.mock.web.MockMultipartFile;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@DisplayName("Модульные тесты сервиса профиля пользователя (UserServiceImpl)")
class UserServiceImplTest extends AbstractServiceTest {

    @Mock
    UserRepository userRepository;
    @Mock
    CurrentUserResolver currentUserResolver;
    @Mock
    FileStorageService fileStorageService;

    UserServiceImpl userService;

    @BeforeEach
    void setUpService() {
        UserMapper userMapper = Mappers.getMapper(UserMapper.class);
        userService = new UserServiceImpl(userRepository, userMapper, currentUserResolver, fileStorageService);
    }

    @Test
    @DisplayName("Получение профиля текущего пользователя возвращает все поля UserDto")
    void getCurrentUser_returnsProfileDto() {
        OffsetDateTime createdAt = OffsetDateTime.of(2026, 10, 1, 12, 0, 0, 0, ZoneOffset.UTC);
        LocalDate birthDate = LocalDate.of(2000, 5, 14);
        User user = User.builder()
                .id(DEFAULT_USER_ID)
                .keycloakId(DEFAULT_KEYCLOAK_ID)
                .email("user@flowly.dev")
                .baseCurrency("BYN")
                .fullName("Илья Бурнас")
                .birthDate(birthDate)
                .gender(Gender.MALE)
                .country("Беларусь")
                .avatarUrl("/uploads/avatars/a.jpg")
                .onboardingCompleted(true)
                .createdAt(createdAt)
                .build();

        when(currentUserResolver.getCurrentUser()).thenReturn(user);

        UserDto result = userService.getCurrentUser();

        assertEquals(DEFAULT_USER_ID.longValue(), result.id());
        assertEquals("user@flowly.dev", result.email());
        assertEquals("BYN", result.baseCurrency());
        assertEquals("Илья Бурнас", result.fullName());
        assertEquals(birthDate, result.birthDate());
        assertEquals(Gender.MALE, result.gender());
        assertEquals("Беларусь", result.country());
        assertEquals("/uploads/avatars/a.jpg", result.avatarUrl());
        assertEquals(Boolean.TRUE, result.onboardingCompleted());
        assertEquals(createdAt, result.createdAt());
    }

    @Test
    @DisplayName("Обновление профиля нормализует базовую валюту, сохраняет поля и не меняет email")
    void updateCurrentUser_updatesProfileFields() {
        User user = User.builder()
                .id(DEFAULT_USER_ID)
                .keycloakId(DEFAULT_KEYCLOAK_ID)
                .email("user@flowly.dev")
                .baseCurrency("USD")
                .build();

        when(currentUserResolver.getCurrentUser()).thenReturn(user);
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        LocalDate birthDate = LocalDate.of(1999, 8, 20);
        UserDto updated = userService.updateCurrentUser(new UserUpdateRequest(
                "eur",
                "  Илья Бурнас  ",
                birthDate,
                Gender.MALE,
                "  Беларусь ",
                null,
                null,
                true
        ));

        assertEquals("user@flowly.dev", updated.email());
        assertEquals("EUR", updated.baseCurrency());
        assertEquals("Илья Бурнас", updated.fullName());
        assertEquals(birthDate, updated.birthDate());
        assertEquals(Gender.MALE, updated.gender());
        assertEquals("Беларусь", updated.country());
        assertEquals(Boolean.TRUE, updated.onboardingCompleted());
    }

    @Test
    @DisplayName("Очистка опциональных полей профиля сбрасывает значения в null")
    void updateCurrentUser_clearsOptionalFields() {
        User user = User.builder()
                .id(DEFAULT_USER_ID)
                .keycloakId(DEFAULT_KEYCLOAK_ID)
                .email("user@flowly.dev")
                .baseCurrency("BYN")
                .fullName("Имя")
                .birthDate(LocalDate.of(1995, 1, 1))
                .gender(Gender.FEMALE)
                .country("Польша")
                .build();

        when(currentUserResolver.getCurrentUser()).thenReturn(user);
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        UserDto updated = userService.updateCurrentUser(new UserUpdateRequest(
                null,
                "   ",
                null,
                null,
                "",
                true,
                true,
                null
        ));

        assertNull(updated.fullName());
        assertNull(updated.birthDate());
        assertNull(updated.gender());
        assertNull(updated.country());
    }

    @Test
    @DisplayName("Отклоняет дату рождения в будущем и раньше 1900-01-01")
    void updateCurrentUser_validatesBirthDateRange() {
        User user = User.builder().id(DEFAULT_USER_ID).email("u@flowly.dev").build();
        when(currentUserResolver.getCurrentUser()).thenReturn(user);

        assertThrows(
                BusinessValidationException.class,
                () -> userService.updateCurrentUser(new UserUpdateRequest(
                        null, null, LocalDate.now().plusDays(1), null, null, null, null, null
                ))
        );

        assertThrows(
                BusinessValidationException.class,
                () -> userService.updateCurrentUser(new UserUpdateRequest(
                        null, null, LocalDate.of(1899, 12, 31), null, null, null, null, null
                ))
        );
    }

    @Test
    @DisplayName("uploadAvatar сохраняет новый файл и удаляет предыдущий")
    void uploadAvatar_replacesPreviousAvatar() {
        User user = User.builder()
                .id(DEFAULT_USER_ID)
                .keycloakId("kc-1")
                .email("u@flowly.dev")
                .avatarUrl("/api/v1/media/old")
                .build();
        MockMultipartFile file = new MockMultipartFile("file", "new.jpg", "image/jpeg", new byte[]{1, 2, 3});

        when(currentUserResolver.getCurrentUser()).thenReturn(user);
        when(fileStorageService.storeAvatar("kc-1", file)).thenReturn("/api/v1/media/new");
        when(userRepository.saveAndFlush(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        UserDto updated = userService.uploadAvatar(file);

        assertEquals("/api/v1/media/new", updated.avatarUrl());
        verify(fileStorageService).deleteAvatarSafely("/api/v1/media/old");
    }

    @Test
    @DisplayName("uploadAvatar удаляет новый файл при ошибке сохранения в БД")
    void uploadAvatar_cleansUpNewFileOnDbFailure() {
        User user = User.builder().id(DEFAULT_USER_ID).keycloakId("kc-1").email("u@flowly.dev").build();
        MockMultipartFile file = new MockMultipartFile("file", "new.jpg", "image/jpeg", new byte[]{1, 2, 3});

        when(currentUserResolver.getCurrentUser()).thenReturn(user);
        when(fileStorageService.storeAvatar("kc-1", file)).thenReturn("/api/v1/media/new");
        when(userRepository.saveAndFlush(any(User.class))).thenThrow(new RuntimeException("db error"));

        assertThrows(RuntimeException.class, () -> userService.uploadAvatar(file));
        verify(fileStorageService).deleteAvatarSafely("/api/v1/media/new");
    }

    @Test
    @DisplayName("deleteAvatar очищает avatarUrl и удаляет файл")
    void deleteAvatar_clearsUrlAndDeletesFile() {
        User user = User.builder()
                .id(DEFAULT_USER_ID)
                .email("u@flowly.dev")
                .avatarUrl("/uploads/avatars/old.jpg")
                .build();

        when(currentUserResolver.getCurrentUser()).thenReturn(user);
        when(userRepository.saveAndFlush(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        UserDto updated = userService.deleteAvatar();

        assertNull(updated.avatarUrl());
        verify(fileStorageService).deleteAvatarSafely("/uploads/avatars/old.jpg");
    }

    @Test
    @DisplayName("Запрос профиля несуществующего пользователя пробрасывает ResourceNotFoundException")
    void getCurrentUser_throwsWhenUserMissing() {
        when(currentUserResolver.getCurrentUser()).thenThrow(new ResourceNotFoundException("Пользователь не найден"));

        assertThrows(ResourceNotFoundException.class, () -> userService.getCurrentUser());
    }
}
