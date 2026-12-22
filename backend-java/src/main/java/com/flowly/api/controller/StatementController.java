package com.flowly.api.controller;

import com.flowly.api.config.openapi.annotations.BaseErrorResponses;
import com.flowly.api.config.openapi.paths.ApiPaths;
import com.flowly.api.model.request.statement.StatementConfirmRequest;
import com.flowly.api.model.response.parser.statement.StatementConfirmResponse;
import com.flowly.api.model.response.parser.statement.StatementPreviewResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.multipart.MultipartFile;

@RequestMapping(ApiPaths.STATEMENTS)
@Tag(name = "Импорт выписок", description = "Загрузка, интеллектуальный разбор и подтверждение импорта банковских выписок")
public interface StatementController {

    @Operation(
            summary = "Предпросмотр разбора банковской выписки",
            description = "Передает PDF/CSV/XLSX/изображение выписки в сервис разбора, проверяет дубликаты и возвращает черновик операций"
    )
    @ApiResponses(value = {
            @ApiResponse(responseCode = "200", description = "Выписка успешно разобрана"),
            @ApiResponse(responseCode = "400", ref = "#/components/responses/BadRequest"),
            @ApiResponse(responseCode = "403", ref = "#/components/responses/Forbidden"),
            @ApiResponse(responseCode = "404", ref = "#/components/responses/NotFound")
    })
    @BaseErrorResponses
    @PostMapping(value = "/preview", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    ResponseEntity<StatementPreviewResponse> previewStatement(
            @Parameter(description = "ID счета, для которого загружается выписка", example = "1")
            @RequestParam("accountId") @Min(value = 1, message = "ID счета должен быть не менее 1") Integer accountId,
            @Parameter(description = "Файл выписки (PDF, CSV, XLSX, PNG, JPG)")
            @RequestParam("file") MultipartFile file,
            @Parameter(description = "Часовой пояс клиента (например, Europe/Minsk или +03:00)", example = "Europe/Minsk")
            @RequestParam(value = "timeZone", required = false) String timeZone
    );

    @Operation(
            summary = "Подтверждение импорта операций из выписки",
            description = "Сохраняет выбранные пользователем операции и создает парные переводы между счетами"
    )
    @ApiResponses(value = {
            @ApiResponse(responseCode = "201", description = "Операции успешно импортированы"),
            @ApiResponse(responseCode = "400", ref = "#/components/responses/BadRequest"),
            @ApiResponse(responseCode = "403", ref = "#/components/responses/Forbidden"),
            @ApiResponse(responseCode = "404", ref = "#/components/responses/NotFound"),
            @ApiResponse(responseCode = "422", ref = "#/components/responses/UnprocessableEntity")
    })
    @BaseErrorResponses
    @PostMapping("/confirm")
    @ResponseStatus(HttpStatus.CREATED)
    ResponseEntity<StatementConfirmResponse> confirmImport(
            @Valid @RequestBody StatementConfirmRequest request
    );
}