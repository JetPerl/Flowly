package com.flowly.api.service.impl;

import com.flowly.api.model.entity.User;
import com.flowly.api.repository.OperationRepository;
import com.flowly.api.repository.UserRepository;
import com.flowly.api.security.CurrentUserResolver;
import com.flowly.api.service.FileStorageService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@DisplayName("Модульные тесты внутреннего M2M удаления пользователя (InternalUserServiceImpl)")
class InternalUserServiceImplTest {

    @Mock
    UserRepository userRepository;
    @Mock
    OperationRepository operationRepository;
    @Mock
    FileStorageService fileStorageService;
    @Mock
    CurrentUserResolver currentUserResolver;

    InternalUserServiceImpl service;

    @BeforeEach
    void setUp() {
        service = new InternalUserServiceImpl(
                userRepository,
                operationRepository,
                fileStorageService,
                currentUserResolver
        );
    }

    @Test
    @DisplayName("Удаляет пользователя, чистит кэш и удаляет привязанные файлы чеков")
    void deleteUserByKeycloakId_deletesUserFilesAndEvictsCache() {
        UUID keycloakId = UUID.fromString("550e8400-e29b-41d4-a716-446655440000");
        User user = User.builder().id(10).keycloakId(keycloakId.toString()).email("u@flowly.dev").build();
        List<String> photos = List.of("/uploads/operations/a.jpg", "/uploads/operations/b.jpg");

        when(userRepository.findByKeycloakId(keycloakId.toString())).thenReturn(Optional.of(user));
        when(operationRepository.findPhotoUrlsByUserId(10)).thenReturn(photos);

        service.deleteUserByKeycloakId(keycloakId);

        verify(userRepository).delete(user);
        verify(userRepository).flush();
        verify(currentUserResolver).evict(keycloakId.toString());
        verify(fileStorageService).deleteFilesSafely(photos);
    }

    @Test
    @DisplayName("Идемпотентно завершается без ошибки, если пользователь отсутствует в БД")
    void deleteUserByKeycloakId_isIdempotentWhenUserAbsent() {
        UUID keycloakId = UUID.fromString("11111111-1111-1111-1111-111111111111");
        when(userRepository.findByKeycloakId(keycloakId.toString())).thenReturn(Optional.empty());

        service.deleteUserByKeycloakId(keycloakId);

        verify(currentUserResolver).evict(keycloakId.toString());
        verify(userRepository, never()).delete(org.mockito.ArgumentMatchers.any());
        verifyNoInteractions(operationRepository, fileStorageService);
    }

    @Test
    @DisplayName("Null keycloakId вызывает IllegalArgumentException")
    void deleteUserByKeycloakId_throwsOnNullId() {
        assertThrows(IllegalArgumentException.class, () -> service.deleteUserByKeycloakId(null));
    }
}

