package com.flowly.auth.service;

import com.flowly.auth.model.request.ChangePasswordRequest;
import com.flowly.auth.model.request.DeleteAccountRequest;
import com.flowly.auth.model.request.ForgotPasswordRequest;
import com.flowly.auth.model.request.LoginRequest;
import com.flowly.auth.model.request.LogoutRequest;
import com.flowly.auth.model.request.RefreshTokenRequest;
import com.flowly.auth.model.request.RegisterRequest;
import com.flowly.auth.model.response.AuthResponse;

public interface AuthService {

    AuthResponse register(RegisterRequest request);

    AuthResponse login(LoginRequest request);

    AuthResponse refreshToken(RefreshTokenRequest request);

    void logout(LogoutRequest request);

    void logoutAllSessions();

    AuthResponse changePassword(ChangePasswordRequest request);

    void requestPasswordReset(ForgotPasswordRequest request);

    void deleteCurrentAccount(DeleteAccountRequest request);
}
