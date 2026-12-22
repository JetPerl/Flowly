package com.flowly.api.controller.impl;

import com.flowly.api.controller.InternalUserController;
import com.flowly.api.service.InternalUserService;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class InternalUserControllerImpl implements InternalUserController {

    InternalUserService internalUserService;

    @Override
    public ResponseEntity<Void> deleteUserByKeycloakId(UUID keycloakId) {
        internalUserService.deleteUserByKeycloakId(keycloakId);
        return ResponseEntity.noContent().build();
    }
}

