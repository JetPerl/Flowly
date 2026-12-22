package com.flowly.api.controller;

import com.flowly.api.config.openapi.annotations.BaseErrorResponses;
import com.flowly.api.config.openapi.paths.ApiPaths;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;

import java.util.UUID;

@RequestMapping(ApiPaths.INTERNAL_USERS)
@Tag(name = "Внутреннее управление пользователями (M2M)", description = "Служебные эндпоинты для межсервисного взаимодействия")
public interface InternalUserController {

    @Operation(
            summary = "Удаление данных пользователя по keycloakId",
            description = "Идемпотентно удаляет локальный профиль пользователя, счета, операции, категории, метки и файлы чеков"
    )
    @ApiResponses(value = {
            @ApiResponse(responseCode = "204", description = "Данные пользователя удалены или отсутствовали"),
            @ApiResponse(responseCode = "400", ref = "#/components/responses/BadRequest"),
            @ApiResponse(responseCode = "401", ref = "#/components/responses/Unauthorized"),
            @ApiResponse(responseCode = "403", ref = "#/components/responses/Forbidden")
    })
    @BaseErrorResponses
    @DeleteMapping("/{keycloakId}")
    ResponseEntity<Void> deleteUserByKeycloakId(@PathVariable UUID keycloakId);
}
