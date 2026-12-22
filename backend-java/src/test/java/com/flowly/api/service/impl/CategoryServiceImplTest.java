package com.flowly.api.service.impl;

import com.flowly.api.mapper.CategoryMapper;
import com.flowly.api.model.dto.CategoryDto;
import com.flowly.api.model.entity.Category;
import com.flowly.api.model.entity.User;
import com.flowly.api.model.entity.UserCategory;
import com.flowly.api.model.enums.CategoryType;
import com.flowly.api.repository.CategoryRepository;
import com.flowly.api.repository.OperationRepository;
import com.flowly.api.repository.UserCategoryRepository;
import com.flowly.api.security.CurrentUserResolver;
import com.flowly.api.support.AbstractServiceTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mapstruct.factory.Mappers;
import org.mockito.Mock;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;

@DisplayName("Модульные тесты сервиса категорий (CategoryServiceImpl)")
class CategoryServiceImplTest extends AbstractServiceTest {

    @Mock
    CategoryRepository categoryRepository;
    @Mock
    UserCategoryRepository userCategoryRepository;
    @Mock
    OperationRepository operationRepository;
    @Mock
    CurrentUserResolver currentUserResolver;

    CategoryServiceImpl categoryService;

    @BeforeEach
    void setUpService() {
        CategoryMapper categoryMapper = Mappers.getMapper(CategoryMapper.class);
        categoryService = new CategoryServiceImpl(
                categoryRepository,
                categoryMapper,
                userCategoryRepository,
                operationRepository,
                currentUserResolver
        );
        when(currentUserResolver.getCurrentUserId()).thenReturn(DEFAULT_USER_ID);
    }

    @Test
    @DisplayName("Скрытая родительская категория скрывает дочерние и вложенные категории при includeHidden=false")
    void getCategories_excludesDescendantsOfHiddenParentWhenIncludeHiddenFalse() {
        User user = User.builder().id(DEFAULT_USER_ID).build();

        Category food = Category.builder()
                .id(1)
                .name("Еда")
                .type(CategoryType.EXPENSE)
                .sortOrder(1)
                .isSystem(true)
                .isHidden(false)
                .build();
        Category meat = Category.builder()
                .id(2)
                .name("Мясо")
                .type(CategoryType.EXPENSE)
                .parent(food)
                .sortOrder(1)
                .isSystem(true)
                .isHidden(false)
                .build();
        Category steak = Category.builder()
                .id(3)
                .name("Стейки")
                .type(CategoryType.EXPENSE)
                .parent(meat)
                .user(user)
                .sortOrder(1)
                .isSystem(false)
                .isHidden(false)
                .build();
        Category transport = Category.builder()
                .id(4)
                .name("Транспорт")
                .type(CategoryType.EXPENSE)
                .sortOrder(2)
                .isSystem(true)
                .isHidden(false)
                .build();

        UserCategory hiddenFoodOverride = UserCategory.builder()
                .user(user)
                .category(food)
                .isHidden(true)
                .isCustomized(true)
                .build();

        when(categoryRepository.findAllAccessibleByUserId(DEFAULT_USER_ID))
                .thenReturn(List.of(food, meat, steak, transport));
        when(userCategoryRepository.findAllByUserId(DEFAULT_USER_ID))
                .thenReturn(List.of(hiddenFoodOverride));

        List<CategoryDto> treeVisible = categoryService.getCategories(CategoryType.EXPENSE, false, true);
        assertEquals(1, treeVisible.size());
        assertEquals(4L, treeVisible.getFirst().id());

        List<CategoryDto> flatVisible = categoryService.getCategories(CategoryType.EXPENSE, false, false);
        assertEquals(1, flatVisible.size());
        assertEquals(4L, flatVisible.getFirst().id());

        // При includeHidden=true возвращается вся ветка, но собственный флаг isHidden=true только у родителя
        List<CategoryDto> treeWithHidden = categoryService.getCategories(CategoryType.EXPENSE, true, true);
        assertEquals(2, treeWithHidden.size());
        CategoryDto foodDto = treeWithHidden.getFirst();
        assertEquals(1L, foodDto.id());
        assertTrue(Boolean.TRUE.equals(foodDto.isHidden()));
        assertEquals(1, foodDto.children().size());
        assertEquals(2L, foodDto.children().getFirst().id());
        assertFalse(Boolean.TRUE.equals(foodDto.children().getFirst().isHidden()));
        assertEquals(1, foodDto.children().getFirst().children().size());
        assertEquals(3L, foodDto.children().getFirst().children().getFirst().id());
    }
}

