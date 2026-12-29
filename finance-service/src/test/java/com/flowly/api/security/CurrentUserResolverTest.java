package com.flowly.api.security;

import com.flowly.api.exception.ConflictException;
import com.flowly.api.model.entity.User;
import com.flowly.api.repository.UserRepository;
import com.flowly.api.support.AbstractServiceTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.springframework.transaction.support.TransactionOperations;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@DisplayName("Модульные тесты резолвера текущего пользователя и JIT provisioning (CurrentUserResolver)")
class CurrentUserResolverTest extends AbstractServiceTest {

    @Mock
    UserRepository userRepository;

    CurrentUserResolver resolver;

    @BeforeEach
    void setUp() {
        resolver = new CurrentUserResolver(userRepository, TransactionOperations.withoutTransaction(), "USD");
    }

    @Test
    @DisplayName("Существующий пользователь находится по keycloakId и кэшируется для повторных обращений")
    void resolveUserId_returnsExistingAndCaches() {
        User existing = User.builder().id(42).keycloakId(DEFAULT_KEYCLOAK_ID).email(DEFAULT_USER_EMAIL).build();
        when(userRepository.findByKeycloakId(DEFAULT_KEYCLOAK_ID)).thenReturn(Optional.of(existing));

        Integer first = resolver.getCurrentUserId();
        Integer second = resolver.getCurrentUserId();

        assertEquals(42, first);
        assertEquals(42, second);
        verify(userRepository, times(1)).findByKeycloakId(DEFAULT_KEYCLOAK_ID);
        verify(userRepository, never()).insertIfAbsent(any(), any(), any());
    }

    @Test
    @DisplayName("JIT provisioning: атомарно создаёт профиль для нового keycloakId с нормализованным email")
    void resolveUserId_provisionsNewUserOnFirstRequest() {
        authenticateAs("kc-new-uuid", "  NewUser@Flowly.Dev ");
        User created = User.builder().id(77).keycloakId("kc-new-uuid").email("newuser@flowly.dev").baseCurrency("USD").build();

        when(userRepository.findByKeycloakId("kc-new-uuid"))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(created));
        when(userRepository.findByEmail("newuser@flowly.dev")).thenReturn(Optional.empty());
        when(userRepository.insertIfAbsent("kc-new-uuid", "newuser@flowly.dev", "USD")).thenReturn(1);

        Integer userId = resolver.getCurrentUserId();

        assertEquals(77, userId);
        verify(userRepository).insertIfAbsent("kc-new-uuid", "newuser@flowly.dev", "USD");
    }

    @Test
    @DisplayName("JIT provisioning: корректно переживает конкурентный ON CONFLICT DO NOTHING (inserted=0)")
    void resolveUserId_handlesConcurrentInsertConflictGracefully() {
        authenticateAs("kc-race-uuid", "race@flowly.dev");
        User concurrentlyCreated = User.builder().id(88).keycloakId("kc-race-uuid").email("race@flowly.dev").build();

        when(userRepository.findByKeycloakId("kc-race-uuid"))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(concurrentlyCreated));
        when(userRepository.findByEmail("race@flowly.dev")).thenReturn(Optional.empty());
        when(userRepository.insertIfAbsent("kc-race-uuid", "race@flowly.dev", "USD")).thenReturn(0);

        Integer userId = resolver.getCurrentUserId();

        assertEquals(88, userId);
    }

    @Test
    @DisplayName("Мягкая миграция: привязывает keycloakId к legacy-профилю с пустым keycloak_id")
    void resolveUserId_backfillsLegacyUserWithoutKeycloakId() {
        authenticateAs("kc-migrated-uuid", "legacy@flowly.dev");
        User legacy = User.builder().id(15).keycloakId(null).email("legacy@flowly.dev").build();

        when(userRepository.findByKeycloakId("kc-migrated-uuid")).thenReturn(Optional.empty());
        when(userRepository.findByEmail("legacy@flowly.dev")).thenReturn(Optional.of(legacy));
        when(userRepository.saveAndFlush(legacy)).thenReturn(legacy);

        Integer userId = resolver.getCurrentUserId();

        assertEquals(15, userId);
        assertEquals("kc-migrated-uuid", legacy.getKeycloakId());
        verify(userRepository).saveAndFlush(legacy);
        verify(userRepository, never()).insertIfAbsent(any(), any(), any());
    }

    @Test
    @DisplayName("Конфликт email: выбрасывает ConflictException если email привязан к другому keycloakId")
    void resolveUserId_throwsConflictWhenEmailBelongsToAnotherKeycloakId() {
        authenticateAs("kc-attacker-uuid", "victim@flowly.dev");
        User victim = User.builder().id(19).keycloakId("kc-victim-uuid").email("victim@flowly.dev").build();

        when(userRepository.findByKeycloakId("kc-attacker-uuid")).thenReturn(Optional.empty());
        when(userRepository.findByEmail("victim@flowly.dev")).thenReturn(Optional.of(victim));

        assertThrows(ConflictException.class, () -> resolver.getCurrentUserId());
        verify(userRepository, never()).insertIfAbsent(any(), any(), any());
    }

    @Test
    @DisplayName("evict сбрасывает закэшированный keycloakId")
    void evict_invalidatesCachedEntry() {
        User existing = User.builder().id(42).keycloakId(DEFAULT_KEYCLOAK_ID).email(DEFAULT_USER_EMAIL).build();
        when(userRepository.findByKeycloakId(DEFAULT_KEYCLOAK_ID)).thenReturn(Optional.of(existing));

        assertEquals(42, resolver.getCurrentUserId());
        resolver.evict(DEFAULT_KEYCLOAK_ID);
        assertEquals(42, resolver.getCurrentUserId());

        verify(userRepository, times(2)).findByKeycloakId(DEFAULT_KEYCLOAK_ID);
    }
}

