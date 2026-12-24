package com.flowly.api.controller.impl;

import com.flowly.api.controller.UserController;
import com.flowly.api.model.dto.UserDto;
import com.flowly.api.model.request.user.UserUpdateRequest;
import com.flowly.api.service.UserService;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@Validated
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class UserControllerImpl implements UserController {

    UserService userService;

    @Override
    public ResponseEntity<UserDto> getCurrentUser() {
        return ResponseEntity.ok(userService.getCurrentUser());
    }

    @Override
    public ResponseEntity<UserDto> updateCurrentUser(UserUpdateRequest request) {
        return ResponseEntity.ok(userService.updateCurrentUser(request));
    }

    @Override
    public ResponseEntity<UserDto> uploadAvatar(MultipartFile file) {
        return ResponseEntity.ok(userService.uploadAvatar(file));
    }

    @Override
    public ResponseEntity<UserDto> deleteAvatar() {
        return ResponseEntity.ok(userService.deleteAvatar());
    }
}
