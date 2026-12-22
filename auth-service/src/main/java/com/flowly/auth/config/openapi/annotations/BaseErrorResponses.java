package com.flowly.auth.config.openapi.annotations;

import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

@Target({ElementType.METHOD, ElementType.TYPE})
@Retention(RetentionPolicy.RUNTIME)
@ApiResponses({
        @ApiResponse(responseCode = "500", ref = "#/components/responses/InternalServerError"),
        @ApiResponse(responseCode = "503", ref = "#/components/responses/ServiceUnavailable")
})
public @interface BaseErrorResponses {
}

