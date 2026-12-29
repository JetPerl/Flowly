package com.flowly.auth.service.impl;

import com.flowly.auth.client.InternalCleanupClient;
import com.flowly.auth.client.KeycloakAuthClient;
import com.flowly.auth.exception.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Map;

/**
 * Единый оркестратор безопасного удаления учётной записи пользователя
 * (используется как при админском удалении, так и при самостоятельном удалении {@code DELETE /api/v1/auth/me}).
 *
 * <ol>
 *     <li>Проверяет существование пользователя в Keycloak.</li>
 *     <li>Отключает учётную запись ({@code enabled=false}) и отзывает все активные сессии.</li>
 *     <li>Идемпотентно удаляет финансовые данные в {@code finance-service} (M2M {@code INTERNAL_SERVICE}).</li>
 *     <li>Выполняет best-effort очистку кэша в {@code analytics-service}.</li>
 *     <li>Удаляет учётную запись из Keycloak.</li>
 * </ol>
 */
@Component
@RequiredArgsConstructor
public class UserDeletionOrchestrator {

    private final KeycloakAuthClient keycloakAuthClient;
    private final InternalCleanupClient internalCleanupClient;

    public void deleteUserAccount(String targetKeycloakId) {
        Map<String, Object> userRepresentation = keycloakAuthClient.getUserRepresentation(targetKeycloakId)
                .orElseThrow(() -> new ResourceNotFoundException("Пользователь с ID " + targetKeycloakId + " не найден"));

        keycloakAuthClient.disableUserAndRevokeSessions(targetKeycloakId, userRepresentation);
        internalCleanupClient.deleteCoreUserData(targetKeycloakId);
        internalCleanupClient.deleteCurrencyUserDataBestEffort(targetKeycloakId);
        internalCleanupClient.deleteMediaUserDataBestEffort(targetKeycloakId);
        internalCleanupClient.evictAnalyticsUserCacheBestEffort(targetKeycloakId);
        keycloakAuthClient.deleteUser(targetKeycloakId);
    }
}

