package com.flowly.media.repository;

import com.flowly.media.model.entity.MediaFile;
import com.flowly.media.model.enums.MediaStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public interface MediaFileRepository extends JpaRepository<MediaFile, UUID> {

    List<MediaFile> findAllByOwnerKeycloakId(String ownerKeycloakId);

    List<MediaFile> findAllByStatusAndCreatedAtBefore(MediaStatus status, OffsetDateTime cutoff);
}

