package com.flowly.api.mapper;

import com.flowly.api.model.dto.TagDto;
import com.flowly.api.model.entity.Tag;
import com.flowly.api.model.entity.UserTag;
import com.flowly.api.model.enums.CategoryType;
import com.flowly.api.model.request.category.CategoryCreateRequest;
import com.flowly.api.model.request.user.UserUpdateRequest;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mapstruct.factory.Mappers;

import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

@DisplayName("Тесты маппинга TagDto и валидации строковых полей")
class TagMapperAndValidationTest {

    private final TagMapper tagMapper = Mappers.getMapper(TagMapper.class);
    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    @Test
    @DisplayName("TagMapper корректно заполняет метаданные системной метки с пользовательским override")
    void toDto_populatesMetadataFromTagAndOverride() {
        Tag systemTag = Tag.builder()
                .id(7)
                .name("Путешествия")
                .color("#112233")
                .icon("plane")
                .sortOrder(3)
                .isSystem(true)
                .isArchived(false)
                .build();

        UserTag override = UserTag.builder()
                .tag(systemTag)
                .customName("Отпуск")
                .customIcon("part_time")
                .sortOrder(1)
                .isCustomized(true)
                .isHidden(true)
                .build();

        TagDto dto = tagMapper.toDto(systemTag, override);

        assertEquals(7L, dto.id());
        assertEquals("Отпуск", dto.name());
        assertEquals("#112233", dto.color());
        assertEquals("part_time", dto.icon());
        assertEquals(1, dto.sortOrder());
        assertTrue(dto.isSystem());
        assertTrue(dto.isCustomized());
        assertTrue(dto.isHidden());
    }

    @Test
    @DisplayName("Валидация icon разрешает подчёркивания и дефисы (part_time, card-outline) и отклоняет пробелы")
    void iconValidation_allowsUnderscoresAndHyphensRejectsSpaces() {
        CategoryCreateRequest validUnderscore = new CategoryCreateRequest(
                "Подработка", CategoryType.INCOME, null, "part_time", "#2ECC71", 1
        );
        CategoryCreateRequest validHyphen = new CategoryCreateRequest(
                "Карты", CategoryType.EXPENSE, null, "card-outline", "#3498DB", 2
        );
        CategoryCreateRequest invalidSpaces = new CategoryCreateRequest(
                "Ошибка", CategoryType.EXPENSE, null, "bad icon!", "#3498DB", 3
        );

        Set<ConstraintViolation<CategoryCreateRequest>> v1 = validator.validate(validUnderscore);
        Set<ConstraintViolation<CategoryCreateRequest>> v2 = validator.validate(validHyphen);
        Set<ConstraintViolation<CategoryCreateRequest>> v3 = validator.validate(invalidSpaces);

        assertTrue(v1.isEmpty());
        assertTrue(v2.isEmpty());
        assertFalse(v3.isEmpty());
    }

    @Test
    @DisplayName("Валидация baseCurrency принимает 3 латинские буквы или null и отклоняет некорректные значения")
    void currencyCodeValidation_checksLengthAndLatinLetters() {
        assertTrue(validator.validate(new UserUpdateRequest("BYN")).isEmpty());
        assertTrue(validator.validate(new UserUpdateRequest("usd")).isEmpty());
        assertTrue(validator.validate(new UserUpdateRequest(null)).isEmpty());

        assertFalse(validator.validate(new UserUpdateRequest("")).isEmpty());
        assertFalse(validator.validate(new UserUpdateRequest("BY")).isEmpty());
        assertFalse(validator.validate(new UserUpdateRequest("123")).isEmpty());
        assertFalse(validator.validate(new UserUpdateRequest(" BYN")).isEmpty());
    }
}
