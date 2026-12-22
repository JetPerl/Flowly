package com.flowly.auth.config;

import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

@Component
@Slf4j
@RequiredArgsConstructor
public class KeycloakConfigValidator {

    private final KeycloakProperties props;

    @PostConstruct
    public void validate() {
        if (props.clientSecret() == null || props.clientSecret().isBlank()) {
            if (props.requireClientSecret()) {
                throw new IllegalStateException(
                        "KEYCLOAK_CLIENT_SECRET не задан при keycloak.require-client-secret=true"
                );
            }
            log.warn("KEYCLOAK_CLIENT_SECRET не задан (client={}): вызовы Keycloak будут отклоняться", props.clientId());
        }
    }
}
