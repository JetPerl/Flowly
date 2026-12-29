package com.flowly.api.utils;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;

public final class SecurityUtils {

    private SecurityUtils() {
    }

    public static String getCurrentKeycloakId() {
        String subject = getJwt().getSubject();
        if (subject == null || subject.isBlank()) {
            throw new IllegalStateException("В JWT токене отсутствует атрибут sub");
        }
        return subject.trim();
    }

    public static String getCurrentUserEmail() {
        Jwt jwt = getJwt();
        String email = jwt.getClaimAsString("email");
        if (email != null && !email.isBlank()) {
            return email.trim();
        }
        String preferredUsername = jwt.getClaimAsString("preferred_username");
        return (preferredUsername != null && !preferredUsername.isBlank()) ? preferredUsername.trim() : null;
    }

    private static Jwt getJwt() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof Jwt jwt) {
            return jwt;
        }
        throw new IllegalStateException("Текущий пользователь не аутентифицирован через JWT");
    }
}
