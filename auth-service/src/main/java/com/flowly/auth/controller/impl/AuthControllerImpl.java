package com.flowly.auth.controller.impl;

import com.flowly.auth.controller.AuthController;
import com.flowly.auth.model.request.ChangePasswordRequest;
import com.flowly.auth.model.request.DeleteAccountRequest;
import com.flowly.auth.model.request.ForgotPasswordRequest;
import com.flowly.auth.model.request.LoginRequest;
import com.flowly.auth.model.request.LogoutRequest;
import com.flowly.auth.model.request.RefreshTokenRequest;
import com.flowly.auth.model.request.RegisterRequest;
import com.flowly.auth.model.response.AuthResponse;
import com.flowly.auth.service.AuthService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class AuthControllerImpl implements AuthController {

    private final AuthService authService;

    @Override
    public ResponseEntity<AuthResponse> register(RegisterRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .cacheControl(CacheControl.noStore())
                .body(authService.register(request));
    }

    @Override
    public ResponseEntity<AuthResponse> login(LoginRequest request) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(authService.login(request));
    }

    @Override
    public ResponseEntity<AuthResponse> refreshToken(RefreshTokenRequest request) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(authService.refreshToken(request));
    }

    @Override
    public ResponseEntity<Void> logout(LogoutRequest request) {
        authService.logout(request);
        return ResponseEntity.noContent()
                .cacheControl(CacheControl.noStore())
                .build();
    }

    @Override
    public ResponseEntity<Void> logoutAll() {
        authService.logoutAllSessions();
        return ResponseEntity.noContent()
                .cacheControl(CacheControl.noStore())
                .build();
    }

    @Override
    public ResponseEntity<AuthResponse> changePassword(ChangePasswordRequest request) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(authService.changePassword(request));
    }

    @Override
    public ResponseEntity<Void> forgotPassword(ForgotPasswordRequest request) {
        authService.requestPasswordReset(request);
        return ResponseEntity.noContent()
                .cacheControl(CacheControl.noStore())
                .build();
    }

    @Override
    public ResponseEntity<Void> deleteCurrentAccount(DeleteAccountRequest request) {
        authService.deleteCurrentAccount(request);
        return ResponseEntity.noContent()
                .cacheControl(CacheControl.noStore())
                .build();
    }
}
