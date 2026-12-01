package com.flowly.api.service.impl;

import com.flowly.api.client.StatementParserClient;
import com.flowly.api.exception.ForbiddenAccessException;
import com.flowly.api.exception.ResourceNotFoundException;
import com.flowly.api.mapper.StatementMapper;
import com.flowly.api.model.dto.CategoryDto;
import com.flowly.api.model.dto.ParserCategoryInput;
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
import com.flowly.api.service.CategoryService;
import com.flowly.api.service.OperationService;
import com.flowly.api.service.RateService;
import com.flowly.api.service.StatementService;
import com.flowly.api.utils.CounterpartyAccountMatcher;
import com.flowly.api.utils.SecurityUtils;
import com.flowly.api.utils.StatementDuplicateDetector;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.time.DateTimeException;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class StatementServiceImpl implements StatementService {

    AccountRepository accountRepository;
    CategoryService categoryService;
    OperationService operationService;
    StatementParserClient statementParserClient;
    RateService rateService;
    StatementMapper statementMapper;
    StatementDuplicateDetector duplicateDetector;
    CounterpartyAccountMatcher counterpartyAccountMatcher;

    @Override
    @Transactional(readOnly = true)
    public StatementPreviewResponse previewStatement(Integer accountId, MultipartFile file, String timeZone) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Файл выписки не передан или пуст");
        }

        Integer userId = SecurityUtils.getCurrentUserId();
        List<Account> userAccounts = accountRepository.findByUserId(userId);
        Account targetAccount = resolveOwnedAccount(accountId, userAccounts);

        Map<Integer, String> categoryNameById = new HashMap<>();
        List<ParserCategoryInput> parserCategories = buildParserCategories(categoryNameById);

        ParserStatementResponse parsed = statementParserClient.parseStatement(
                file,
                targetAccount.getCurrency(),
                parserCategories
        );

        List<ParserParsedOperation> rawOps = parsed.operations() != null ? parsed.operations() : List.of();
        List<Operation> existingOps = duplicateDetector.loadExistingWindow(targetAccount.getId(), rawOps);
        Set<Integer> matchedExistingIds = new HashSet<>();

        List<Account> otherAccounts = userAccounts.stream()
                .filter(acc -> !acc.getId().equals(targetAccount.getId()))
                .toList();

        ZoneId zoneId = resolveZoneId(timeZone);
        List<StatementPreviewItemResponse> previewItems = new ArrayList<>(rawOps.size());
        int duplicateCount = 0;
        int transferCount = 0;

        for (int i = 0; i < rawOps.size(); i++) {
            ParserParsedOperation op = rawOps.get(i);
            OffsetDateTime opDateTime = op.dateTime() != null
                    ? op.dateTime().atZone(zoneId).toOffsetDateTime()
                    : OffsetDateTime.now(zoneId);

            OperationType opType = op.type() != null ? op.type() : OperationType.EXPENSE;
            TransferDirection transferDirection = resolveTransferDirection(opType, op.transferDirection());
            if (opType == OperationType.TRANSFER) {
                transferCount++;
            }

            Operation duplicateMatch = duplicateDetector
                    .findDuplicate(opDateTime, op.amount(), opType, transferDirection, existingOps, matchedExistingIds)
                    .orElse(null);

            DuplicateStatus duplicateStatus = DuplicateStatus.NONE;
            Integer existingOperationId = null;
            if (duplicateMatch != null) {
                duplicateStatus = DuplicateStatus.POSSIBLE_DUPLICATE;
                existingOperationId = duplicateMatch.getId();
                matchedExistingIds.add(existingOperationId);
                duplicateCount++;
            }

            Account suggestedCounterparty = opType == OperationType.TRANSFER
                    ? counterpartyAccountMatcher.suggestCounterpartyAccount(op.merchant(), op.note(), otherAccounts).orElse(null)
                    : null;

            Integer categoryId = opType == OperationType.TRANSFER ? null : op.suggestedCategoryId();
            String categoryName = categoryId != null ? categoryNameById.get(categoryId) : null;

            previewItems.add(statementMapper.toPreviewItemResponse(
                    op,
                    new PreviewItemContext(
                            i + 1,
                            opDateTime,
                            targetAccount.getCurrency(),
                            opType,
                            transferDirection,
                            categoryId,
                            categoryName,
                            suggestedCounterparty,
                            duplicateStatus,
                            existingOperationId
                    )
            ));
        }

        ParserStatementSummary summary = parsed.summary() != null
                ? parsed.summary()
                : new ParserStatementSummary(null, null, BigDecimal.ZERO, BigDecimal.ZERO, false, null);
        List<String> warnings = parsed.warnings() != null ? parsed.warnings() : List.of();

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
        Integer userId = SecurityUtils.getCurrentUserId();
        List<Account> userAccounts = accountRepository.findByUserId(userId);
        Account importedAccount = resolveOwnedAccount(request.accountId(), userAccounts);

        Map<Integer, Account> accountsById = userAccounts.stream()
                .collect(Collectors.toMap(Account::getId, Function.identity()));

        List<OperationResponse> createdOperations = new ArrayList<>(request.operations().size());
        int transfersCreated = 0;
        int singleCreated = 0;

        for (StatementConfirmItemRequest item : request.operations()) {
            OperationCreateRequest createRequest = mapToCreateRequest(item, importedAccount, accountsById);
            createdOperations.add(operationService.createOperation(createRequest));

            if (createRequest.type() == OperationType.TRANSFER) {
                transfersCreated++;
            } else {
                singleCreated++;
            }
        }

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

    private List<ParserCategoryInput> buildParserCategories(Map<Integer, String> categoryNameById) {
        List<CategoryDto> categories = categoryService.getCategories(null, false, false);
        for (CategoryDto cat : categories) {
            if (cat.id() != null) {
                categoryNameById.put(cat.id().intValue(), cat.name());
            }
        }

        List<ParserCategoryInput> result = new ArrayList<>(categories.size());
        for (CategoryDto cat : categories) {
            if (cat.id() != null) {
                String parentName = cat.parentId() != null ? categoryNameById.get(cat.parentId().intValue()) : null;
                result.add(statementMapper.toParserCategoryInput(cat, parentName));
            }
        }
        return result;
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

        BigDecimal counterpartyAmount = resolveCounterpartyAmount(item, importedAccount, counterparty);

        return direction == TransferDirection.INCOMING
                ? statementMapper.toIncomingTransferRequest(item, counterparty, importedAccount, counterpartyAmount)
                : statementMapper.toOutgoingTransferRequest(item, importedAccount, counterparty, counterpartyAmount);
    }

    private BigDecimal resolveCounterpartyAmount(
            StatementConfirmItemRequest item,
            Account importedAccount,
            Account counterparty
    ) {
        if (item.targetAmount() != null) {
            return item.targetAmount();
        }
        String importedCurrency = importedAccount.getCurrency();
        String counterpartyCurrency = counterparty.getCurrency();
        if (importedCurrency != null && counterpartyCurrency != null
                && !importedCurrency.equalsIgnoreCase(counterpartyCurrency)) {
            return rateService.convert(item.amount(), importedCurrency, counterpartyCurrency);
        }
        return item.amount();
    }

    private TransferDirection resolveTransferDirection(OperationType opType, TransferDirection rawDirection) {
        if (opType != OperationType.TRANSFER) {
            return null;
        }
        return rawDirection != null ? rawDirection : TransferDirection.OUTGOING;
    }

    private ZoneId resolveZoneId(String rawTimeZone) {
        if (rawTimeZone == null || rawTimeZone.isBlank()) {
            return ZoneOffset.UTC;
        }
        try {
            return ZoneId.of(rawTimeZone.trim());
        } catch (DateTimeException ex) {
            return ZoneOffset.UTC;
        }
    }

    private Account resolveOwnedAccount(Integer accountId, List<Account> userAccounts) {
        accountRepository.findById(accountId)
                .orElseThrow(() -> new ResourceNotFoundException("Счет с ID " + accountId + " не найден"));

        return userAccounts.stream()
                .filter(acc -> acc.getId().equals(accountId))
                .findFirst()
                .orElseThrow(() -> new ForbiddenAccessException("У вас нет прав для доступа к этому счету"));
    }
}
