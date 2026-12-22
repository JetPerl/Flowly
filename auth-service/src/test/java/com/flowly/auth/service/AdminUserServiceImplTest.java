package com.flowly.auth.service;

import com.flowly.auth.audit.SecurityAuditLogger;
import com.flowly.auth.client.InternalCleanupClient;
import com.flowly.auth.client.KeycloakAuthClient;
import com.flowly.auth.exception.BusinessValidationException;
import com.flowly.auth.exception.DownstreamServiceException;
import com.flowly.auth.exception.ResourceNotFoundException;
import com.flowly.auth.service.impl.AdminUserServiceImpl;
import com.flowly.auth.service.impl.UserDeletionOrchestrator;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@DisplayName("Модульные тесты админского удаления пользователей и оркестратора (AdminUserServiceImpl)")
class AdminUserServiceImplTest {

    private static final UUID ADMIN_UUID = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID TARGET_UUID = UUID.fromString("22222222-2222-2222-2222-222222222222");

    @Mock
    private KeycloakAuthClient keycloakAuthClient;
    @Mock
    private InternalCleanupClient internalCleanupClient;
    @Mock
    private SecurityAuditLogger auditLogger;

    private AdminUserServiceImpl service;

    @BeforeEach
    void setUp() {
        UserDeletionOrchestrator orchestrator = new UserDeletionOrchestrator(keycloakAuthClient, internalCleanupClient);
        service = new AdminUserServiceImpl(orchestrator, auditLogger);

        Jwt adminJwt = Jwt.withTokenValue("admin-token")
                .header("alg", "RS256")
                .subject(ADMIN_UUID.toString())
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(300))
                .build();
        SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(adminJwt));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @DisplayName("Выполняет удаление в строгом порядке: disable+logout -> core delete -> analytics evict -> keycloak delete -> audit")
    void deleteUser_executesStepsInSafeOrder() {
        String target = TARGET_UUID.toString();
        Map<String, Object> rep = Map.of("id", target, "enabled", true);
        when(keycloakAuthClient.getUserRepresentation(target)).thenReturn(Optional.of(rep));

        service.deleteUser(TARGET_UUID);

        InOrder order = inOrder(keycloakAuthClient, internalCleanupClient, auditLogger);
        order.verify(keycloakAuthClient).getUserRepresentation(target);
        order.verify(keycloakAuthClient).disableUserAndRevokeSessions(target, rep);
        order.verify(internalCleanupClient).deleteCoreUserData(target);
        order.verify(internalCleanupClient).evictAnalyticsUserCacheBestEffort(target);
        order.verify(keycloakAuthClient).deleteUser(target);
        order.verify(auditLogger).adminUserDeleted(ADMIN_UUID.toString(), target);
    }

    @Test
    @DisplayName("Администратор не может удалить собственный аккаунт (422)")
    void deleteUser_rejectsSelfDelete() {
        assertThrows(BusinessValidationException.class, () -> service.deleteUser(ADMIN_UUID));
        verifyNoInteractions(keycloakAuthClient, internalCleanupClient, auditLogger);
    }

    @Test
    @DisplayName("Выбрасывает ResourceNotFoundException если пользователь не найден в Keycloak")
    void deleteUser_throwsNotFoundWhenMissingInKeycloak() {
        when(keycloakAuthClient.getUserRepresentation(TARGET_UUID.toString())).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> service.deleteUser(TARGET_UUID));
        verifyNoInteractions(internalCleanupClient, auditLogger);
    }

    @Test
    @DisplayName("При ошибке core-сервиса пользователь остаётся заблокирован, но не удаляется из Keycloak")
    void deleteUser_stopsBeforeFinalKeycloakDeleteWhenCoreCleanupFails() {
        String target = TARGET_UUID.toString();
        Map<String, Object> rep = Map.of("id", target, "enabled", true);
        when(keycloakAuthClient.getUserRepresentation(target)).thenReturn(Optional.of(rep));
        doThrow(new DownstreamServiceException(HttpStatus.BAD_GATEWAY, "core down"))
                .when(internalCleanupClient).deleteCoreUserData(target);

        assertThrows(DownstreamServiceException.class, () -> service.deleteUser(TARGET_UUID));

        verify(keycloakAuthClient).disableUserAndRevokeSessions(target, rep);
        verify(keycloakAuthClient, never()).deleteUser(target);
        verifyNoInteractions(auditLogger);
    }
}
