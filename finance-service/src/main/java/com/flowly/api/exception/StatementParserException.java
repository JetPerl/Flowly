package com.flowly.api.exception;

import lombok.Getter;
import org.springframework.http.HttpStatus;

@Getter
public class StatementParserException extends RuntimeException {

    private final HttpStatus status;

    public StatementParserException(HttpStatus status, String message) {
        super(message);
        this.status = status;
    }

    public StatementParserException(HttpStatus status, String message, Throwable cause) {
        super(message, cause);
        this.status = status;
    }
}

