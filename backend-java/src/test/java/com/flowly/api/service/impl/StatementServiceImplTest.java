package com.flowly.api.service.impl;

import com.flowly.api.client.StatementParserClient;
import com.flowly.api.exception.ForbiddenAccessException;
import com.flowly.api.mapper.StatementMapper;
import com.flowly.api.model.dto.CategoryDto;
import com.flowly.api.model.dto.ParserParsedOperation;
import com.flowly.api.model.dto.ParserStatementSummary;
import com.flowly.api.model.entity.Account;
import com.flowly.api.model.entity.Operation;
import com.flowly.api.model.enums.AccountType;
import com.flowly.api.model.enums.CategoryType;
import com.flowly.api.model.enums.DuplicateStatus;
import com.flowly.api.model.enums.OperationType;
import com.flowly.api.model.enums.TransferDirection;
import com.flowly.api.model.request.operation.OperationCreateRequest;
import com.flowly.api.model.request.statement.StatementConfirmItemRequest;
import com.flowly.api.model.request.statement.StatementConfirmRequest;
import com.flowly.api.model.response.operation.OperationResponse;
import com.flowly.api.model.response.parser.ParserStatementResponse;
import com.flowly.api.model.response.parser.statement.StatementConfirmResponse;
import com.flowly.api.model.response.parser.statement.StatementPreviewResponse;
import com.flowly.api.repository.AccountRepository;
import com.flowly.api.repository.OperationRepository;
import com.flowly.api.service.CategoryService;
import com.flowly.api.service.OperationService;
import com.flowly.api.service.RateService;
import com.flowly.api.support.AbstractServiceTest;
import com.flowly.api.utils.CounterpartyAccountMatcher;
import com.flowly.api.utils.StatementDuplicateDetector;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mapstruct.factory.Mappers;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.springframework.mock.web.MockMultipartFile;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@DisplayName("Модульные тесты сервиса импорта банковских выписок (StatementServiceImpl)")
class StatementServiceImplTest extends AbstractServiceTest {

    @Mock
    AccountRepository accountRepository;
    @Mock
    OperationRepository operationRepository;
    @Mock
    CategoryService categoryService;
    @Mock
    OperationService operationService;
    @Mock
    StatementParserClient statementParserClient;
    @Mock
    RateService rateService;

    StatementServiceImpl statementService;

    @BeforeEach
    void setUpService() {
        StatementMapper statementMapper = Mappers.getMapper(StatementMapper.class);
        StatementDuplicateDetector duplicateDetector = new StatementDuplicateDetector(operationRepository);
        CounterpartyAccountMatcher counterpartyMatcher = new CounterpartyAccountMatcher();

        statementService = new StatementServiceImpl(
                accountRepository,
                categoryService,
                operationService,
                statementParserClient,
                rateService,
                statementMapper,
                duplicateDetector,
                counterpartyMatcher
        );
    }

    /**
     * Проверяет формирование предпросмотра выписки:
     * 1) совпадение по сумме и дате в пределах окна помечается как POSSIBLE_DUPLICATE и снимается с выбора;
     * 2) для операции перевода на копилку автоматически подбирается накопительный счёт пользователя.
     */
    @Test
    @DisplayName("Предпросмотр выписки: выявление дубликатов и автоподбор счёта для перевода")
    void previewStatement_detectsDuplicatesAndSuggestsSavingsAccountForTransfer() {
        Account cardAccount = account(1, "Альфа Карта", "BYN", AccountType.CARD, "500.00");
        Account savingsAccount = account(2, "Копилка", "BYN", AccountType.SAVINGS, "100.00");

        when(accountRepository.findById(1)).thenReturn(Optional.of(cardAccount));
        when(accountRepository.findByUserId(DEFAULT_USER_ID)).thenReturn(List.of(cardAccount, savingsAccount));
        when(categoryService.getCategories(null, false, false)).thenReturn(List.of(
                new CategoryDto(5L, "Продукты", CategoryType.EXPENSE, null, null, null, 1, true, false, false, List.of())
        ));

        ParserStatementResponse parsed = new ParserStatementResponse(
                "Альфа-Банк",
                "BYN",
                LocalDate.of(2026, 11, 20),
                LocalDate.of(2026, 11, 25),
                new ParserStatementSummary(new BigDecimal("550.00"), new BigDecimal("500.00"), BigDecimal.ZERO, new BigDecimal("50.00"), true, BigDecimal.ZERO),
                List.of(),
                List.of(
                        new ParserParsedOperation(
                                LocalDateTime.of(2026, 11, 21, 12, 0),
                                new BigDecimal("40.00"),
                                "BYN",
                                OperationType.EXPENSE,
                                null,
                                "GREEN",
                                "MINSK",
                                "5411",
                                5,
                                "Покупка продуктов",
                                false,
                                0.98
                        ),
                        new ParserParsedOperation(
                                LocalDateTime.of(2026, 11, 22, 18, 30),
                                new BigDecimal("10.00"),
                                "BYN",
                                OperationType.TRANSFER,
                                TransferDirection.OUTGOING,
                                "Копилка",
                                null,
                                null,
                                null,
                                "Перевод на копилку",
                                false,
                                0.99
                        )
                )
        );

        when(statementParserClient.parseStatement(any(), eq("BYN"), any())).thenReturn(parsed);

        Operation existingDup = operation(77, cardAccount, OperationType.EXPENSE, "40.00", utcDateTime(2026, 11, 22, 10, 0));
        when(operationRepository.findAllByAccountIdAndDateBetween(eq(1), any(), any()))
                .thenReturn(List.of(existingDup));

        MockMultipartFile file = new MockMultipartFile("file", "alfa.pdf", "application/pdf", "dummy".getBytes());
        StatementPreviewResponse preview = statementService.previewStatement(1, file);

        assertEquals(2, preview.totalOperations());
        assertEquals(1, preview.duplicateCount());
        assertEquals(1, preview.transferCount());

        assertEquals(DuplicateStatus.POSSIBLE_DUPLICATE, preview.operations().getFirst().duplicateStatus());
        assertEquals(77, preview.operations().getFirst().existingOperationId());
        assertFalse(preview.operations().getFirst().selectedByDefault());

        assertEquals(DuplicateStatus.NONE, preview.operations().get(1).duplicateStatus());
        assertEquals(2, preview.operations().get(1).suggestedRelatedAccountId());
        assertEquals("Копилка", preview.operations().get(1).suggestedRelatedAccountName());
        assertTrue(preview.operations().get(1).selectedByDefault());
    }

    /**
     * Проверяет подтверждение импорта операций в одной валюте:
     * 1) OUTGOING с целевым счётом -> парный TRANSFER со списанием с импортируемого счёта;
     * 2) INCOMING с целевым счётом -> парный TRANSFER со списанием со счёта-источника и зачислением на импортируемый;
     * 3) OUTGOING без второго счёта -> конвертация в односторонний расход (EXPENSE).
     */
    @Test
    @DisplayName("Подтверждение импорта: исходящий/входящий переводы и fallback в одиночную операцию")
    void confirmImport_handlesOutgoingIncomingTransfersAndFallbackSingleOperation() {
        Account cardAccount = account(1, "Альфа Карта", "BYN", AccountType.CARD, "650.00");
        Account savingsAccount = account(2, "Копилка", "BYN", AccountType.SAVINGS, "110.00");
        Account cashAccount = account(3, "Наличные", "BYN", AccountType.CASH, "200.00");

        when(accountRepository.findById(1)).thenReturn(Optional.of(cardAccount));
        when(accountRepository.findByUserId(DEFAULT_USER_ID)).thenReturn(List.of(cardAccount, savingsAccount, cashAccount));

        OperationResponse dummyOpResponse = new OperationResponse(
                101, "TRANSFER", new BigDecimal("100.00"), "BYN", "Без категории",
                null, null, null, "Наличные", 3, null, null, 1, 555,
                null, null, null, List.of(), null, null, false, utcDateTime(2026, 11, 25, 14, 0)
        );
        when(operationService.createOperation(any())).thenReturn(dummyOpResponse);

        OffsetDateTime dt = utcDateTime(2026, 11, 25, 14, 0);
        StatementConfirmRequest request = new StatementConfirmRequest(
                1,
                List.of(
                        new StatementConfirmItemRequest(
                                OperationType.TRANSFER,
                                TransferDirection.OUTGOING,
                                new BigDecimal("15.00"),
                                "BYN",
                                null,
                                2,
                                null,
                                dt,
                                "Копилка",
                                null,
                                null,
                                "От округлений",
                                null
                        ),
                        new StatementConfirmItemRequest(
                                OperationType.TRANSFER,
                                TransferDirection.INCOMING,
                                new BigDecimal("100.00"),
                                "BYN",
                                null,
                                3,
                                null,
                                dt,
                                "Пополнение наличными",
                                null,
                                null,
                                "Внесение через банкомат",
                                null
                        ),
                        new StatementConfirmItemRequest(
                                OperationType.TRANSFER,
                                TransferDirection.OUTGOING,
                                new BigDecimal("50.00"),
                                "BYN",
                                8,
                                null,
                                null,
                                dt,
                                "Перевод другу",
                                null,
                                null,
                                "Внешний перевод",
                                null
                        )
                )
        );

        StatementConfirmResponse response = statementService.confirmImport(request);

        assertEquals(3, response.importedCount());
        assertEquals(2, response.transfersCreatedCount());
        assertEquals(1, response.singleOperationsCreatedCount());
        assertAmountEquals("650.00", response.updatedAccountBalance());
        verifyNoInteractions(rateService);

        ArgumentCaptor<OperationCreateRequest> captor = ArgumentCaptor.forClass(OperationCreateRequest.class);
        verify(operationService, times(3)).createOperation(captor.capture());

        List<OperationCreateRequest> calls = captor.getAllValues();

        assertEquals(OperationType.TRANSFER, calls.getFirst().type());
        assertEquals(1L, calls.getFirst().accountId());
        assertEquals(2L, calls.getFirst().relatedAccountId());

        assertEquals(OperationType.TRANSFER, calls.get(1).type());
        assertEquals(3L, calls.get(1).accountId());
        assertEquals(1L, calls.get(1).relatedAccountId());

        assertEquals(OperationType.EXPENSE, calls.get(2).type());
        assertEquals(1L, calls.get(2).accountId());
        assertNull(calls.get(2).relatedAccountId());
        assertEquals(8L, calls.get(2).categoryId());
    }

    /**
     * Проверяет автоматическую конвертацию валют через RateService при импорте
     * мультивалютных переводов (BYN <-> EUR), когда targetAmount не передан вручную.
     */
    @Test
    @DisplayName("Подтверждение импорта: автоматическая конвертация валют при мультивалютном переводе")
    void confirmImport_convertsAmountViaRateServiceForCrossCurrencyTransfers() {
        Account bynAccount = account(38, "Основной счёт BYN", "BYN", AccountType.CARD, "500.00");
        Account eurAccount = account(39, "Alfabank", "EUR", AccountType.CARD, "50.00");

        when(accountRepository.findById(38)).thenReturn(Optional.of(bynAccount));
        when(accountRepository.findByUserId(DEFAULT_USER_ID)).thenReturn(List.of(bynAccount, eurAccount));
        when(rateService.convert(new BigDecimal("40.00"), "BYN", "EUR")).thenReturn(new BigDecimal("12.14"));
        when(rateService.convert(new BigDecimal("100.00"), "BYN", "EUR")).thenReturn(new BigDecimal("30.34"));

        OperationResponse dummyOpResponse = new OperationResponse(
                102, "TRANSFER", new BigDecimal("40.00"), "BYN", "Без категории",
                null, null, null, "Основной счёт BYN", 38, null, null, 39, 700,
                null, null, null, List.of(), null, null, false, utcDateTime(2026, 11, 14, 15, 32)
        );
        when(operationService.createOperation(any())).thenReturn(dummyOpResponse);

        OffsetDateTime dt = utcDateTime(2026, 11, 14, 15, 32);
        StatementConfirmRequest request = new StatementConfirmRequest(
                38,
                List.of(
                        new StatementConfirmItemRequest(
                                OperationType.TRANSFER,
                                TransferDirection.OUTGOING,
                                new BigDecimal("40.00"),
                                "BYN",
                                null,
                                39,
                                null,
                                dt,
                                "BNB-Bank Cash",
                                "MINSK",
                                null,
                                "Выдача наличных",
                                null
                        ),
                        new StatementConfirmItemRequest(
                                OperationType.TRANSFER,
                                TransferDirection.INCOMING,
                                new BigDecimal("100.00"),
                                "BYN",
                                null,
                                39,
                                null,
                                dt,
                                "BNB-Bank Cash",
                                "MINSK",
                                null,
                                "Пополнение наличными",
                                null
                        )
                )
        );

        statementService.confirmImport(request);

        ArgumentCaptor<OperationCreateRequest> captor = ArgumentCaptor.forClass(OperationCreateRequest.class);
        verify(operationService, times(2)).createOperation(captor.capture());

        List<OperationCreateRequest> calls = captor.getAllValues();

        // OUTGOING: списание 40.00 BYN со счёта 38, зачисление 12.14 EUR на счёт 39
        assertEquals(38L, calls.getFirst().accountId());
        assertAmountEquals("40.00", calls.getFirst().amount());
        assertEquals(39L, calls.getFirst().relatedAccountId());
        assertAmountEquals("12.14", calls.getFirst().targetAmount());

        // INCOMING: списание 30.34 EUR со счёта 39, зачисление 100.00 BYN на счёт 38
        assertEquals(39L, calls.get(1).accountId());
        assertAmountEquals("30.34", calls.get(1).amount());
        assertEquals(38L, calls.get(1).relatedAccountId());
        assertAmountEquals("100.00", calls.get(1).targetAmount());
    }

    /**
     * Проверяет защиту от несанкционированного доступа при подтверждении импорта:
     * если указан целевой счёт (relatedAccountId), не принадлежащий текущему пользователю,
     * выбрасывается ForbiddenAccessException и ни одна операция не создаётся.
     */
    @Test
    @DisplayName("Подтверждение импорта: запрет доступа при указании чужого целевого счёта")
    void confirmImport_throwsForbiddenWhenCounterpartyAccountBelongsToAnotherUser() {
        Account cardAccount = account(1, "Альфа Карта", "BYN", AccountType.CARD, "500.00");

        when(accountRepository.findById(1)).thenReturn(Optional.of(cardAccount));
        when(accountRepository.findByUserId(DEFAULT_USER_ID)).thenReturn(List.of(cardAccount));

        StatementConfirmRequest request = new StatementConfirmRequest(
                1,
                List.of(
                        new StatementConfirmItemRequest(
                                OperationType.TRANSFER,
                                TransferDirection.OUTGOING,
                                new BigDecimal("25.00"),
                                "BYN",
                                null,
                                999,
                                null,
                                utcDateTime(2026, 11, 25, 14, 0),
                                "Чужой счёт",
                                null,
                                null,
                                null,
                                null
                        )
                )
        );

        assertThrows(ForbiddenAccessException.class, () -> statementService.confirmImport(request));
        verify(operationService, never()).createOperation(any());
    }
}
