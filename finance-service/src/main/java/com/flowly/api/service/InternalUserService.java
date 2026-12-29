package com.flowly.api.service;

import java.time.Instant;
import java.util.UUID;

public interface InternalUserService {

    /**
     * Идемпотентно удаляет локальный профиль пользователя и все его финансовые данные
     * (счета, операции, категории, метки, файлы чеков) по каноническому идентификатору Keycloak {@code sub}.
     */
    void deleteUserByKeycloakId(UUID keycloakId);

    /**
     * Фиксирует отметку времени {@code tokens_revoked_before} для мгновенного отклонения
     * пользовательских access-токенов, выпущенных до указанного момента.
     */
    void revokeUserTokens(UUID keycloakId, Instant revokedBefore);
}

