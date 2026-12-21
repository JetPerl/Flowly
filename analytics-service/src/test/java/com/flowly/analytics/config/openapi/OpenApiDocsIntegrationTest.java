package com.flowly.analytics.config.openapi;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "springdoc.api-docs.enabled=true",
        "springdoc.swagger-ui.enabled=true"
})
@DisplayName("Интеграционная проверка генерации /v3/api-docs")
class OpenApiDocsIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @Test
    @DisplayName("GET /v3/api-docs сериализует схемы, securitySchemes и примеры ошибок")
    void shouldExposeValidOpenApiJson() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.info.title").value("Flowly Finance Analytics"))
                .andExpect(jsonPath("$.components.schemas.HttpErrorResponse").exists())
                .andExpect(jsonPath("$.components.securitySchemes.keycloak_oauth").exists())
                .andExpect(jsonPath("$.components.securitySchemes.bearer_jwt").exists())
                .andExpect(jsonPath("$.components.responses.BadRequest.content['application/json'].example.status").value(400))
                .andExpect(jsonPath("$.components.responses.Unauthorized.content['application/json'].example.status").value(401))
                .andExpect(jsonPath("$.components.responses.Forbidden.content['application/json'].example.status").value(403))
                .andExpect(jsonPath("$.components.responses.NotFound.content['application/json'].example.status").value(404))
                .andExpect(jsonPath("$.components.responses.UnprocessableContent.content['application/json'].example.status").value(422))
                .andExpect(jsonPath("$.components.responses.InternalServerError.content['application/json'].example.status").value(500));
    }
}
