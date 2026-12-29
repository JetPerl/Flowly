package com.flowly.api.mapper;

import com.flowly.api.model.dto.UserDto;
import com.flowly.api.model.entity.User;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;
import org.mapstruct.MappingConstants;

@Mapper(componentModel = MappingConstants.ComponentModel.SPRING)
public interface UserMapper {

    @Mapping(target = "id", expression = "java(user != null && user.getId() != null ? user.getId().longValue() : null)")
    UserDto toDto(User user);
}
