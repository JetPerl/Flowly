package com.flowly.api.model.request.internal;

import java.time.Instant;

public record RevokeTokensRequest(Instant revokedBefore) {
}

