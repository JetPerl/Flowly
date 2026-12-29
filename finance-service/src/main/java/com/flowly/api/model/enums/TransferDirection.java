package com.flowly.api.model.enums;

import com.fasterxml.jackson.annotation.JsonCreator;

public enum TransferDirection {
    OUTGOING,
    INCOMING;

    @JsonCreator
    public static TransferDirection fromValue(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return TransferDirection.valueOf(value.trim().toUpperCase());
    }
}
