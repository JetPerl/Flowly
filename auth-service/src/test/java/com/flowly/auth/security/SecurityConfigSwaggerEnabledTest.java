package com.flowly.auth.security;

import com.flowly.auth.handler.GlobalExceptionHandler;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = SecurityConfigSwaggerEnabledTest.StubSwaggerController.class)
@Import({
        SecurityConfig.class,
        CustomAuthenticationEntryPoint.class,
        CustomAccessDeniedHandler.class,
        GlobalExceptionHandler.class,
        SecurityConfigSwaggerEnabledTest.StubSwaggerController.class
})
@EnableConfigurationProperties(CorsProperties.class)
@TestPropertySource(properties = {
        "springdoc.swagger-ui.enabled=true",
        "springdoc.api-docs.enabled=true"
})
@DisplayName("Доступ к Swagger/OpenAPI в auth-service при включённых флагах")
class SecurityConfigSwaggerEnabledTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @Test
    @DisplayName("Swagger UI и /v3/api-docs открыты без токена, когда включены в конфиге")
    void shouldAllowSwaggerWhenEnabled() throws Exception {
        mockMvc.perform(get("/swagger-ui/index.html"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk());
    }

    @RestController
    static class StubSwaggerController {
        @GetMapping("/swagger-ui/index.html")
        String swaggerUi() {
            return "ui";
        }

        @GetMapping("/v3/api-docs")
        String apiDocs() {
            return "{}";
        }
    }
}

