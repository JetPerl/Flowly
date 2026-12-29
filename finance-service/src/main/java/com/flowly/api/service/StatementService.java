package com.flowly.api.service;

import com.flowly.api.model.request.statement.StatementConfirmRequest;
import com.flowly.api.model.response.parser.statement.StatementConfirmResponse;
import com.flowly.api.model.response.parser.statement.StatementPreviewResponse;
import org.springframework.web.multipart.MultipartFile;

public interface StatementService {

    default StatementPreviewResponse previewStatement(Integer accountId, MultipartFile file) {
        return previewStatement(accountId, file, "Europe/Minsk");
    }

    StatementPreviewResponse previewStatement(Integer accountId, MultipartFile file, String timeZone);

    StatementConfirmResponse confirmImport(StatementConfirmRequest request);
}
