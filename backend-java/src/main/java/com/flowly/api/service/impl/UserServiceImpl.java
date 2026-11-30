package com.flowly.api.service.impl;

import com.flowly.api.exception.ResourceNotFoundException;
import com.flowly.api.mapper.UserMapper;
import com.flowly.api.model.dto.UserDto;
import com.flowly.api.model.entity.User;
import com.flowly.api.model.request.user.UserUpdateRequest;
import com.flowly.api.repository.UserRepository;
import com.flowly.api.service.UserService;
import com.flowly.api.utils.SecurityUtils;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Locale;

@Service
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class UserServiceImpl implements UserService {

    UserRepository userRepository;
    UserMapper userMapper;

    @Override
    @Transactional(readOnly = true)
    public UserDto getCurrentUser() {
        User user = getCurrentUserEntity();
        return userMapper.toDto(user);
    }

    @Override
    @Transactional
    public UserDto updateCurrentUser(UserUpdateRequest request) {
        User user = getCurrentUserEntity();

        if (request.baseCurrency() != null && !request.baseCurrency().isBlank()) {
            user.setBaseCurrency(request.baseCurrency().trim().toUpperCase(Locale.ROOT));
        }

        User saved = userRepository.save(user);
        return userMapper.toDto(saved);
    }

    private User getCurrentUserEntity() {
        Integer userId = SecurityUtils.getCurrentUserId();
        return userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("Пользователь с ID " + userId + " не найден"));
    }
}
