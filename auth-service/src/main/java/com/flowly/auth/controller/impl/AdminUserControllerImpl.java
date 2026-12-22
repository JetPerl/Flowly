package com.flowly.auth.controller.impl;

import com.flowly.auth.controller.AdminUserController;
import com.flowly.auth.service.AdminUserService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class AdminUserControllerImpl implements AdminUserController {

    private final AdminUserService adminUserService;

    @Override
    public ResponseEntity<Void> deleteUser(UUID keycloakId) {
        adminUserService.deleteUser(keycloakId);
        return ResponseEntity.noContent().build();
    }
}

