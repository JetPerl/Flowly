package com.flowly.currency.config.openapi.paths;

public final class ApiPaths {

    public static final String API_V1 = "/api/v1";

    public static final String INTERNAL_API_V1 = "/internal/v1";

    public static final String CURRENCIES = API_V1 + "/currencies";

    public static final String RATES = API_V1 + "/rates";

    public static final String CONVERTER = API_V1 + "/converter";

    public static final String INTERNAL_RATES = INTERNAL_API_V1 + "/rates";

    public static final String INTERNAL_USERS = INTERNAL_API_V1 + "/users";

    private ApiPaths() {
    }
}

