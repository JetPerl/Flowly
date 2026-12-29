package com.flowly.api.service.impl;

import com.flowly.api.client.StatementParserClient;
import com.flowly.api.exception.ForbiddenAccessException;
import com.flowly.api.exception.ResourceNotFoundException;
import com.flowly.api.mapper.StatementMapper;
import com.flowly.api.model.dto.CategoryDto;
import com.flowly.api.model.dto.ParserDiagnostics;
import com.flowly.api.model.dto.ParserNotice;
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
import com.flowly.api.security.CurrentUserResolver;
import com.flowly.api.service.CategoryService;
import com.flowly.api.service.OperationService;
import com.flowly.api.service.RateService;
import com.flowly.api.support.AbstractServiceTest;
import com.flowly.api.utils.CounterpartyAccountMatcher;
import com.flowly.api.utils.MerchantCategoryHistoryResolver;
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
    @Mock
    CurrentUserResolver currentUserResolver;

    StatementServiceImpl statementService;

    @BeforeEach
    void setUpService() {
        StatementMapper statementMapper = Mappers.getMapper(StatementMapper.class);
        StatementDuplicateDetector duplicateDetector = new StatementDuplicateDetector(operationRepository);
        CounterpartyAccountMatcher counterpartyMatcher = new CounterpartyAccountMatcher();
        MerchantCategoryHistoryResolver historyResolver = new MerchantCategoryHistoryResolver(operationRepository);

        statementService = new StatementServiceImpl(
                accountRepository,
                categoryService,
                operationService,
                statementParserClient,
                rateService,
                statementMapper,
                duplicateDetector,
                counterpartyMatcher,
                historyResolver,
                currentUserResolver
        );
        org.mockito.Mockito.lenient().when(currentUserResolver.getCurrentUserId()).thenReturn(DEFAULT_USER_ID);
    }

    @Test
    @DisplayName("Предпросмотр выписки: выявление дубликатов и автоподбор счёта для перевода")
    void previewStatement_detectsDuplicatesAndSuggestsSavingsAccountForTransfer() {
        Account cardAccount = account(1, "Альфа Карта", "BYN", AccountType.CARD, "500.00");
        Account savingsAccount = account(2, "Копилка", "BYN", AccountType.SAVINGS, "100.00");

        when(accountRepository.findByUserId(DEFAULT_USER_ID)).thenReturn(List.of(cardAccount, savingsAccount));
        when(categoryService.getCategories(null, false, false)).thenReturn(List.of(
                new CategoryDto(5L, "Продукты", CategoryType.EXPENSE, null, null, null, 1, true, false, false, List.of())
        ));

        ParserStatementResponse parsed = new ParserStatementResponse(
                "Альфа-Банк",
                "BYN",
                LocalDate.of(2026, 11, 20),
                LocalDate.of(2026, 11, 25),
                new ParserStatementSummary(
                        new BigDecimal("550.00"),
                        new BigDecimal("500.00"),
                        BigDecimal.ZERO,
                        new BigDecimal("50.00"),
                        true,
                        BigDecimal.ZERO
                ),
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
        when(operationService.createOperationsBatch(any())).thenReturn(List.of(dummyOpResponse, dummyOpResponse, dummyOpResponse));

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

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<OperationCreateRequest>> captor = ArgumentCaptor.forClass(List.class);
        verify(operationService).createOperationsBatch(captor.capture());

        List<OperationCreateRequest> calls = captor.getValue();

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
        when(operationService.createOperationsBatch(any())).thenReturn(List.of(dummyOpResponse, dummyOpResponse));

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

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<OperationCreateRequest>> captor = ArgumentCaptor.forClass(List.class);
        verify(operationService).createOperationsBatch(captor.capture());

        List<OperationCreateRequest> calls = captor.getValue();

        assertEquals(38L, calls.getFirst().accountId());
        assertAmountEquals("40.00", calls.getFirst().amount());
        assertEquals(39L, calls.getFirst().relatedAccountId());
        assertAmountEquals("12.14", calls.getFirst().targetAmount());

        assertEquals(39L, calls.get(1).accountId());
        assertAmountEquals("30.34", calls.get(1).amount());
        assertEquals(38L, calls.get(1).relatedAccountId());
        assertAmountEquals("100.00", calls.get(1).targetAmount());
    }

    @Test
    @DisplayName("Подтверждение импорта: запрет доступа при указании чужого целевого счёта")
    void confirmImport_throwsForbiddenWhenCounterpartyAccountBelongsToAnotherUser() {
        Account cardAccount = account(1, "Альфа Карта", "BYN", AccountType.CARD, "500.00");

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
        verify(operationService, never()).createOperationsBatch(any());
        verify(operationService, never()).createOperation(any());
    }

    @Test
    @DisplayName("Подтверждение импорта: сохранение исходной валюты операции на счёте в другой валюте")
    void confirmImport_preservesOriginalOperationCurrencyOnSingleOperation() {
        Account bynAccount = account(1, "Основная карта", "BYN", AccountType.CARD, "500.00");
        when(accountRepository.findById(1)).thenReturn(Optional.of(bynAccount));
        when(accountRepository.findByUserId(DEFAULT_USER_ID)).thenReturn(List.of(bynAccount));

        OperationResponse savedOp = new OperationResponse(
                201, "EXPENSE", new BigDecimal("10.00"), "EUR", "Покупки",
                null, null, null, "Основная карта", 1, null, null, null, null,
                "Amazon", null, null, List.of(), null, null, false, utcDateTime(2026, 11, 25, 14, 0)
        );
        when(operationService.createOperationsBatch(any())).thenReturn(List.of(savedOp));

        StatementConfirmRequest request = new StatementConfirmRequest(
                1,
                List.of(
                        new StatementConfirmItemRequest(
                                OperationType.EXPENSE,
                                null,
                                new BigDecimal("10.00"),
                                "EUR",
                                5,
                                null,
                                null,
                                utcDateTime(2026, 11, 25, 14, 0),
                                "Amazon",
                                null,
                                null,
                                "Оплата в EUR",
                                null
                        )
                )
        );

        statementService.confirmImport(request);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<OperationCreateRequest>> captor = ArgumentCaptor.forClass(List.class);
        verify(operationService).createOperationsBatch(captor.capture());

        OperationCreateRequest sent = captor.getValue().getFirst();
        assertAmountEquals("10.00", sent.amount());
        assertEquals("EUR", sent.currency());
        verifyNoInteractions(rateService);
    }

    @Test
    @DisplayName("Предпросмотр выписки: приоритет истории категорий пользователя и подбор счёта наличных по MCC")
    void previewStatement_prefersUserMerchantHistoryAndMatchesCashAccountByMcc() {
        Account cardAccount = account(1, "Основная карта", "BYN", AccountType.CARD, "500.00");
        Account cashAccount = account(3, "Наличные", "BYN", AccountType.CASH, "50.00");

        when(accountRepository.findByUserId(DEFAULT_USER_ID)).thenReturn(List.of(cardAccount, cashAccount));
        when(categoryService.getCategories(null, false, false)).thenReturn(List.of(
                new CategoryDto(26L, "Другое", CategoryType.EXPENSE, null, null, null, 1, true, false, false, List.of()),
                new CategoryDto(46L, "Каршеринг", CategoryType.EXPENSE, null, null, null, 2, true, false, false, List.of())
        ));
        when(operationRepository.findMerchantCategoryHistory(eq(List.of(1, 3)), any()))
                .thenReturn(List.<Object[]>of(new Object[]{"Hello", OperationType.EXPENSE, 46}));

        ParserStatementResponse parsed = new ParserStatementResponse(
                "ОАО «БНБ-Банк»",
                "BYN",
                LocalDate.of(2026, 11, 1),
                LocalDate.of(2026, 11, 30),
                new ParserStatementSummary(
                        BigDecimal.ZERO,
                        new BigDecimal("52.65"),
                        new BigDecimal("100.00"),
                        new BigDecimal("47.35"),
                        true,
                        BigDecimal.ZERO
                ),
                List.of(),
                List.of(
                        new ParserParsedOperation(
                                LocalDateTime.of(2026, 11, 10, 18, 49),
                                new BigDecimal("7.35"),
                                "BYN",
                                OperationType.EXPENSE,
                                null,
                                "SHOP Hello 12",
                                "MINSK",
                                "7512",
                                26,
                                null,
                                false,
                                0.9
                        ),
                        new ParserParsedOperation(
                                LocalDateTime.of(2026, 11, 14, 15, 32),
                                new BigDecimal("40.00"),
                                "BYN",
                                OperationType.TRANSFER,
                                TransferDirection.OUTGOING,
                                "ATM 0042",
                                "MINSK",
                                "6011",
                                null,
                                null,
                                false,
                                0.9
                        )
                )
        );

        when(statementParserClient.parseStatement(any(), eq("BYN"), any())).thenReturn(parsed);
        when(operationRepository.findAllByAccountIdAndDateBetween(eq(1), any(), any())).thenReturn(List.of());

        MockMultipartFile file = new MockMultipartFile("file", "bnb.pdf", "application/pdf", "dummy".getBytes());
        StatementPreviewResponse preview = statementService.previewStatement(1, file, "Europe/Minsk");

        assertEquals(46, preview.operations().getFirst().suggestedCategoryId());
        assertEquals("Каршеринг", preview.operations().getFirst().suggestedCategoryName());
        assertEquals(3, preview.operations().get(1).suggestedRelatedAccountId());
        assertEquals("Наличные", preview.operations().get(1).suggestedRelatedAccountName());
    }

    @Test
    @DisplayName("Предпросмотр выписки: 404 для несуществующего счёта и 403 для чужого счёта")
    void previewStatement_throwsNotFoundOrForbiddenForUnownedAccount() {
        Account cardAccount = account(1, "Основная карта", "BYN", AccountType.CARD, "500.00");
        MockMultipartFile file = new MockMultipartFile("file", "bnb.pdf", "application/pdf", "dummy".getBytes());

        when(accountRepository.findByUserId(DEFAULT_USER_ID)).thenReturn(List.of(cardAccount));
        when(accountRepository.existsById(999)).thenReturn(false);
        when(accountRepository.existsById(777)).thenReturn(true);

        assertThrows(ResourceNotFoundException.class, () -> statementService.previewStatement(999, file));
        assertThrows(ForbiddenAccessException.class, () -> statementService.previewStatement(777, file));
        verifyNoInteractions(statementParserClient);
    }

    @Test
    @DisplayName("Подбор счёта контрагента: MCC 6011 не привязывает BYN-операцию к Наличные USD")
    void counterpartyMatcher_doesNotMatchWrongCurrencyCashAccountForMcc6011() {
        CounterpartyAccountMatcher matcher = new CounterpartyAccountMatcher();
        Account usdCash = account(49, "Наличные USD", "USD", AccountType.CASH, "100.00");
        Account bynCash = account(50, "Наличные BYN", "BYN", AccountType.CASH, "50.00");

        assertTrue(matcher.suggestCounterpartyAccount("Вывод средств", null, "6011", "BYN", List.of(usdCash)).isEmpty());
        assertEquals(
                50,
                matcher.suggestCounterpartyAccount("Вывод средств", null, "6011", "BYN", List.of(usdCash, bynCash))
                        .orElseThrow()
                        .getId()
        );
    }

    @Test
    @DisplayName("J-1, J-2, J-4: предупреждение при несовпадении валют, полдень для hasTime=false и поиск дубля по originalAmount без пересчёта")
    void previewStatement_warnsOnCurrencyMismatchNormalizesDateOnlyAndMatchesOriginalCurrency() {
        Account bynAccount = account(1, "Основная карта", "BYN", AccountType.CARD, "500.00");
        when(accountRepository.findByUserId(DEFAULT_USER_ID)).thenReturn(List.of(bynAccount));
        when(categoryService.getCategories(null, false, false)).thenReturn(List.of());

        ParserParsedOperation op = new ParserParsedOperation(
                LocalDateTime.of(2026, 11, 26, 0, 0),
                false,
                new BigDecimal("35.20"),
                "BYN",
                new BigDecimal("10.00"),
                "EUR",
                OperationType.EXPENSE,
                null,
                "Steam",
                null,
                null,
                null,
                null,
                false,
                0.98
        );
        ParserStatementResponse parsed = new ParserStatementResponse(
                "ЗАО «Альфа-Банк»",
                "USD",
                LocalDate.of(2026, 11, 1),
                LocalDate.of(2026, 11, 30),
                "regex_fast_path",
                0.95,
                new ParserStatementSummary(null, null, BigDecimal.ZERO, new BigDecimal("35.20"), false, null),
                List.of(),
                List.of(op)
        );
        when(statementParserClient.parseStatement(any(), eq("BYN"), any())).thenReturn(parsed);

        Operation existingEur = Operation.builder()
                .id(88)
                .account(bynAccount)
                .type(OperationType.EXPENSE)
                .amount(new BigDecimal("10.00"))
                .currency("EUR")
                .merchant("Steam")
                .date(utcDateTime(2026, 11, 26, 10, 0))
                .build();
        when(operationRepository.findAllByAccountIdAndDateBetween(eq(1), any(), any()))
                .thenReturn(List.of(existingEur));

        MockMultipartFile file = new MockMultipartFile("file", "alfa.pdf", "application/pdf", "dummy".getBytes());
        StatementPreviewResponse preview = statementService.previewStatement(1, file, "Europe/Minsk");

        // J-2: предупреждение о несовпадении валюты выписки и счёта
        assertTrue(preview.warnings().stream().anyMatch(w -> w.contains("USD") && w.contains("BYN")));

        // J-4: hasTime=false -> полдень 12:00 в часовом поясе пользователя
        assertEquals(12, preview.operations().getFirst().dateTime().getHour());

        // J-1: дубль найден по originalAmount/originalCurrency без вызова rateService
        assertEquals(DuplicateStatus.POSSIBLE_DUPLICATE, preview.operations().getFirst().duplicateStatus());
        assertEquals(88, preview.operations().getFirst().existingOperationId());
        assertFalse(preview.operations().getFirst().hasTime());
        verifyNoInteractions(rateService);
    }

    @Test
    @DisplayName("Приоритет statementTimezone, фильтрация технических предупреждений, диакритика и FX-подбор счёта")
    void previewStatement_honorsStatementTimezoneSanitizesWarningsFoldsDiacriticsAndMatchesFxAccount() {
        Account eurAcc = account(10, "Revolut EUR", "EUR", AccountType.CARD, "500.00");
        Account plnAcc = account(11, "Revolut PLN", "PLN", AccountType.CARD, "200.00");

        when(accountRepository.findByUserId(DEFAULT_USER_ID)).thenReturn(List.of(eurAcc, plnAcc));
        when(categoryService.getCategories(null, false, false)).thenReturn(List.of(
                new CategoryDto(12L, "Продукты питания", CategoryType.EXPENSE, null, null, null, 1, true, false, false, List.of())
        ));
        when(operationRepository.findMerchantCategoryHistory(eq(List.of(10, 11)), any()))
                .thenReturn(List.<Object[]>of(new Object[]{"Zabka", OperationType.EXPENSE, 12}));

        ParserParsedOperation zabkaOp = new ParserParsedOperation(
                LocalDateTime.of(2026, 7, 10, 21, 40),
                true,
                new BigDecimal("10.50"),
                "EUR",
                new BigDecimal("45.15"),
                "PLN",
                OperationType.EXPENSE,
                null,
                "Żabka",
                null,
                null,
                null,
                null,
                "Fee: €0.10",
                false,
                0.98
        );
        ParserParsedOperation fxOp = new ParserParsedOperation(
                LocalDateTime.of(2026, 7, 12, 0, 0),
                false,
                new BigDecimal("15.00"),
                "EUR",
                new BigDecimal("64.80"),
                "PLN",
                OperationType.TRANSFER,
                TransferDirection.OUTGOING,
                "Exchange to PLN",
                null,
                null,
                null,
                null,
                null,
                false,
                0.98
        );

        ParserStatementResponse parsed = new ParserStatementResponse(
                "Revolut Bank UAB",
                "EUR",
                "Europe/Moscow",
                LocalDate.of(2026, 7, 1),
                LocalDate.of(2026, 7, 31),
                "regex_fast_path",
                0.98,
                new ParserStatementSummary(new BigDecimal("100.00"), new BigDecimal("74.50"), BigDecimal.ZERO, new BigDecimal("25.50"), true, BigDecimal.ZERO),
                List.of("Чанк 1/6 не распознан: InternalServerError 503", "LLM временно недоступен"),
                List.of(new ParserNotice("PARTIAL_REVIEW_RECOMMENDED", "info", "Проверьте список операций перед импортом")),
                new ParserDiagnostics("regex_fast_path", 0, false, 0.98, 0, 0, 0, null, List.of("InternalServerError")),
                List.of(zabkaOp, fxOp)
        );
        when(statementParserClient.parseStatement(any(), eq("EUR"), any())).thenReturn(parsed);
        when(operationRepository.findAllByAccountIdAndDateBetween(eq(10), any(), any())).thenReturn(List.of());

        MockMultipartFile file = new MockMultipartFile("file", "revolut.pdf", "application/pdf", "dummy".getBytes());
        StatementPreviewResponse preview = statementService.previewStatement(10, file, "Europe/Warsaw");

        // Timed operation uses statementTimezone (+03:00 MSK), date-only uses client Europe/Warsaw at 12:00
        assertEquals("+03:00", preview.operations().get(0).dateTime().getOffset().getId());
        assertTrue(preview.operations().get(0).hasTime());
        assertEquals(12, preview.operations().get(1).dateTime().getHour());
        assertFalse(preview.operations().get(1).hasTime());

        // Polish diacritics Żabka matched user history "Zabka" -> category 12
        assertEquals(12, preview.operations().get(0).suggestedCategoryId());

        // FX Exchange to PLN auto-suggested Revolut PLN counterparty account
        assertEquals(11, preview.operations().get(1).suggestedRelatedAccountId());
        assertEquals("Revolut PLN", preview.operations().get(1).suggestedRelatedAccountName());

        // Raw 503/chunk warnings never leak into client preview.warnings
        assertEquals(List.of("Проверьте список операций перед импортом"), preview.warnings());
    }

    @Test
    @DisplayName("Option A: неподвязанный перевод с categoryId=null импортируется без блокировки как одиночная операция")
    void confirmImport_unlinkedTransferWithNullCategoryImportsCleanly() {
        Account eurAcc = account(10, "Revolut EUR", "EUR", AccountType.CARD, "515.00");
        when(accountRepository.findById(10)).thenReturn(Optional.of(eurAcc));
        when(accountRepository.findByUserId(DEFAULT_USER_ID)).thenReturn(List.of(eurAcc));

        OperationResponse savedOp = new OperationResponse(
                301, "INCOME", new BigDecimal("15.00"), "EUR", "Без категории",
                null, null, null, "Revolut EUR", 10, null, null, null, null,
                "MATVEY PAPUNIDI", null, null, List.of(), null, null, false, utcDateTime(2026, 7, 15, 12, 0)
        );
        when(operationService.createOperationsBatch(any())).thenReturn(List.of(savedOp));

        StatementConfirmRequest req = new StatementConfirmRequest(
                10,
                List.of(
                        new StatementConfirmItemRequest(
                                OperationType.TRANSFER,
                                TransferDirection.INCOMING,
                                new BigDecimal("15.00"),
                                "EUR",
                                null,
                                null,
                                null,
                                utcDateTime(2026, 7, 15, 12, 0),
                                "MATVEY PAPUNIDI",
                                null,
                                null,
                                null,
                                null
                        )
                )
        );

        StatementConfirmResponse resp = statementService.confirmImport(req);
        assertEquals(1, resp.importedCount());
        assertEquals(0, resp.transfersCreatedCount());
        assertEquals(1, resp.singleOperationsCreatedCount());

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<OperationCreateRequest>> captor = ArgumentCaptor.forClass(List.class);
        verify(operationService).createOperationsBatch(captor.capture());
        assertEquals(OperationType.INCOME, captor.getValue().getFirst().type());
        assertNull(captor.getValue().getFirst().categoryId());
    }

    @Test
    @DisplayName("confirmImport безопасно обрезает merchant, place, recipient и note до 255 символов для VARCHAR(255)")
    void confirmImport_truncatesLongTextFieldsTo255Chars() {
        Account rubAcc = account(7, "Сбербанк", "RUB", AccountType.CARD, "1000.00");
        when(accountRepository.findById(7)).thenReturn(Optional.of(rubAcc));
        when(accountRepository.findByUserId(DEFAULT_USER_ID)).thenReturn(List.of(rubAcc));
        when(operationService.createOperationsBatch(any())).thenReturn(List.of());

        String long300 = "A".repeat(300);
        StatementConfirmRequest req = new StatementConfirmRequest(
                7,
                List.of(
                        new StatementConfirmItemRequest(
                                OperationType.EXPENSE,
                                null,
                                new BigDecimal("500.00"),
                                "RUB",
                                null,
                                null,
                                null,
                                utcDateTime(2026, 12, 20, 12, 0),
                                long300,
                                long300,
                                long300,
                                long300,
                                null
                        )
                )
        );

        statementService.confirmImport(req);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<OperationCreateRequest>> captor = ArgumentCaptor.forClass(List.class);
        verify(operationService).createOperationsBatch(captor.capture());
        OperationCreateRequest created = captor.getValue().getFirst();
        assertEquals(255, created.merchant().length());
        assertEquals(255, created.place().length());
        assertEquals(255, created.recipient().length());
        assertEquals(255, created.note().length());
    }
}
