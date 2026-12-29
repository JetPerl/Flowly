package com.flowly.api.service;

import com.flowly.api.model.dto.UserDto;
import com.flowly.api.model.request.user.UserUpdateRequest;
import org.springframework.web.multipart.MultipartFile;

public interface UserService {

    UserDto getCurrentUser();

    UserDto updateCurrentUser(UserUpdateRequest request);

    UserDto uploadAvatar(MultipartFile file);

    UserDto deleteAvatar();
}
