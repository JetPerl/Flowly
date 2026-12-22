package com.flowly.api.service.impl;

import com.flowly.api.exception.ResourceNotFoundException;
import com.flowly.api.mapper.UserMapper;
import com.flowly.api.model.dto.UserDto;
import com.flowly.api.model.entity.User;
import com.flowly.api.model.request.user.UserUpdateRequest;
import com.flowly.api.repository.UserRepository;
import com.flowly.api.security.CurrentUserResolver;
import com.flowly.api.support.AbstractServiceTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mapstruct.factory.Mappers;
import org.mockito.Mock;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@DisplayName("Модульные тесты сервиса профиля пользователя (UserServiceImpl)")
class UserServiceImplTest extends AbstractServiceTest {

    @Mock
    UserRepository userRepository;
    @Mock
    CurrentUserResolver currentUserResolver;

    UserServiceImpl userService;

    @BeforeEach
    void setUpService() {
        UserMapper userMapper = Mappers.getMapper(UserMapper.class);
        userService = new UserServiceImpl(userRepository, userMapper, currentUserResolver);
    }

    @Test
    @DisplayName("Получение профиля текущего пользователя возвращает UserDto")
    void getCurrentUser_returnsProfileDto() {
        OffsetDateTime createdAt = OffsetDateTime.of(2026, 10, 1, 12, 0, 0, 0, ZoneOffset.UTC);
        User user = User.builder()
                .id(DEFAULT_USER_ID)
                .keycloakId(DEFAULT_KEYCLOAK_ID)
                .email("user@flowly.dev")
                .baseCurrency("BYN")
                .createdAt(createdAt)
                .build();

        when(currentUserResolver.getCurrentUser()).thenReturn(user);

        UserDto result = userService.getCurrentUser();

        assertEquals(DEFAULT_USER_ID.longValue(), result.id());
        assertEquals("user@flowly.dev", result.email());
        assertEquals("BYN", result.baseCurrency());
        assertEquals(createdAt, result.createdAt());
    }

    @Test
    @DisplayName("Обновление профиля нормализует код базовой валюты к верхнему регистру")
    void updateCurrentUser_normalizesBaseCurrencyToUppercase() {
        User user = User.builder()
                .id(DEFAULT_USER_ID)
                .keycloakId(DEFAULT_KEYCLOAK_ID)
                .email("user@flowly.dev")
                .baseCurrency("USD")
                .build();

        when(currentUserResolver.getCurrentUser()).thenReturn(user);
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        UserDto updated = userService.updateCurrentUser(new UserUpdateRequest("eur"));

        assertEquals("EUR", updated.baseCurrency());
        assertEquals("EUR", user.getBaseCurrency());
    }

    @Test
    @DisplayName("Запрос профиля несуществующего пользователя пробрасывает ResourceNotFoundException")
    void getCurrentUser_throwsWhenUserMissing() {
        when(currentUserResolver.getCurrentUser()).thenThrow(new ResourceNotFoundException("Пользователь не найден"));

        assertThrows(ResourceNotFoundException.class, () -> userService.getCurrentUser());
    }
}
