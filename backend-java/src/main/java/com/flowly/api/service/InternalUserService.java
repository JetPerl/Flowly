package com.flowly.api.service;

import java.util.UUID;

public interface InternalUserService {

    /**
     * Идемпотентно удаляет локальный профиль пользователя и все его финансовые данные
     * (счета, операции, категории, метки, файлы чеков) по каноническому идентификатору Keycloak {@code sub}.
     */
    void deleteUserByKeycloakId(UUID keycloakId);
}

