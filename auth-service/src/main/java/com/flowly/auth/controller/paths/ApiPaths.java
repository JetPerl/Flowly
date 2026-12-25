package com.flowly.auth.controller.paths;

public final class ApiPaths {

    public static final String API_V1 = "/api/v1";

    public static final String AUTH = API_V1 + "/auth";

    public static final String AUTH_REGISTER = AUTH + "/register";

    public static final String AUTH_LOGIN = AUTH + "/login";

    public static final String AUTH_REFRESH = AUTH + "/refresh";

    public static final String AUTH_LOGOUT = AUTH + "/logout";

    public static final String AUTH_LOGOUT_ALL = AUTH + "/logout-all";

    public static final String AUTH_CHANGE_PASSWORD = AUTH + "/change-password";

    public static final String AUTH_FORGOT_PASSWORD = AUTH + "/forgot-password";

    public static final String AUTH_ME = AUTH + "/me";

    public static final String ADMIN_USERS = API_V1 + "/admin/users";

    private ApiPaths() {
    }
}

