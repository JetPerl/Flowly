package com.flowly.media.service.impl;

import com.flowly.media.config.MediaProperties;
import com.flowly.media.exception.ForbiddenAccessException;
import com.flowly.media.model.dto.MediaDownload;
import com.flowly.media.model.entity.MediaFile;
import com.flowly.media.model.enums.MediaCategory;
import com.flowly.media.model.enums.MediaStatus;
import com.flowly.media.model.response.MediaUploadResponse;
import com.flowly.media.repository.MediaFileRepository;
import com.flowly.media.service.ImageSanitizerService;
import com.flowly.media.storage.ObjectStorageClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@DisplayName("Тесты бизнес-логики MediaServiceImpl")
class MediaServiceImplTest {

    @Mock
    private MediaFileRepository repository;
    @Mock
    private ObjectStorageClient storage;
    @Mock
    private ImageSanitizerService sanitizer;

    private MediaServiceImpl service;

    @BeforeEach
    void setUp() {
        MediaProperties props = new MediaProperties(10_000_000, 5_000_000, 2048, 1024, 24, 3_600_000L);
        service = new MediaServiceImpl(repository, storage, sanitizer, props);
    }

    @Test
    @DisplayName("upload сохраняет файл в S3 и метаданные в БД со статусом PENDING")
    void upload_storesObjectAndMetadata() {
        MockMultipartFile file = new MockMultipartFile("file", "r.jpg", "image/jpeg", new byte[]{1, 2, 3});
        when(sanitizer.sanitize(file, MediaCategory.RECEIPT))
                .thenReturn(new ImageSanitizerService.SanitizedImage(new byte[]{1, 2}, "image/jpeg", "jpg", "abc"));

        MediaUploadResponse res = service.upload("user-1", file, MediaCategory.RECEIPT, false);

        assertTrue(res.url().startsWith("/api/v1/media/"));
        assertEquals("image/jpeg", res.contentType());
        assertEquals(2L, res.sizeBytes());
        verify(storage).putObject(any(), eq(new byte[]{1, 2}), eq("image/jpeg"));

        ArgumentCaptor<MediaFile> captor = ArgumentCaptor.forClass(MediaFile.class);
        verify(repository).saveAndFlush(captor.capture());
        assertEquals(MediaStatus.PENDING, captor.getValue().getStatus());
        assertEquals("user-1", captor.getValue().getOwnerKeycloakId());
    }

    @Test
    @DisplayName("downloadForOwner возвращает байты владельцу и 403 чужому пользователю")
    void downloadForOwner_enforcesOwnership() {
        UUID id = UUID.randomUUID();
        MediaFile entity = MediaFile.builder()
                .id(id)
                .ownerKeycloakId("owner-1")
                .objectKey("receipt/owner-1/" + id + ".jpg")
                .contentType("image/jpeg")
                .sha256("hash")
                .status(MediaStatus.ATTACHED)
                .build();
        when(repository.findById(id)).thenReturn(Optional.of(entity));
        when(storage.getObject(entity.getObjectKey())).thenReturn(Optional.of(new byte[]{9, 8}));

        MediaDownload ok = service.downloadForOwner(id, "owner-1");
        assertArrayEquals(new byte[]{9, 8}, ok.bytes());

        assertThrows(ForbiddenAccessException.class, () -> service.downloadForOwner(id, "intruder-2"));
    }

    @Test
    @DisplayName("attachInternal переводит статус файла в ATTACHED")
    void attachInternal_updatesStatus() {
        UUID id = UUID.randomUUID();
        MediaFile entity = MediaFile.builder().id(id).status(MediaStatus.PENDING).build();
        when(repository.findById(id)).thenReturn(Optional.of(entity));

        service.attachInternal(id);

        assertEquals(MediaStatus.ATTACHED, entity.getStatus());
        verify(repository).save(entity);
    }

    @Test
    @DisplayName("deleteAllForUserInternal и cleanupExpiredPending удаляют файлы из S3 и БД")
    void deleteAndCleanup_removeFromStorageAndDb() {
        MediaFile f1 = MediaFile.builder().id(UUID.randomUUID()).objectKey("k1").status(MediaStatus.PENDING).createdAt(OffsetDateTime.now().minusDays(2)).build();
        when(repository.findAllByOwnerKeycloakId("u1")).thenReturn(List.of(f1));
        when(repository.findAllByStatusAndCreatedAtBefore(eq(MediaStatus.PENDING), any())).thenReturn(List.of(f1));

        service.deleteAllForUserInternal("u1");
        int cleaned = service.cleanupExpiredPending();

        assertEquals(1, cleaned);
        verify(storage, org.mockito.Mockito.times(2)).deleteObject("k1");
    }
}

