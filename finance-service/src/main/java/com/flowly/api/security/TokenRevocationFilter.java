package com.flowly.api.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Instant;

/**
 * Отклоняет пользовательские access-токены, выпущенные до момента глобального отзыва сессий.
 */
@Component
@RequiredArgsConstructor
public class TokenRevocationFilter extends OncePerRequestFilter {

    private static final String ROLE_INTERNAL_SERVICE = "ROLE_INTERNAL_SERVICE";

    private final TokenRevocationService tokenRevocationService;
    private final CustomAuthenticationEntryPoint customAuthenticationEntryPoint;

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication instanceof JwtAuthenticationToken jwtAuth
                && authentication.isAuthenticated()
                && !hasInternalServiceRole(authentication)) {
            String subject = jwtAuth.getToken().getSubject();
            Instant issuedAt = jwtAuth.getToken().getIssuedAt();
            if (tokenRevocationService.isTokenRevoked(subject, issuedAt)) {
                SecurityContextHolder.clearContext();
                customAuthenticationEntryPoint.commence(
                        request,
                        response,
                        new InvalidBearerTokenException("Токен авторизации был отозван")
                );
                return;
            }
        }
        filterChain.doFilter(request, response);
    }

    private static boolean hasInternalServiceRole(Authentication authentication) {
        if (authentication.getAuthorities() == null) {
            return false;
        }
        for (GrantedAuthority authority : authentication.getAuthorities()) {
            if (ROLE_INTERNAL_SERVICE.equals(authority.getAuthority())) {
                return true;
            }
        }
        return false;
    }
}

