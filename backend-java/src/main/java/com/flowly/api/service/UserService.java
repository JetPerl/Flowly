package com.flowly.api.service;

import com.flowly.api.model.dto.UserDto;
import com.flowly.api.model.request.user.UserUpdateRequest;

public interface UserService {

    UserDto getCurrentUser();

    UserDto updateCurrentUser(UserUpdateRequest request);
}
