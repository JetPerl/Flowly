package com.flowly.api.controller;

import com.flowly.api.config.openapi.annotations.BaseErrorResponses;
import com.flowly.api.config.openapi.paths.ApiPaths;
import com.flowly.api.model.dto.UserDto;
import com.flowly.api.model.request.user.UserUpdateRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.multipart.MultipartFile;

@RequestMapping(ApiPaths.USERS)
@Tag(name = "Профиль пользователя", description = "Получение и обновление настроек текущего пользователя")
public interface UserController {

    @Operation(summary = "Получение профиля текущего пользователя")
    @ApiResponses(value = {
            @ApiResponse(responseCode = "200", description = "Профиль успешно получен"),
            @ApiResponse(responseCode = "401", ref = "#/components/responses/Unauthorized"),
            @ApiResponse(responseCode = "404", ref = "#/components/responses/NotFound")
    })
    @BaseErrorResponses
    @GetMapping("/me")
    ResponseEntity<UserDto> getCurrentUser();

    @Operation(summary = "Обновление настроек профиля текущего пользователя")
    @ApiResponses(value = {
            @ApiResponse(responseCode = "200", description = "Профиль успешно обновлён"),
            @ApiResponse(responseCode = "400", ref = "#/components/responses/BadRequest"),
            @ApiResponse(responseCode = "401", ref = "#/components/responses/Unauthorized"),
            @ApiResponse(responseCode = "404", ref = "#/components/responses/NotFound"),
            @ApiResponse(responseCode = "422", ref = "#/components/responses/UnprocessableEntity")
    })
    @BaseErrorResponses
    @PatchMapping("/me")
    ResponseEntity<UserDto> updateCurrentUser(@Valid @RequestBody UserUpdateRequest request);

    @Operation(summary = "Загрузка аватара текущего пользователя")
    @ApiResponses(value = {
            @ApiResponse(responseCode = "200", description = "Аватар успешно загружен"),
            @ApiResponse(responseCode = "400", ref = "#/components/responses/BadRequest"),
            @ApiResponse(responseCode = "401", ref = "#/components/responses/Unauthorized"),
            @ApiResponse(responseCode = "422", ref = "#/components/responses/UnprocessableEntity")
    })
    @BaseErrorResponses
    @PostMapping("/me/avatar")
    ResponseEntity<UserDto> uploadAvatar(@RequestParam("file") MultipartFile file);

    @Operation(summary = "Удаление аватара текущего пользователя")
    @ApiResponses(value = {
            @ApiResponse(responseCode = "200", description = "Аватар успешно удалён"),
            @ApiResponse(responseCode = "401", ref = "#/components/responses/Unauthorized")
    })
    @BaseErrorResponses
    @DeleteMapping("/me/avatar")
    ResponseEntity<UserDto> deleteAvatar();
}
