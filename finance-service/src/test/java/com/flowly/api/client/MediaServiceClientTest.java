package com.flowly.api.client;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withNoContent;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

@DisplayName("Тесты M2M клиента media-service (MediaServiceClient)")
class MediaServiceClientTest {

    private static final String KC_BASE = "http://keycloak:8080";
    private static final String MEDIA_BASE = "http://media-service:8007";

    private MockRestServiceServer kcServer;
    private MockRestServiceServer mediaServer;
    private MediaServiceClient client;

    @BeforeEach
    void setUp() {
        RestClient.Builder kcBuilder = RestClient.builder();
        kcServer = MockRestServiceServer.bindTo(kcBuilder).build();

        RestClient.Builder mediaBuilder = RestClient.builder().baseUrl(MEDIA_BASE);
        mediaServer = MockRestServiceServer.bindTo(mediaBuilder).build();

        KeycloakServiceAccountTokenProvider tokenProvider = new KeycloakServiceAccountTokenProvider(
                kcBuilder.build(), KC_BASE, "flowly", "flowly-backend", "secret"
        );
        client = new MediaServiceClient(mediaBuilder.build(), tokenProvider, true);
    }

    @Test
    @DisplayName("extractMediaId извлекает UUID из /api/v1/media/{id} и игнорирует legacy /uploads/")
    void extractMediaId_parsesMediaUrlsOnly() {
        UUID id = UUID.randomUUID();
        assertEquals(id, MediaServiceClient.extractMediaId("/api/v1/media/" + id));
        assertEquals(id, MediaServiceClient.extractMediaId("http://localhost:8080/api/v1/media/" + id + "?v=1"));
        assertNull(MediaServiceClient.extractMediaId("/uploads/avatars/old.jpg"));
        assertNull(MediaServiceClient.extractMediaId(null));
    }

    @Test
    @DisplayName("uploadAvatar, attachMedia и deleteMediaSafely работают с M2M токеном и 401 retry")
    void m2mOperations_retryOn401() {
        UUID id = UUID.randomUUID();
        String url = "/api/v1/media/" + id;

        kcServer.expect(requestTo(KC_BASE + "/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withSuccess("{\"access_token\":\"old-tok\",\"expires_in\":300}", MediaType.APPLICATION_JSON));
        kcServer.expect(requestTo(KC_BASE + "/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withSuccess("{\"access_token\":\"new-tok\",\"expires_in\":300}", MediaType.APPLICATION_JSON));

        mediaServer.expect(requestTo(MEDIA_BASE + "/internal/v1/media/upload"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer old-tok"))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED));

        mediaServer.expect(requestTo(MEDIA_BASE + "/internal/v1/media/upload"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer new-tok"))
                .andRespond(withSuccess(
                        "{\"id\":\"" + id + "\",\"url\":\"" + url + "\",\"contentType\":\"image/jpeg\",\"sizeBytes\":12}",
                        MediaType.APPLICATION_JSON
                ));

        mediaServer.expect(requestTo(MEDIA_BASE + "/internal/v1/media/" + id + "/attach"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer new-tok"))
                .andRespond(withNoContent());

        mediaServer.expect(requestTo(MEDIA_BASE + "/internal/v1/media/" + id))
                .andExpect(method(HttpMethod.DELETE))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer new-tok"))
                .andRespond(withNoContent());

        MockMultipartFile file = new MockMultipartFile("file", "a.jpg", "image/jpeg", new byte[]{1, 2, 3});
        assertEquals(url, client.uploadAvatar("kc-1", file));
        client.attachMedia(url);
        client.deleteMediaSafely(url);

        kcServer.verify();
        mediaServer.verify();
    }
}

