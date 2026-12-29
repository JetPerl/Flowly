package com.flowly.currency.controller;

import com.flowly.currency.config.openapi.paths.ApiPaths;
import com.flowly.currency.service.UserCurrencyPreferencesService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping(ApiPaths.INTERNAL_USERS)
@RequiredArgsConstructor
public class InternalUserCleanupController {

    private final UserCurrencyPreferencesService preferencesService;

    @DeleteMapping("/{keycloakId}")
    public ResponseEntity<Void> deleteUserData(@PathVariable String keycloakId) {
        preferencesService.deleteAllUserData(keycloakId);
        return ResponseEntity.noContent().build();
    }
}

