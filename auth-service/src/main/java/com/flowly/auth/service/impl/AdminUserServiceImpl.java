package com.flowly.auth.service.impl;

import com.flowly.auth.audit.SecurityAuditLogger;
import com.flowly.auth.exception.BusinessValidationException;
import com.flowly.auth.service.AdminUserService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AdminUserServiceImpl implements AdminUserService {

    private final UserDeletionOrchestrator userDeletionOrchestrator;
    private final SecurityAuditLogger auditLogger;

    @Override
    @PreAuthorize("hasRole('ADMIN')")
    public void deleteUser(UUID keycloakId) {
        String targetId = keycloakId.toString();
        String adminSubject = getCurrentSubject();

        if (adminSubject.equalsIgnoreCase(targetId)) {
            throw new BusinessValidationException("Администратор не может удалить собственный аккаунт");
        }

        userDeletionOrchestrator.deleteUserAccount(targetId);
        auditLogger.adminUserDeleted(adminSubject, targetId);
    }

    private String getCurrentSubject() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof Jwt jwt
                && jwt.getSubject() != null && !jwt.getSubject().isBlank()) {
            return jwt.getSubject().trim();
        }
        throw new IllegalStateException("Текущий администратор не аутентифицирован через JWT");
    }
}
