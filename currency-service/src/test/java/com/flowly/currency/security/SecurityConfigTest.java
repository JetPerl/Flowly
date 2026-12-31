package com.flowly.currency.security;

import com.flowly.currency.controller.ConverterCurrencyController;
import com.flowly.currency.controller.CurrencyController;
import com.flowly.currency.controller.InternalRateController;
import com.flowly.currency.controller.InternalUserCleanupController;
import com.flowly.currency.controller.RateController;
import com.flowly.currency.model.response.RateHistoryResponse;
import com.flowly.currency.service.CurrencyCatalogService;
import com.flowly.currency.service.RateHistoryService;
import com.flowly.currency.service.RateService;
import com.flowly.currency.service.UserCurrencyPreferencesService;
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

import java.util.List;
import java.util.Map;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = {
        RateController.class,
        CurrencyController.class,
        ConverterCurrencyController.class,
        InternalRateController.class,
        InternalUserCleanupController.class
})
@Import({
        SecurityConfig.class,
        CustomAuthenticationEntryPoint.class,
        CustomAccessDeniedHandler.class
})
@EnableConfigurationProperties(CorsProperties.class)
@DisplayName("Тесты конфигурации безопасности currency-service")
class SecurityConfigTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private JwtDecoder jwtDecoder;
    @MockBean
    private RateService rateService;
    @MockBean
    private RateHistoryService rateHistoryService;
    @MockBean
    private CurrencyCatalogService currencyCatalogService;
    @MockBean
    private UserCurrencyPreferencesService preferencesService;

    @Test
    @DisplayName("Публичные GET /api/v1/rates, /rates/history и /api/v1/currencies доступны без токена")
    void publicEndpoints_accessibleWithoutAuth() throws Exception {
        when(rateService.getRatesMap()).thenReturn(Map.of("BYN", 1.0, "USD", 3.2));
        when(rateHistoryService.getRateHistory("USD", "BYN", "1m"))
                .thenReturn(new RateHistoryResponse("USD", "BYN", "1m", 3.2, 3.1, 3.1, 3.2, 0.1, 3.22, List.of()));
        when(currencyCatalogService.getActiveCurrencies()).thenReturn(List.of());

        mockMvc.perform(get("/api/v1/rates")).andExpect(status().isOk());
        mockMvc.perform(get("/api/v1/rates/history?from=USD&to=BYN&period=1m")).andExpect(status().isOk());
        mockMvc.perform(get("/api/v1/currencies")).andExpect(status().isOk());
    }

    @Test
    @DisplayName("Персональные эндпоинты возвращают 401 без токена и 403 для INTERNAL_SERVICE")
    void userEndpoints_requireHumanUser() throws Exception {
        mockMvc.perform(get("/api/v1/currencies/favorites")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/converter/currencies")).andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/v1/currencies/favorites")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_INTERNAL_SERVICE"))))
                .andExpect(status().isForbidden());

        when(preferencesService.getFavorites(any())).thenReturn(List.of("EUR", "USD"));
        mockMvc.perform(get("/api/v1/currencies/favorites")
                        .with(jwt().jwt(j -> j.subject("kc-1"))
                                .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("Внутренние M2M эндпоинты доступны только с ROLE_INTERNAL_SERVICE")
    void internalEndpoints_requireInternalServiceRole() throws Exception {
        mockMvc.perform(delete("/internal/v1/users/kc-1")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_USER"))))
                .andExpect(status().isForbidden());

        mockMvc.perform(delete("/internal/v1/users/kc-1")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_INTERNAL_SERVICE"))))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/internal/v1/rates")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_INTERNAL_SERVICE"))))
                .andExpect(status().isOk());
    }
}

