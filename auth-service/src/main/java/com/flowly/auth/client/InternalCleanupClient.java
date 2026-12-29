package com.flowly.auth.client;

import com.flowly.auth.config.DownstreamProperties;
import com.flowly.auth.exception.DownstreamServiceException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import java.time.Instant;
import java.util.Map;

/**
 * M2M клиент для каскадной очистки данных удаляемого пользователя в смежных сервисах
 * (finance-service и опционально кэш analytics-service).
 */
@Component
@Slf4j
public class InternalCleanupClient {

    private final RestClient coreServiceRestClient;
    private final RestClient analyticsServiceRestClient;
    private final RestClient currencyServiceRestClient;
    private final RestClient mediaServiceRestClient;
    private final KeycloakServiceAccountTokenProvider tokenProvider;
    private final boolean analyticsCleanupEnabled;
    private final boolean currencyCleanupEnabled;
    private final boolean mediaCleanupEnabled;

    public InternalCleanupClient(
            @Qualifier("coreServiceRestClient") RestClient coreServiceRestClient,
            @Qualifier("analyticsServiceRestClient") RestClient analyticsServiceRestClient,
            @Qualifier("currencyServiceRestClient") RestClient currencyServiceRestClient,
            @Qualifier("mediaServiceRestClient") RestClient mediaServiceRestClient,
            KeycloakServiceAccountTokenProvider tokenProvider,
            DownstreamProperties props
    ) {
        this.coreServiceRestClient = coreServiceRestClient;
        this.analyticsServiceRestClient = analyticsServiceRestClient;
        this.currencyServiceRestClient = currencyServiceRestClient;
        this.mediaServiceRestClient = mediaServiceRestClient;
        this.tokenProvider = tokenProvider;
        this.analyticsCleanupEnabled = props.analyticsCleanupEnabled();
        this.currencyCleanupEnabled = props.currencyCleanupEnabled();
        this.mediaCleanupEnabled = props.mediaCleanupEnabled();
    }

    public void deleteCoreUserData(String keycloakId) {
        executeCoreDelete(keycloakId, true);
    }

    /**
     * Best-effort отправка отметки времени отзыва токенов в core backend для мгновенного отклонения
     * ранее выпущенных access-токенов на всех устройствах пользователя.
     */
    public void revokeCoreUserTokens(String keycloakId, Instant revokedBefore) {
        if (keycloakId == null || keycloakId.isBlank() || revokedBefore == null) {
            return;
        }
        try {
            executeCoreRevoke(keycloakId, revokedBefore, true);
        } catch (Exception ex) {
            log.warn("Best-effort отзыв access-токенов в core backend для keycloakId={} не удался: {}",
                    keycloakId, ex.getMessage());
        }
    }

    public void evictAnalyticsUserCacheBestEffort(String keycloakId) {
        if (!analyticsCleanupEnabled) {
            return;
        }
        try {
            String token = tokenProvider.getAccessToken();
            analyticsServiceRestClient.delete()
                    .uri("/internal/v1/analytics/cache/users/{keycloakId}", keycloakId)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                    .retrieve()
                    .toBodilessEntity();
        } catch (Exception ex) {
            log.warn("Best-effort очистка кэша analytics-service для keycloakId={} не удалась: {}",
                    keycloakId, ex.getMessage());
        }
    }

    public void deleteCurrencyUserDataBestEffort(String keycloakId) {
        if (!currencyCleanupEnabled) {
            return;
        }
        try {
            executeCurrencyDelete(keycloakId, true);
        } catch (Exception ex) {
            log.warn("Best-effort очистка валютных настроек в currency-service для keycloakId={} не удалась: {}",
                    keycloakId, ex.getMessage());
        }
    }

    public void deleteMediaUserDataBestEffort(String keycloakId) {
        if (!mediaCleanupEnabled) {
            return;
        }
        try {
            executeMediaDelete(keycloakId, true);
        } catch (Exception ex) {
            log.warn("Best-effort очистка медиафайлов в media-service для keycloakId={} не удалась: {}",
                    keycloakId, ex.getMessage());
        }
    }

    private void executeMediaDelete(String keycloakId, boolean allowAuthRetry) {
        String token = tokenProvider.getAccessToken();
        try {
            mediaServiceRestClient.delete()
                    .uri("/internal/v1/users/{keycloakId}", keycloakId)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == HttpStatus.NOT_FOUND.value()) {
                return;
            }
            if (allowAuthRetry && ex.getStatusCode().value() == HttpStatus.UNAUTHORIZED.value()) {
                log.info("media-service вернул 401; обновляем M2M токен и повторяем удаление keycloakId={}", keycloakId);
                tokenProvider.invalidate();
                executeMediaDelete(keycloakId, false);
                return;
            }
            throw ex;
        }
    }

    private void executeCurrencyDelete(String keycloakId, boolean allowAuthRetry) {
        String token = tokenProvider.getAccessToken();
        try {
            currencyServiceRestClient.delete()
                    .uri("/internal/v1/users/{keycloakId}", keycloakId)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == HttpStatus.NOT_FOUND.value()) {
                return;
            }
            if (allowAuthRetry && ex.getStatusCode().value() == HttpStatus.UNAUTHORIZED.value()) {
                log.info("currency-service вернул 401; обновляем M2M токен и повторяем удаление keycloakId={}", keycloakId);
                tokenProvider.invalidate();
                executeCurrencyDelete(keycloakId, false);
                return;
            }
            throw ex;
        }
    }

    private void executeCoreDelete(String keycloakId, boolean allowAuthRetry) {
        String token = tokenProvider.getAccessToken();
        try {
            coreServiceRestClient.delete()
                    .uri("/internal/v1/users/{keycloakId}", keycloakId)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == HttpStatus.NOT_FOUND.value()) {
                log.info("Core backend вернул 404 при удалении keycloakId={} — считаем очистку выполненной", keycloakId);
                return;
            }
            if (allowAuthRetry && ex.getStatusCode().value() == HttpStatus.UNAUTHORIZED.value()) {
                log.info("Core backend вернул 401; обновляем M2M токен и повторяем удаление keycloakId={}", keycloakId);
                tokenProvider.invalidate();
                executeCoreDelete(keycloakId, false);
                return;
            }
            log.error("Ошибка очистки данных пользователя keycloakId={} в core backend: status={}, body={}",
                    keycloakId, ex.getStatusCode(), ex.getResponseBodyAsString());
            throw new DownstreamServiceException(
                    HttpStatus.BAD_GATEWAY,
                    "Не удалось удалить финансовые данные пользователя. Учётная запись заблокирована — повторите запрос позже",
                    ex
            );
        } catch (RestClientException ex) {
            log.error("Core backend недоступен при удалении keycloakId={}: {}", keycloakId, ex.getMessage());
            throw new DownstreamServiceException(
                    HttpStatus.BAD_GATEWAY,
                    "Не удалось удалить финансовые данные пользователя. Учётная запись заблокирована — повторите запрос позже",
                    ex
            );
        }
    }

    private void executeCoreRevoke(String keycloakId, Instant revokedBefore, boolean allowAuthRetry) {
        String token = tokenProvider.getAccessToken();
        try {
            coreServiceRestClient.post()
                    .uri("/internal/v1/users/{keycloakId}/revoke-tokens", keycloakId)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                    .body(Map.of("revokedBefore", revokedBefore.toString()))
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientResponseException ex) {
            if (allowAuthRetry && ex.getStatusCode().value() == HttpStatus.UNAUTHORIZED.value()) {
                log.info("Core backend вернул 401; обновляем M2M токен и повторяем отзыв токенов keycloakId={}", keycloakId);
                tokenProvider.invalidate();
                executeCoreRevoke(keycloakId, revokedBefore, false);
                return;
            }
            throw ex;
        }
    }
}

