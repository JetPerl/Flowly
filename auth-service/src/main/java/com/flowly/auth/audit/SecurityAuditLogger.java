package com.flowly.auth.audit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Структурированный аудит-логгер событий безопасности без утечек PII, паролей и токенов.
 */
@Component
public class SecurityAuditLogger {

    private static final Logger AUDIT_LOG = LoggerFactory.getLogger("SECURITY_AUDIT");

    public void registerSuccess(String keycloakId, String email) {
        AUDIT_LOG.info("event=AUTH_REGISTER_SUCCESS keycloakId={} email={}", keycloakId, EmailMasker.mask(email));
    }

    public void registerFailed(String email, String reason) {
        AUDIT_LOG.warn("event=AUTH_REGISTER_FAILED email={} reason={}", EmailMasker.mask(email), reason);
    }

    public void loginSuccess(String keycloakId, String email) {
        AUDIT_LOG.info("event=AUTH_LOGIN_SUCCESS keycloakId={} email={}", keycloakId, EmailMasker.mask(email));
    }

    public void loginFailed(String email, String reason) {
        AUDIT_LOG.warn("event=AUTH_LOGIN_FAILED email={} reason={}", EmailMasker.mask(email), reason);
    }

    public void refreshSuccess(String keycloakId) {
        AUDIT_LOG.info("event=AUTH_REFRESH_SUCCESS keycloakId={}", keycloakId);
    }

    public void logoutSuccess() {
        AUDIT_LOG.info("event=AUTH_LOGOUT_SUCCESS");
    }

    public void logoutAllSuccess(String keycloakId) {
        AUDIT_LOG.info("event=AUTH_LOGOUT_ALL keycloakId={}", keycloakId);
    }

    public void passwordChanged(String keycloakId) {
        AUDIT_LOG.info("event=AUTH_PASSWORD_CHANGED keycloakId={}", keycloakId);
    }

    public void passwordResetRequested(String email) {
        AUDIT_LOG.info("event=AUTH_PASSWORD_RESET_REQUESTED email={}", EmailMasker.mask(email));
    }

    public void selfAccountDeleted(String keycloakId) {
        AUDIT_LOG.info("event=AUTH_SELF_DELETE keycloakId={}", keycloakId);
    }

    public void adminUserDeleted(String adminSubject, String targetKeycloakId) {
        AUDIT_LOG.info("event=ADMIN_USER_DELETED adminSub={} targetKeycloakId={}", adminSubject, targetKeycloakId);
    }
}

