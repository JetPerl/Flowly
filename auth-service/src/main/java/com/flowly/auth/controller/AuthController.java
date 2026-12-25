package com.flowly.auth.controller;

import com.flowly.auth.config.openapi.OpenApiConfig;
import com.flowly.auth.config.openapi.annotations.BaseErrorResponses;
import com.flowly.auth.controller.paths.ApiPaths;
import com.flowly.auth.model.request.ChangePasswordRequest;
import com.flowly.auth.model.request.DeleteAccountRequest;
import com.flowly.auth.model.request.ForgotPasswordRequest;
import com.flowly.auth.model.request.LoginRequest;
import com.flowly.auth.model.request.LogoutRequest;
import com.flowly.auth.model.request.RefreshTokenRequest;
import com.flowly.auth.model.request.RegisterRequest;
import com.flowly.auth.model.response.AuthResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;

@RequestMapping(ApiPaths.AUTH)
@Tag(name = "Аутентификация", description = "Регистрация, вход, смена пароля, управление сессиями и удаление аккаунта")
public interface AuthController {

    @Operation(summary = "Регистрация нового пользователя", description = "Создаёт учётную запись в Keycloak и возвращает пару токенов")
    @SecurityRequirements
    @ApiResponses(value = {
            @ApiResponse(responseCode = "201", ref = "#/components/responses/AuthSuccess"),
            @ApiResponse(responseCode = "400", ref = "#/components/responses/BadRequest"),
            @ApiResponse(responseCode = "409", ref = "#/components/responses/Conflict")
    })
    @BaseErrorResponses
    @PostMapping("/register")
    ResponseEntity<AuthResponse> register(@Valid @RequestBody RegisterRequest request);

    @Operation(summary = "Авторизация пользователя", description = "Проверяет email и пароль в Keycloak и возвращает access и refresh токены")
    @SecurityRequirements
    @ApiResponses(value = {
            @ApiResponse(responseCode = "200", ref = "#/components/responses/AuthSuccess"),
            @ApiResponse(responseCode = "400", ref = "#/components/responses/BadRequest"),
            @ApiResponse(responseCode = "401", ref = "#/components/responses/InvalidCredentials"),
            @ApiResponse(responseCode = "403", ref = "#/components/responses/Forbidden")
    })
    @BaseErrorResponses
    @PostMapping("/login")
    ResponseEntity<AuthResponse> login(@Valid @RequestBody LoginRequest request);

    @Operation(summary = "Обновление access-токена", description = "Принимает действующий refresh-токен и возвращает обновлённые токены")
    @SecurityRequirements
    @ApiResponses(value = {
            @ApiResponse(responseCode = "200", ref = "#/components/responses/AuthSuccess"),
            @ApiResponse(responseCode = "400", ref = "#/components/responses/BadRequest"),
            @ApiResponse(responseCode = "401", ref = "#/components/responses/InvalidCredentials")
    })
    @BaseErrorResponses
    @PostMapping("/refresh")
    ResponseEntity<AuthResponse> refreshToken(@Valid @RequestBody RefreshTokenRequest request);

    @Operation(summary = "Выход из системы", description = "Отзывает refresh-токен и завершает текущую сессию в Keycloak")
    @SecurityRequirements
    @ApiResponses(value = {
            @ApiResponse(responseCode = "204", description = "Сессия успешно завершена"),
            @ApiResponse(responseCode = "400", ref = "#/components/responses/BadRequest"),
            @ApiResponse(responseCode = "401", ref = "#/components/responses/InvalidCredentials")
    })
    @BaseErrorResponses
    @PostMapping("/logout")
    ResponseEntity<Void> logout(@Valid @RequestBody LogoutRequest request);

    @Operation(summary = "Выход со всех устройств", description = "Завершает все активные сессии текущего пользователя в Keycloak")
    @SecurityRequirement(name = OpenApiConfig.BEARER_SCHEME_NAME)
    @ApiResponses(value = {
            @ApiResponse(responseCode = "204", description = "Все активные сессии завершены"),
            @ApiResponse(responseCode = "401", ref = "#/components/responses/Unauthorized")
    })
    @BaseErrorResponses
    @PostMapping("/logout-all")
    ResponseEntity<Void> logoutAll();

    @Operation(
            summary = "Смена пароля текущего пользователя",
            description = "Проверяет текущий пароль, устанавливает новый, завершает остальные сессии и выдаёт свежую пару токенов"
    )
    @SecurityRequirement(name = OpenApiConfig.BEARER_SCHEME_NAME)
    @ApiResponses(value = {
            @ApiResponse(responseCode = "200", ref = "#/components/responses/AuthSuccess"),
            @ApiResponse(responseCode = "400", ref = "#/components/responses/BadRequest"),
            @ApiResponse(responseCode = "401", ref = "#/components/responses/InvalidCredentials"),
            @ApiResponse(responseCode = "422", ref = "#/components/responses/UnprocessableContent")
    })
    @BaseErrorResponses
    @PostMapping("/change-password")
    ResponseEntity<AuthResponse> changePassword(@Valid @RequestBody ChangePasswordRequest request);

    @Operation(
            summary = "Запрос на восстановление пароля",
            description = "Отправляет письмо со ссылкой для сброса пароля через Keycloak, если аккаунт существует. Не раскрывает наличие email в системе."
    )
    @SecurityRequirements
    @ApiResponses(value = {
            @ApiResponse(responseCode = "204", description = "Запрос принят в обработку"),
            @ApiResponse(responseCode = "400", ref = "#/components/responses/BadRequest"),
            @ApiResponse(responseCode = "503", description = "Сервис отправки писем временно недоступен")
    })
    @BaseErrorResponses
    @PostMapping("/forgot-password")
    ResponseEntity<Void> forgotPassword(@Valid @RequestBody ForgotPasswordRequest request);

    @Operation(
            summary = "Удаление собственного аккаунта",
            description = "Подтверждает пароль, отзывает все сессии, удаляет финансовые данные в core-сервисе и удаляет учётную запись в Keycloak"
    )
    @SecurityRequirement(name = OpenApiConfig.BEARER_SCHEME_NAME)
    @ApiResponses(value = {
            @ApiResponse(responseCode = "204", description = "Аккаунт успешно удалён"),
            @ApiResponse(responseCode = "400", ref = "#/components/responses/BadRequest"),
            @ApiResponse(responseCode = "401", ref = "#/components/responses/InvalidCredentials"),
            @ApiResponse(responseCode = "404", ref = "#/components/responses/NotFound")
    })
    @BaseErrorResponses
    @DeleteMapping("/me")
    ResponseEntity<Void> deleteCurrentAccount(@Valid @RequestBody DeleteAccountRequest request);
}
