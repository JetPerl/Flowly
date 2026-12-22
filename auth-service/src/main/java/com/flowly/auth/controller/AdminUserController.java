package com.flowly.auth.controller;

import com.flowly.auth.config.openapi.annotations.BaseErrorResponses;
import com.flowly.auth.controller.paths.ApiPaths;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;

import java.util.UUID;

@RequestMapping(ApiPaths.ADMIN_USERS)
@Tag(name = "Администрирование пользователей", description = "Операции управления учётными записями для администраторов")
public interface AdminUserController {

    @Operation(
            summary = "Удаление пользователя по keycloakId",
            description = "Отключает учётную запись, отзывает сессии, очищает данные в core-сервисе и удаляет пользователя из Keycloak"
    )
    @ApiResponses(value = {
            @ApiResponse(responseCode = "204", description = "Пользователь успешно удалён"),
            @ApiResponse(responseCode = "400", ref = "#/components/responses/BadRequest"),
            @ApiResponse(responseCode = "401", ref = "#/components/responses/Unauthorized"),
            @ApiResponse(responseCode = "403", ref = "#/components/responses/Forbidden"),
            @ApiResponse(responseCode = "404", ref = "#/components/responses/NotFound"),
            @ApiResponse(responseCode = "422", ref = "#/components/responses/UnprocessableContent")
    })
    @BaseErrorResponses
    @DeleteMapping("/{keycloakId}")
    ResponseEntity<Void> deleteUser(
            @Parameter(description = "UUID пользователя в Keycloak (sub)", example = "550e8400-e29b-41d4-a716-446655440000")
            @PathVariable UUID keycloakId
    );
}
