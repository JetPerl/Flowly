package com.flowly.api.controller.impl;

import com.flowly.api.controller.StatementController;
import com.flowly.api.model.request.statement.StatementConfirmRequest;
import com.flowly.api.model.response.parser.statement.StatementConfirmResponse;
import com.flowly.api.model.response.parser.statement.StatementPreviewResponse;
import com.flowly.api.service.StatementService;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@Validated
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class StatementControllerImpl implements StatementController {

    StatementService statementService;

    @Override
    public ResponseEntity<StatementPreviewResponse> previewStatement(
            Integer accountId,
            MultipartFile file,
            String timeZone
    ) {
        return ResponseEntity.ok(statementService.previewStatement(accountId, file, timeZone));
    }

    @Override
    public ResponseEntity<StatementConfirmResponse> confirmImport(StatementConfirmRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(statementService.confirmImport(request));
    }
}
