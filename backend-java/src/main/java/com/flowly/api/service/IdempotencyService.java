package com.flowly.api.service;

import com.flowly.api.model.entity.IdempotencyRecord;
import com.flowly.api.repository.IdempotencyKeyRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.Optional;

@Service
@Slf4j
@RequiredArgsConstructor
public class IdempotencyService {

    public static final String STATUS_IN_PROGRESS = "IN_PROGRESS";
    public static final String STATUS_COMPLETED = "COMPLETED";
    private static final Duration KEY_TTL = Duration.ofHours(72);

    private final IdempotencyKeyRepository repository;

    public enum AcquireOutcome {
        ACQUIRED,
        REPLAY,
        CONFLICT_IN_PROGRESS,
        PAYLOAD_MISMATCH
    }

    public record AcquireResult(
            AcquireOutcome outcome,
            Integer responseStatus,
            String responseBody
    ) {
        public static AcquireResult acquired() {
            return new AcquireResult(AcquireOutcome.ACQUIRED, null, null);
        }

        public static AcquireResult replay(Integer responseStatus, String responseBody) {
            return new AcquireResult(AcquireOutcome.REPLAY, responseStatus, responseBody);
        }

        public static AcquireResult conflictInProgress() {
            return new AcquireResult(AcquireOutcome.CONFLICT_IN_PROGRESS, null, null);
        }

        public static AcquireResult payloadMismatch() {
            return new AcquireResult(AcquireOutcome.PAYLOAD_MISMATCH, null, null);
        }
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public AcquireResult tryAcquire(
            String userKeycloakId,
            String idempotencyKey,
            String requestPath,
            String requestHash
    ) {
        OffsetDateTime now = OffsetDateTime.now();
        OffsetDateTime expiresAt = now.plus(KEY_TTL);

        int inserted = repository.insertInProgress(
                userKeycloakId, idempotencyKey, requestPath, requestHash, now, expiresAt
        );
        if (inserted > 0) {
            return AcquireResult.acquired();
        }

        Optional<IdempotencyRecord> existingOpt =
                repository.findByUserKeycloakIdAndIdempotencyKey(userKeycloakId, idempotencyKey);
        if (existingOpt.isEmpty()) {
            // Rare race: row was deleted right after conflict — retry insert once
            int retried = repository.insertInProgress(
                    userKeycloakId, idempotencyKey, requestPath, requestHash, now, expiresAt
            );
            return retried > 0 ? AcquireResult.acquired() : AcquireResult.conflictInProgress();
        }

        IdempotencyRecord existing = existingOpt.get();
        if (existing.getExpiresAt().isBefore(now)) {
            repository.deleteByUserKeycloakIdAndIdempotencyKey(userKeycloakId, idempotencyKey);
            repository.flush();
            int retried = repository.insertInProgress(
                    userKeycloakId, idempotencyKey, requestPath, requestHash, now, expiresAt
            );
            return retried > 0 ? AcquireResult.acquired() : AcquireResult.conflictInProgress();
        }

        if (!existing.getRequestPath().equals(requestPath)
                || !existing.getRequestHash().equals(requestHash)) {
            return AcquireResult.payloadMismatch();
        }

        if (STATUS_COMPLETED.equals(existing.getStatus()) && existing.getResponseStatus() != null) {
            return AcquireResult.replay(
                    existing.getResponseStatus(),
                    existing.getResponseBody() != null ? existing.getResponseBody() : ""
            );
        }

        return AcquireResult.conflictInProgress();
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void complete(String userKeycloakId, String idempotencyKey, int responseStatus, String responseBody) {
        repository.markCompleted(userKeycloakId, idempotencyKey, responseStatus, responseBody);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void releaseOnFailure(String userKeycloakId, String idempotencyKey) {
        repository.deleteByUserKeycloakIdAndIdempotencyKey(userKeycloakId, idempotencyKey);
    }

    @Transactional
    public void deleteByUser(String userKeycloakId) {
        repository.deleteByUserKeycloakId(userKeycloakId);
    }

    @Scheduled(fixedDelay = 3_600_000L, initialDelay = 60_000L)
    @Transactional
    public void purgeExpiredKeys() {
        int removed = repository.deleteByExpiresAtBefore(OffsetDateTime.now());
        if (removed > 0) {
            log.info("Idempotency cleanup: удалено просроченных ключей: {}", removed);
        }
    }
}

