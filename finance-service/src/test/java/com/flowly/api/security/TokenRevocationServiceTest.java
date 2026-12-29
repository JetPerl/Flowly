package com.flowly.api.security;

import com.flowly.api.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@DisplayName("Модульные тесты проверки отзыва токенов (TokenRevocationService)")
class TokenRevocationServiceTest {

    @Mock
    UserRepository userRepository;

    TokenRevocationService service;

    @BeforeEach
    void setUp() {
        service = new TokenRevocationService(userRepository);
    }

    @Test
    @DisplayName("Токен разрешён, если tokens_revoked_before не задан")
    void allowsTokenWhenNoRevocationTimestamp() {
        when(userRepository.findTokensRevokedBeforeByKeycloakId("kc-1")).thenReturn(Optional.empty());

        assertFalse(service.isTokenRevoked("kc-1", Instant.parse("2026-12-23T19:00:00Z")));
        assertFalse(service.isTokenRevoked("kc-1", Instant.parse("2026-12-23T19:05:00Z")));
        verify(userRepository, times(1)).findTokensRevokedBeforeByKeycloakId("kc-1");
    }

    @Test
    @DisplayName("Отклоняет только токены с iat строго меньше tokens_revoked_before (и iat == null)")
    void rejectsTokensIssuedBeforeCutoff() {
        Instant cutoff = Instant.parse("2026-12-23T19:10:00Z");
        when(userRepository.findTokensRevokedBeforeByKeycloakId("kc-2"))
                .thenReturn(Optional.of(OffsetDateTime.ofInstant(cutoff, ZoneOffset.UTC)));

        assertTrue(service.isTokenRevoked("kc-2", Instant.parse("2026-12-23T19:09:59Z")));
        assertTrue(service.isTokenRevoked("kc-2", null));
        assertFalse(service.isTokenRevoked("kc-2", cutoff));
        assertFalse(service.isTokenRevoked("kc-2", Instant.parse("2026-12-23T19:10:01Z")));
    }

    @Test
    @DisplayName("recordRevocation монотонно обновляет кэш без запроса к БД")
    void recordRevocationUpdatesCacheMonotonically() {
        Instant t1 = Instant.parse("2026-12-23T19:10:00Z");
        Instant earlier = Instant.parse("2026-12-23T19:05:00Z");

        service.recordRevocation("kc-3", t1);
        service.recordRevocation("kc-3", earlier);

        assertTrue(service.isTokenRevoked("kc-3", Instant.parse("2026-12-23T19:09:59Z")));
        assertFalse(service.isTokenRevoked("kc-3", t1));
        verifyNoInteractions(userRepository);
    }
}

