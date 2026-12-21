package com.flowly.analytics.exception;

public class MissingExchangeRateException extends RuntimeException {

    public MissingExchangeRateException(String message) {
        super(message);
    }

    public MissingExchangeRateException(String message, Throwable cause) {
        super(message, cause);
    }
}
