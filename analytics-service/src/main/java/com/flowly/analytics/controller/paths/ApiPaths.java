package com.flowly.analytics.controller.paths;

public final class ApiPaths {

    public static final String API_V1 = "/internal/v1/analytics";

    public static final String SUMMARY = API_V1 + "/summary";

    public static final String CATEGORIES = API_V1 + "/categories";

    public static final String CASHFLOW = API_V1 + "/cashflow";

    public static final String MERCHANTS = API_V1 + "/merchants";

    public static final String TAGS = API_V1 + "/tags";

    public static final String ACCOUNTS = API_V1 + "/accounts";

    public static final String INSIGHTS = API_V1 + "/insights";

    public static final String CACHE = API_V1 + "/cache";

    public static final String CACHE_USERS = CACHE + "/users";

    public static final String STATS = CACHE + "/stats";

    private ApiPaths() {}
}
