package com.flowly.api.model.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.util.List;

/**
 * Internal server-side diagnostics returned by statement-parser.
 * Logged strictly on the backend and never exposed to mobile/web clients.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record ParserDiagnostics(
        String route,
        Integer tier,
        Boolean degraded,
        Double qualityScore,
        Integer llmCalls,
        Integer chunksTotal,
        Integer chunksOk,
        String fallbackReason,
        List<String> internalErrors
) {
}

