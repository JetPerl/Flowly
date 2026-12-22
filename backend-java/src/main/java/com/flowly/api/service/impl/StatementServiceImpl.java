package com.flowly.api.service.impl;

import com.flowly.api.client.StatementParserClient;
import com.flowly.api.exception.ForbiddenAccessException;
import com.flowly.api.exception.ResourceNotFoundException;
import com.flowly.api.mapper.StatementMapper;
import com.flowly.api.model.dto.CategoryDto;
import com.flowly.api.model.dto.ParserCategoryInput;
import com.flowly.api.model.dto.ParserDiagnostics;
import com.flowly.api.model.dto.ParserNotice;
import com.flowly.api.model.dto.ParserParsedOperation;
import com.flowly.api.model.dto.ParserStatementSummary;
import com.flowly.api.model.dto.PreviewItemContext;
import com.flowly.api.model.entity.Account;
import com.flowly.api.model.entity.Operation;
import com.flowly.api.model.enums.DuplicateStatus;
import com.flowly.api.model.enums.OperationType;
import com.flowly.api.model.enums.TransferDirection;
import com.flowly.api.model.request.operation.OperationCreateRequest;
import com.flowly.api.model.request.statement.StatementConfirmItemRequest;
import com.flowly.api.model.request.statement.StatementConfirmRequest;
import com.flowly.api.model.response.operation.OperationResponse;
import com.flowly.api.model.response.parser.ParserStatementResponse;
import com.flowly.api.model.response.parser.statement.StatementConfirmResponse;
import com.flowly.api.model.response.parser.statement.StatementPreviewItemResponse;
import com.flowly.api.model.response.parser.statement.StatementPreviewResponse;
import com.flowly.api.repository.AccountRepository;
import com.flowly.api.security.CurrentUserResolver;
import com.flowly.api.service.CategoryService;
import com.flowly.api.service.OperationService;
import com.flowly.api.service.RateService;
import com.flowly.api.service.StatementService;
import com.flowly.api.utils.CounterpartyAccountMatcher;
import com.flowly.api.utils.MerchantCategoryHistoryResolver;
import com.flowly.api.utils.StatementDuplicateDetector;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.time.DateTimeException;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@Slf4j
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class StatementServiceImpl implements StatementService {

    private static final ZoneId DEFAULT_STATEMENT_ZONE = ZoneId.of("Europe/Minsk");

    private static final List<String> FORBIDDEN_USER_WARNING_TOKENS = List.of(
            "чанk", "чанк", "vision-пакет", "internalservererror", "ratelimiterror",
            "permissiondeniederror", "validationerror", "error code:", "http 503", " 503",
            " 429", "llm ", "tesseract", "детерминированн", "fallback", "amount == 0",
            "regex_", "circuit_open"
    );

    AccountRepository accountRepository;
    CategoryService categoryService;
    OperationService operationService;
    StatementParserClient statementParserClient;
    RateService rateService;
    StatementMapper statementMapper;
    StatementDuplicateDetector duplicateDetector;
    CounterpartyAccountMatcher counterpartyAccountMatcher;
    MerchantCategoryHistoryResolver merchantCategoryHistoryResolver;
    CurrentUserResolver currentUserResolver;

    @Override
    public StatementPreviewResponse previewStatement(Integer accountId, MultipartFile file, String timeZone) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Файл выписки не передан или пуст");
        }

        Integer userId = currentUserResolver.getCurrentUserId();
        List<Account> userAccounts = accountRepository.findByUserId(userId);
        Account targetAccount = resolveOwnedAccount(accountId, userAccounts);

        CategoryContext categoryContext = buildCategoryContext();
        ParserStatementResponse parsed = statementParserClient.parseStatement(
                file,
                targetAccount.getCurrency(),
                categoryContext.parserInputs()
        );

        logParserDiagnostics(accountId, file.getOriginalFilename(), parsed);

        ZoneId clientZoneId = resolveZoneId(timeZone);
        ZoneId statementZoneId = resolveOptionalZoneId(parsed.statementTimezone());
        ZoneId effectiveWindowZone = statementZoneId != null ? statementZoneId : clientZoneId;

        List<ParserParsedOperation> rawOps = parsed.operations() != null ? parsed.operations() : List.of();
        PreviewProcessingContext processingContext = new PreviewProcessingContext(
                targetAccount.getCurrency(),
                clientZoneId,
                statementZoneId,
                categoryContext.nameById(),
                merchantCategoryHistoryResolver.buildUserHistoryMap(userAccounts, categoryContext.nameById()),
                userAccounts.stream()
                        .filter(acc -> !acc.getId().equals(targetAccount.getId()))
                        .toList(),
                duplicateDetector.loadExistingWindow(targetAccount.getId(), rawOps, effectiveWindowZone),
                new HashSet<>()
        );

        List<StatementPreviewItemResponse> previewItems = new ArrayList<>(rawOps.size());
        int duplicateCount = 0;
        int transferCount = 0;

        for (int i = 0; i < rawOps.size(); i++) {
            PreviewItemResult result = buildPreviewItem(i + 1, rawOps.get(i), processingContext);
            previewItems.add(result.item());
            if (result.duplicate()) {
                duplicateCount++;
            }
            if (result.transfer()) {
                transferCount++;
            }
        }

        ParserStatementSummary summary = parsed.summary() != null
                ? parsed.summary()
                : new ParserStatementSummary(null, null, BigDecimal.ZERO, BigDecimal.ZERO, false, null);
        List<String> warnings = collectSanitizedUserWarnings(parsed);
        addCurrencyMismatchWarningIfNeeded(warnings, parsed.currency(), targetAccount.getCurrency());

        return statementMapper.toPreviewResponse(
                targetAccount,
                parsed,
                summary,
                warnings,
                duplicateCount,
                transferCount,
                previewItems
        );
    }

    @Override
    @Transactional
    public StatementConfirmResponse confirmImport(StatementConfirmRequest request) {
        Integer userId = currentUserResolver.getCurrentUserId();
        List<Account> userAccounts = accountRepository.findByUserId(userId);
        Account importedAccount = resolveOwnedAccount(request.accountId(), userAccounts);

        Map<Integer, Account> accountsById = userAccounts.stream()
                .collect(Collectors.toMap(Account::getId, Function.identity()));

        List<OperationCreateRequest> createRequests = new ArrayList<>(request.operations().size());
        int transfersCreated = 0;
        int singleCreated = 0;

        for (StatementConfirmItemRequest item : request.operations()) {
            OperationCreateRequest createRequest = mapToCreateRequest(item, importedAccount, accountsById);
            createRequests.add(createRequest);

            if (createRequest.type() == OperationType.TRANSFER) {
                transfersCreated++;
            } else {
                singleCreated++;
            }
        }

        List<OperationResponse> createdOperations = operationService.createOperationsBatch(createRequests);

        Account refreshedAccount = accountRepository.findById(importedAccount.getId()).orElse(importedAccount);
        return new StatementConfirmResponse(
                refreshedAccount.getId(),
                createdOperations.size(),
                transfersCreated,
                singleCreated,
                refreshedAccount.getBalance(),
                createdOperations
        );
    }

    private void logParserDiagnostics(Integer accountId, String filename, ParserStatementResponse parsed) {
        ParserDiagnostics diag = parsed.diagnostics();
        if (diag == null) {
            log.info(
                    "Statement parsed: accountId={}, file={}, bank={}, route={}, quality={}, ops={}",
                    accountId,
                    filename,
                    parsed.bankName(),
                    parsed.parseRoute(),
                    parsed.qualityScore(),
                    parsed.operations() != null ? parsed.operations().size() : 0
            );
            return;
        }
        if (Boolean.TRUE.equals(diag.degraded())) {
            log.warn(
                    "Statement parsed (degraded): accountId={}, file={}, bank={}, tier={}, route={}, quality={}, chunks={}/{}, reason={}, errors={}",
                    accountId,
                    filename,
                    parsed.bankName(),
                    diag.tier(),
                    diag.route(),
                    diag.qualityScore(),
                    diag.chunksOk(),
                    diag.chunksTotal(),
                    diag.fallbackReason(),
                    diag.internalErrors()
            );
        } else {
            log.info(
                    "Statement parsed: accountId={}, file={}, bank={}, tier={}, route={}, quality={}, llmCalls={}, ops={}",
                    accountId,
                    filename,
                    parsed.bankName(),
                    diag.tier(),
                    diag.route(),
                    diag.qualityScore(),
                    diag.llmCalls(),
                    parsed.operations() != null ? parsed.operations().size() : 0
            );
        }
    }

    private List<String> collectSanitizedUserWarnings(ParserStatementResponse parsed) {
        Set<String> clean = new LinkedHashSet<>();
        if (parsed.notices() != null && !parsed.notices().isEmpty()) {
            for (ParserNotice notice : parsed.notices()) {
                if (notice != null && isSafeUserMessage(notice.message())) {
                    clean.add(notice.message().trim());
                }
            }
        } else if (parsed.warnings() != null) {
            for (String warning : parsed.warnings()) {
                if (isSafeUserMessage(warning)) {
                    clean.add(warning.trim());
                }
            }
        }
        return new ArrayList<>(clean);
    }

    private boolean isSafeUserMessage(String message) {
        if (message == null || message.isBlank()) {
            return false;
        }
        String low = message.toLowerCase(Locale.ROOT);
        for (String forbidden : FORBIDDEN_USER_WARNING_TOKENS) {
            if (low.contains(forbidden)) {
                return false;
            }
        }
        return true;
    }

    private CategoryContext buildCategoryContext() {
        List<CategoryDto> categories = categoryService.getCategories(null, false, false);
        Map<Integer, String> nameById = new HashMap<>(categories.size());
        for (CategoryDto cat : categories) {
            if (cat.id() != null) {
                nameById.put(cat.id().intValue(), cat.name());
            }
        }

        List<ParserCategoryInput> parserInputs = new ArrayList<>(categories.size());
        for (CategoryDto cat : categories) {
            if (cat.id() != null) {
                String parentName = cat.parentId() != null ? nameById.get(cat.parentId().intValue()) : null;
                parserInputs.add(statementMapper.toParserCategoryInput(cat, parentName));
            }
        }
        return new CategoryContext(nameById, parserInputs);
    }

    private PreviewItemResult buildPreviewItem(
            int rowIndex,
            ParserParsedOperation op,
            PreviewProcessingContext context
    ) {
        boolean hasTime = !Boolean.FALSE.equals(op.hasTime());
        OffsetDateTime opDateTime = resolveOperationDateTime(op, context.clientZoneId(), context.statementZoneId(), hasTime);
        ZoneId dupZone = (hasTime && context.statementZoneId() != null) ? context.statementZoneId() : context.clientZoneId();

        OperationType opType = op.type() != null ? op.type() : OperationType.EXPENSE;
        TransferDirection transferDirection = resolveTransferDirection(opType, op.transferDirection());

        String opCurrency = normalizeCurrency(op.currency(), context.targetCurrency());

        Operation duplicateMatch = duplicateDetector
                .findDuplicate(
                        opDateTime,
                        op.amount(),
                        opCurrency,
                        op.merchant(),
                        op.note(),
                        opType,
                        transferDirection,
                        context.existingOps(),
                        context.matchedExistingIds(),
                        dupZone
                )
                .orElse(null);

        if (duplicateMatch == null && op.originalAmount() != null
                && op.originalCurrency() != null && !op.originalCurrency().isBlank()) {
            String originalCurrency = normalizeCurrency(op.originalCurrency(), opCurrency);
            duplicateMatch = duplicateDetector
                    .findDuplicate(
                            opDateTime,
                            op.originalAmount(),
                            originalCurrency,
                            op.merchant(),
                            op.note(),
                            opType,
                            transferDirection,
                            context.existingOps(),
                            context.matchedExistingIds(),
                            dupZone
                    )
                    .orElse(null);
        }

        DuplicateStatus duplicateStatus = DuplicateStatus.NONE;
        Integer existingOperationId = null;
        boolean isDuplicate = duplicateMatch != null;
        if (isDuplicate) {
            duplicateStatus = DuplicateStatus.POSSIBLE_DUPLICATE;
            existingOperationId = duplicateMatch.getId();
            context.matchedExistingIds().add(existingOperationId);
        }

        Account suggestedCounterparty = opType == OperationType.TRANSFER
                ? counterpartyAccountMatcher
                .suggestCounterpartyAccount(
                        op.merchant(),
                        op.note(),
                        op.mcc(),
                        opCurrency,
                        op.originalCurrency(),
                        context.otherAccounts()
                )
                .orElse(null)
                : null;

        Integer categoryId = resolveCategoryId(op, opType, context.merchantHistory());
        String categoryName = categoryId != null ? context.categoryNameById().get(categoryId) : null;

        StatementPreviewItemResponse item = statementMapper.toPreviewItemResponse(
                op,
                new PreviewItemContext(
                        rowIndex,
                        opDateTime,
                        hasTime,
                        context.targetCurrency(),
                        opType,
                        transferDirection,
                        categoryId,
                        categoryName,
                        suggestedCounterparty,
                        duplicateStatus,
                        existingOperationId
                )
        );
        return new PreviewItemResult(item, isDuplicate, opType == OperationType.TRANSFER);
    }

    private Integer resolveCategoryId(
            ParserParsedOperation op,
            OperationType opType,
            Map<MerchantCategoryHistoryResolver.MerchantTypeKey, Integer> merchantHistory
    ) {
        if (opType == OperationType.TRANSFER) {
            return null;
        }
        return merchantCategoryHistoryResolver
                .resolveCategoryId(op.merchant(), opType, merchantHistory)
                .orElse(op.suggestedCategoryId());
    }

    private OperationCreateRequest mapToCreateRequest(
            StatementConfirmItemRequest item,
            Account importedAccount,
            Map<Integer, Account> userAccountsById
    ) {
        if (item.type() != OperationType.TRANSFER) {
            return statementMapper.toSingleOperationRequest(item, item.type(), importedAccount);
        }

        TransferDirection direction = item.transferDirection() != null
                ? item.transferDirection()
                : TransferDirection.OUTGOING;

        // Option A: unlinked transfers cleanly import as single INCOME/EXPENSE (with user's chosen category or null/"Без категории")
        if (item.relatedAccountId() == null) {
            OperationType fallbackType = direction == TransferDirection.INCOMING
                    ? OperationType.INCOME
                    : OperationType.EXPENSE;
            return statementMapper.toSingleOperationRequest(item, fallbackType, importedAccount);
        }

        if (item.relatedAccountId().equals(importedAccount.getId())) {
            throw new IllegalArgumentException("Счет отправителя и счет получателя при переводе должны различаться");
        }

        Account counterparty = userAccountsById.get(item.relatedAccountId());
        if (counterparty == null) {
            throw new ForbiddenAccessException(
                    "Целевой счет с ID " + item.relatedAccountId() + " не найден или не принадлежит пользователю"
            );
        }

        String itemCurrency = normalizeCurrency(item.currency(), importedAccount.getCurrency());
        if (direction == TransferDirection.OUTGOING) {
            BigDecimal counterpartyAmount = resolveCounterpartyAmount(item.amount(), itemCurrency, item.targetAmount(), counterparty);
            return statementMapper.toOutgoingTransferRequest(item, importedAccount, counterparty, counterpartyAmount);
        }

        BigDecimal debitAmount = resolveCounterpartyAmount(item.amount(), itemCurrency, item.targetAmount(), counterparty);
        BigDecimal creditAmount = resolveImportedAccountAmount(item.amount(), itemCurrency, importedAccount);
        StatementConfirmItemRequest creditItem = withAmountAndCurrency(item, creditAmount, importedAccount.getCurrency());
        return statementMapper.toIncomingTransferRequest(creditItem, counterparty, importedAccount, debitAmount);
    }

    private OffsetDateTime resolveOperationDateTime(
            ParserParsedOperation op,
            ZoneId clientZoneId,
            ZoneId statementZoneId,
            boolean hasTime
    ) {
        if (op.dateTime() == null) {
            return OffsetDateTime.now(clientZoneId);
        }
        // Date-only transactions are anchored to 12:00 in the client's timezone so UTC shifts never change the day
        if (!hasTime) {
            return op.dateTime().toLocalDate().atTime(12, 0).atZone(clientZoneId).toOffsetDateTime();
        }
        // When a bank explicitly specifies its statement timezone (e.g., Sberbank MSK), honor it over client travel timezone
        ZoneId effectiveZone = statementZoneId != null ? statementZoneId : clientZoneId;
        return op.dateTime().atZone(effectiveZone).toOffsetDateTime();
    }

    private void addCurrencyMismatchWarningIfNeeded(
            List<String> warnings,
            String statementCurrency,
            String accountCurrency
    ) {
        if (statementCurrency == null || statementCurrency.isBlank()
                || accountCurrency == null || accountCurrency.isBlank()) {
            return;
        }
        String normStmt = statementCurrency.trim().toUpperCase(Locale.ROOT);
        String normAcc = accountCurrency.trim().toUpperCase(Locale.ROOT);
        if (!normStmt.equals(normAcc)) {
            warnings.add(
                    "Валюта выписки (" + normStmt + ") отличается от валюты выбранного счёта (" + normAcc
                            + "). Проверьте выбранный счёт перед импортом."
            );
        }
    }

    private BigDecimal resolveImportedAccountAmount(BigDecimal amount, String sourceCurrency, Account importedAccount) {
        String targetCurrency = importedAccount.getCurrency();
        if (sourceCurrency != null && targetCurrency != null && !sourceCurrency.equalsIgnoreCase(targetCurrency)) {
            return rateService.convert(amount, sourceCurrency, targetCurrency.trim().toUpperCase(Locale.ROOT));
        }
        return amount;
    }

    private StatementConfirmItemRequest withAmountAndCurrency(
            StatementConfirmItemRequest item,
            BigDecimal amount,
            String currency
    ) {
        String normalizedCurrency = normalizeCurrency(currency, item.currency());
        return new StatementConfirmItemRequest(
                item.type(),
                item.transferDirection(),
                amount,
                normalizedCurrency,
                item.categoryId(),
                item.relatedAccountId(),
                item.targetAmount(),
                item.dateTime(),
                item.merchant(),
                item.place(),
                item.recipient(),
                item.note(),
                item.tagIds()
        );
    }

    private BigDecimal resolveCounterpartyAmount(
            BigDecimal sourceAmount,
            String sourceCurrency,
            BigDecimal explicitTargetAmount,
            Account counterparty
    ) {
        if (explicitTargetAmount != null) {
            return explicitTargetAmount;
        }
        String counterpartyCurrency = counterparty.getCurrency();
        if (sourceCurrency != null && counterpartyCurrency != null
                && !sourceCurrency.equalsIgnoreCase(counterpartyCurrency)) {
            return rateService.convert(sourceAmount, sourceCurrency, counterpartyCurrency.trim().toUpperCase(Locale.ROOT));
        }
        return sourceAmount;
    }

    private String normalizeCurrency(String rawCurrency, String fallbackCurrency) {
        if (rawCurrency != null && !rawCurrency.isBlank()) {
            return rawCurrency.trim().toUpperCase(Locale.ROOT);
        }
        return fallbackCurrency != null ? fallbackCurrency.trim().toUpperCase(Locale.ROOT) : null;
    }

    private TransferDirection resolveTransferDirection(OperationType opType, TransferDirection rawDirection) {
        if (opType != OperationType.TRANSFER) {
            return null;
        }
        return rawDirection != null ? rawDirection : TransferDirection.OUTGOING;
    }

    private ZoneId resolveZoneId(String rawTimeZone) {
        ZoneId parsed = resolveOptionalZoneId(rawTimeZone);
        return parsed != null ? parsed : DEFAULT_STATEMENT_ZONE;
    }

    private ZoneId resolveOptionalZoneId(String rawTimeZone) {
        if (rawTimeZone == null || rawTimeZone.isBlank()) {
            return null;
        }
        try {
            return ZoneId.of(rawTimeZone.trim());
        } catch (DateTimeException ex) {
            return null;
        }
    }

    private Account resolveOwnedAccount(Integer accountId, List<Account> userAccounts) {
        return userAccounts.stream()
                .filter(acc -> acc.getId().equals(accountId))
                .findFirst()
                .orElseThrow(() -> accountRepository.existsById(accountId)
                        ? new ForbiddenAccessException("У вас нет прав для доступа к этому счету")
                        : new ResourceNotFoundException("Счет с ID " + accountId + " не найден"));
    }

    private record CategoryContext(
            Map<Integer, String> nameById,
            List<ParserCategoryInput> parserInputs
    ) {
    }

    private record PreviewProcessingContext(
            String targetCurrency,
            ZoneId clientZoneId,
            ZoneId statementZoneId,
            Map<Integer, String> categoryNameById,
            Map<MerchantCategoryHistoryResolver.MerchantTypeKey, Integer> merchantHistory,
            List<Account> otherAccounts,
            List<Operation> existingOps,
            Set<Integer> matchedExistingIds
    ) {
    }

    private record PreviewItemResult(
            StatementPreviewItemResponse item,
            boolean duplicate,
            boolean transfer
    ) {
    }
}
