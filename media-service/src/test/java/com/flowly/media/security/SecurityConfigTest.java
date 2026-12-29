package com.flowly.media.security;

import com.flowly.media.controller.InternalMediaController;
import com.flowly.media.controller.LegacyFileUploadController;
import com.flowly.media.controller.MediaController;
import com.flowly.media.model.dto.MediaDownload;
import com.flowly.media.service.MediaService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.web.servlet.MockMvc;

import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = {
        MediaController.class,
        LegacyFileUploadController.class,
        InternalMediaController.class
})
@Import({
        SecurityConfig.class,
        CustomAuthenticationEntryPoint.class,
        CustomAccessDeniedHandler.class
})
@EnableConfigurationProperties(CorsProperties.class)
@DisplayName("Тесты безопасности media-service")
class SecurityConfigTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private JwtDecoder jwtDecoder;
    @MockBean
    private MediaService mediaService;

    @Test
    @DisplayName("GET /api/v1/media/{id} закрыт без токена (401), запрещён для INTERNAL_SERVICE (403) и открыт владельцу")
    void mediaDownload_requiresHumanUser() throws Exception {
        UUID id = UUID.randomUUID();
        mockMvc.perform(get("/api/v1/media/" + id)).andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/v1/media/" + id)
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_INTERNAL_SERVICE"))))
                .andExpect(status().isForbidden());

        when(mediaService.downloadForOwner(any(), any()))
                .thenReturn(new MediaDownload(new byte[]{1, 2}, "image/jpeg", "abc", 2));
        mockMvc.perform(get("/api/v1/media/" + id)
                        .with(jwt().jwt(j -> j.subject("kc-1"))
                                .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Content-Type-Options", "nosniff"));
    }

    @Test
    @DisplayName("Внутренние эндпоинты /internal/v1/** доступны только ROLE_INTERNAL_SERVICE")
    void internalEndpoints_requireInternalServiceRole() throws Exception {
        UUID id = UUID.randomUUID();
        mockMvc.perform(post("/internal/v1/media/" + id + "/attach")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_USER"))))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/internal/v1/media/" + id + "/attach")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_INTERNAL_SERVICE"))))
                .andExpect(status().isNoContent());

        mockMvc.perform(delete("/internal/v1/users/kc-1")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_INTERNAL_SERVICE"))))
                .andExpect(status().isNoContent());
    }
}

