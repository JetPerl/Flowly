package com.flowly.api.service.impl;

import com.flowly.api.exception.BusinessValidationException;
import com.flowly.api.mapper.OperationMapper;
import com.flowly.api.mapper.TagMapper;
import com.flowly.api.model.entity.Account;
import com.flowly.api.model.entity.Category;
import com.flowly.api.model.entity.Operation;
import com.flowly.api.model.entity.User;
import com.flowly.api.model.enums.AccountType;
import com.flowly.api.model.enums.CategoryType;
import com.flowly.api.model.enums.OperationType;
import com.flowly.api.model.request.operation.OperationCreateRequest;
import com.flowly.api.repository.AccountRepository;
import com.flowly.api.repository.CategoryRepository;
import com.flowly.api.repository.OperationRepository;
import com.flowly.api.repository.TagRepository;
import com.flowly.api.repository.UserCategoryRepository;
import com.flowly.api.repository.UserTagRepository;
import com.flowly.api.security.CurrentUserResolver;
import com.flowly.api.service.FileStorageService;
import com.flowly.api.service.RateService;
import com.flowly.api.support.AbstractServiceTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mapstruct.factory.Mappers;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@DisplayName("Модульные тесты пакетного импорта в OperationServiceImpl")
class OperationServiceImplBatchTest extends AbstractServiceTest {

    @Mock
    OperationRepository operationRepository;
    @Mock
    AccountRepository accountRepository;
    @Mock
    CategoryRepository categoryRepository;
    @Mock
    TagRepository tagRepository;
    @Mock
    UserCategoryRepository userCategoryRepository;
    @Mock
    UserTagRepository userTagRepository;
    @Mock
    RateService rateService;
    @Mock
    FileStorageService fileStorageService;
    @Mock
    CurrentUserResolver currentUserResolver;

    OperationServiceImpl operationService;

    @BeforeEach
    void setUp() {
        TagMapper tagMapper = Mappers.getMapper(TagMapper.class);
        OperationMapper operationMapper = Mappers.getMapper(OperationMapper.class);

        operationService = new OperationServiceImpl(
                operationRepository,
                accountRepository,
                operationMapper,
                categoryRepository,
                tagRepository,
                userCategoryRepository,
                userTagRepository,
                rateService,
                fileStorageService,
                tagMapper,
                currentUserResolver
        );
        when(currentUserResolver.getCurrentUserId()).thenReturn(DEFAULT_USER_ID);
    }

    @Test
    @DisplayName("Пакетный импорт присваивает уникальные transferId и проверяет баланс CASH по итогам пачки")
    void createOperationsBatch_assignsUniqueTransferIdsAndDefersCashValidation() {
        User owner = User.builder().id(DEFAULT_USER_ID).build();
        Account cashAccount = account(1, "Наличные", "BYN", AccountType.CASH, "10.00");
        cashAccount.setUser(owner);
        Account savingsAccount = account(2, "Копилка", "BYN", AccountType.SAVINGS, "500.00");
        savingsAccount.setUser(owner);

        when(accountRepository.findByIdForUpdate(1)).thenReturn(Optional.of(cashAccount));
        when(accountRepository.findByIdForUpdate(2)).thenReturn(Optional.of(savingsAccount));
        when(userCategoryRepository.findAllByUserId(DEFAULT_USER_ID)).thenReturn(List.of());
        when(userTagRepository.findAllByUserId(DEFAULT_USER_ID)).thenReturn(List.of());
        when(operationRepository.nextTransferId()).thenReturn(1001L, 1002L);
        when(rateService.convert(any(), any(), any())).thenAnswer(inv -> inv.getArgument(0));
        when(operationRepository.saveAll(any())).thenAnswer(inv -> inv.getArgument(0));

        OffsetDateTime dt = utcDateTime(2026, 11, 25, 12, 0);
        // Сначала расход 30 BYN на CASH (баланс временно -20), затем пополнение 50 BYN -> итог +30 BYN
        List<OperationCreateRequest> requests = List.of(
                new OperationCreateRequest(
                        OperationType.TRANSFER, new BigDecimal("30.00"), "BYN",
                        1L, null, 2L, null, dt, "В копилку", null, null, null, null, false, null
                ),
                new OperationCreateRequest(
                        OperationType.TRANSFER, new BigDecimal("50.00"), "BYN",
                        2L, null, 1L, null, dt, "Снятие", null, null, null, null, false, null
                )
        );

        operationService.createOperationsBatch(requests);

        assertAmountEquals("30.00", cashAccount.getBalance());
        assertAmountEquals("480.00", savingsAccount.getBalance());

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<Operation>> savedOpsCaptor = ArgumentCaptor.forClass(List.class);
        verify(operationRepository).saveAll(savedOpsCaptor.capture());
        List<Operation> saved = savedOpsCaptor.getValue();
        assertEquals(4, saved.size());
        Set<Integer> transferIds = saved.stream().map(Operation::getTransferId).collect(Collectors.toSet());
        assertEquals(Set.of(1001, 1002), transferIds);
    }

    @Test
    @DisplayName("Пакетный импорт отклоняет категорию с несовпадающим типом (EXPENSE для INCOME)")
    void createOperationsBatch_rejectsMismatchedCategoryType() {
        User owner = User.builder().id(DEFAULT_USER_ID).build();
        Account card = account(1, "Карта", "BYN", AccountType.CARD, "100.00");
        card.setUser(owner);
        Category expenseCategory = Category.builder()
                .id(5)
                .name("Продукты")
                .type(CategoryType.EXPENSE)
                .isSystem(true)
                .isHidden(false)
                .build();

        when(accountRepository.findByIdForUpdate(1)).thenReturn(Optional.of(card));
        when(categoryRepository.findAllById(any())).thenReturn(List.of(expenseCategory));
        when(userCategoryRepository.findAllByUserId(DEFAULT_USER_ID)).thenReturn(List.of());
        when(userTagRepository.findAllByUserId(DEFAULT_USER_ID)).thenReturn(List.of());

        OperationCreateRequest invalid = new OperationCreateRequest(
                OperationType.INCOME, new BigDecimal("25.00"), "BYN",
                1L, 5L, null, null, utcDateTime(2026, 11, 25, 12, 0),
                "Возврат", null, null, null, null, false, null
        );

        assertThrows(BusinessValidationException.class, () -> operationService.createOperationsBatch(List.of(invalid)));
    }
}
