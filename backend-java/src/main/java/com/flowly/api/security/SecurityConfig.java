package com.flowly.api.security;

import com.flowly.api.config.openapi.paths.ApiPaths;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimNames;
import org.springframework.security.oauth2.jwt.JwtClaimValidator;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtDecoders;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.SupplierJwtDecoder;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationFilter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.Arrays;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Supplier;

/**
 * Конфигурация Spring Security 6 для основного финансового backend (OAuth2 Resource Server).
 */
@Configuration
@EnableWebSecurity
@EnableMethodSecurity(securedEnabled = true)
@RequiredArgsConstructor
public class SecurityConfig {

    private static final String ROLE_USER = "USER";
    private static final String ROLE_ADMIN = "ADMIN";
    private static final String ROLE_INTERNAL_SERVICE = "INTERNAL_SERVICE";

    private static final String[] HEALTH_WHITELIST_URLS = {
            "/actuator/health",
            "/actuator/health/**"
    };

    private static final String[] API_DOCS_WHITELIST_URLS = {
            "/v3/api-docs",
            "/v3/api-docs/**"
    };

    private static final String[] SWAGGER_UI_WHITELIST_URLS = {
            "/swagger-ui/**",
            "/swagger-ui.html"
    };

    private final CorsProperties corsProperties;
    private final CustomAuthenticationEntryPoint customAuthenticationEntryPoint;
    private final CustomAccessDeniedHandler customAccessDeniedHandler;

    @Bean
    public SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            ObjectProvider<TokenRevocationFilter> tokenRevocationFilterProvider,
            ObjectProvider<IdempotencyFilter> idempotencyFilterProvider,
            @Value("${springdoc.swagger-ui.enabled:false}") boolean swaggerUiEnabled,
            @Value("${springdoc.api-docs.enabled:false}") boolean apiDocsEnabled
    ) throws Exception {
        http
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint(customAuthenticationEntryPoint)
                        .accessDeniedHandler(customAccessDeniedHandler))
                .authorizeHttpRequests(auth -> {
                    auth.requestMatchers(HttpMethod.GET, HEALTH_WHITELIST_URLS).permitAll();
                    auth.requestMatchers(HttpMethod.HEAD, HEALTH_WHITELIST_URLS).permitAll();
                    if (apiDocsEnabled) {
                        auth.requestMatchers(HttpMethod.GET, API_DOCS_WHITELIST_URLS).permitAll();
                    }
                    if (swaggerUiEnabled) {
                        auth.requestMatchers(HttpMethod.GET, SWAGGER_UI_WHITELIST_URLS).permitAll();
                    }
                    auth
                            .requestMatchers(ApiPaths.RATES + "/**").permitAll()
                            .requestMatchers("/uploads/**").permitAll()
                            .requestMatchers(HttpMethod.DELETE, ApiPaths.INTERNAL_USERS + "/*").hasRole(ROLE_INTERNAL_SERVICE)
                            .requestMatchers(HttpMethod.POST, ApiPaths.INTERNAL_USERS + "/*/revoke-tokens").hasRole(ROLE_INTERNAL_SERVICE)
                            .requestMatchers(ApiPaths.INTERNAL_API_V1 + "/**").denyAll()
                            .anyRequest().access((authentication, context) -> isHumanUser(authentication));
                })
                .oauth2ResourceServer(oauth2 -> oauth2
                        .authenticationEntryPoint(customAuthenticationEntryPoint)
                        .accessDeniedHandler(customAccessDeniedHandler)
                        .jwt(jwt -> jwt.jwtAuthenticationConverter(SecurityConfig::convertJwtToken)));

        tokenRevocationFilterProvider.ifAvailable(filter ->
                http.addFilterAfter(filter, BearerTokenAuthenticationFilter.class));

        idempotencyFilterProvider.ifAvailable(filter ->
                http.addFilterAfter(filter, AuthorizationFilter.class));

        return http.build();
    }

    private static AuthorizationDecision isHumanUser(Supplier<Authentication> authenticationSupplier) {
        Authentication authentication = authenticationSupplier.get();
        if (authentication == null || !authentication.isAuthenticated()) {
            return new AuthorizationDecision(false);
        }
        boolean hasHumanRole = false;
        for (GrantedAuthority authority : authentication.getAuthorities()) {
            String role = authority.getAuthority();
            if (("ROLE_" + ROLE_INTERNAL_SERVICE).equals(role)) {
                return new AuthorizationDecision(false);
            }
            if (("ROLE_" + ROLE_USER).equals(role) || ("ROLE_" + ROLE_ADMIN).equals(role)) {
                hasHumanRole = true;
            }
        }
        return new AuthorizationDecision(hasHumanRole);
    }

    static JwtAuthenticationToken convertJwtToken(Jwt jwt) {
        Collection<GrantedAuthority> authorities = new LinkedHashSet<>();
        Object realmAccessClaim = jwt.getClaim("realm_access");
        if (realmAccessClaim instanceof Map<?, ?> realmAccess
                && realmAccess.get("roles") instanceof Collection<?> roles) {
            roles.stream()
                    .filter(String.class::isInstance)
                    .map(String.class::cast)
                    .map(String::trim)
                    .map(role -> role.toUpperCase(Locale.ROOT))
                    .map(role -> role.startsWith("ROLE_") ? role.substring("ROLE_".length()).trim() : role)
                    .filter(role -> !role.isEmpty())
                    .map(role -> "ROLE_" + role)
                    .map(SimpleGrantedAuthority::new)
                    .forEach(authorities::add);
        }
        String scope = jwt.getClaimAsString("scope");
        if (scope != null && !scope.isBlank()) {
            Arrays.stream(scope.split("\\s+"))
                    .filter(s -> !s.isBlank())
                    .map(s -> new SimpleGrantedAuthority("SCOPE_" + s))
                    .forEach(authorities::add);
        }
        String subject = jwt.getSubject();
        if (subject == null || subject.isBlank()) {
            throw new InvalidBearerTokenException("Токен не содержит subject (sub)");
        }
        return new JwtAuthenticationToken(jwt, authorities, subject);
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOrigins(corsProperties.allowedOrigins());
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("*"));

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }

    @Bean
    JwtDecoder jwtDecoder(
            @Value("${spring.security.oauth2.resourceserver.jwt.issuer-uri}") String issuerUri,
            @Value("${spring.security.oauth2.resourceserver.jwt.jwk-set-uri:}") String jwkSetUri,
            @Value("${keycloak.expected-audience:}") String expectedAudience
    ) {
        OAuth2TokenValidator<Jwt> validator = buildJwtValidator(issuerUri, expectedAudience);
        return new SupplierJwtDecoder(() -> {
            NimbusJwtDecoder decoder = (jwkSetUri != null && !jwkSetUri.isBlank())
                    ? NimbusJwtDecoder.withJwkSetUri(jwkSetUri.trim()).build()
                    : JwtDecoders.fromIssuerLocation(issuerUri);
            decoder.setJwtValidator(validator);
            return decoder;
        });
    }

    static OAuth2TokenValidator<Jwt> buildJwtValidator(String issuerUri, String expectedAudience) {
        OAuth2TokenValidator<Jwt> defaultValidator = JwtValidators.createDefaultWithIssuer(issuerUri);
        if (expectedAudience == null || expectedAudience.isBlank()) {
            return defaultValidator;
        }
        String normalizedAudience = expectedAudience.trim();
        OAuth2TokenValidator<Jwt> audienceValidator = new JwtClaimValidator<Collection<String>>(
                JwtClaimNames.AUD,
                aud -> aud != null && aud.contains(normalizedAudience)
        );
        return new DelegatingOAuth2TokenValidator<>(defaultValidator, audienceValidator);
    }
}
