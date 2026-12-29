package com.flowly.api.mapper;

import com.flowly.api.model.dto.CategoryDto;
import com.flowly.api.model.dto.ParserCategoryInput;
import com.flowly.api.model.dto.ParserParsedOperation;
import com.flowly.api.model.dto.ParserStatementSummary;
import com.flowly.api.model.dto.PreviewItemContext;
import com.flowly.api.model.entity.Account;
import com.flowly.api.model.enums.DuplicateStatus;
import com.flowly.api.model.enums.OperationType;
import com.flowly.api.model.request.operation.OperationCreateRequest;
import com.flowly.api.model.request.statement.StatementConfirmItemRequest;
import com.flowly.api.model.response.parser.ParserStatementResponse;
import com.flowly.api.model.response.parser.statement.StatementPreviewItemResponse;
import com.flowly.api.model.response.parser.statement.StatementPreviewResponse;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;
import org.mapstruct.Named;

import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;

@Mapper(componentModel = "spring")
public interface StatementMapper {

    int MAX_TEXT_LENGTH = 255;

    @Mapping(target = "id", source = "category.id")
    @Mapping(target = "name", source = "category.name")
    @Mapping(target = "type", expression = "java(category.type().name())")
    @Mapping(target = "parentName", source = "parentName")
    ParserCategoryInput toParserCategoryInput(CategoryDto category, String parentName);

    @Mapping(target = "accountId", source = "account.id")
    @Mapping(target = "accountName", source = "account.name")
    @Mapping(target = "accountCurrency", source = "account.currency")
    @Mapping(target = "bankName", source = "parsed.bankName")
    @Mapping(target = "statementCurrency", expression = "java(parsed.currency() != null ? parsed.currency() : account.getCurrency())")
    @Mapping(target = "periodFrom", source = "parsed.periodFrom")
    @Mapping(target = "periodTo", source = "parsed.periodTo")
    @Mapping(target = "summary", source = "summary")
    @Mapping(target = "warnings", source = "warnings")
    @Mapping(target = "totalOperations", expression = "java(operations.size())")
    @Mapping(target = "duplicateCount", source = "duplicateCount")
    @Mapping(target = "transferCount", source = "transferCount")
    @Mapping(target = "operations", source = "operations")
    StatementPreviewResponse toPreviewResponse(
            Account account,
            ParserStatementResponse parsed,
            ParserStatementSummary summary,
            List<String> warnings,
            int duplicateCount,
            int transferCount,
            List<StatementPreviewItemResponse> operations
    );

    @Mapping(target = "index", source = "ctx.index")
    @Mapping(target = "dateTime", source = "ctx.dateTime")
    @Mapping(target = "hasTime", source = "ctx.hasTime")
    @Mapping(target = "amount", source = "op.amount")
    @Mapping(target = "currency", expression = "java(op.currency() != null ? op.currency() : ctx.fallbackCurrency())")
    @Mapping(target = "originalAmount", source = "op.originalAmount")
    @Mapping(target = "originalCurrency", source = "op.originalCurrency")
    @Mapping(target = "type", source = "ctx.opType")
    @Mapping(target = "transferDirection", source = "ctx.transferDirection")
    @Mapping(target = "merchant", source = "op.merchant", qualifiedByName = "truncateText")
    @Mapping(target = "city", source = "op.city", qualifiedByName = "truncateText")
    @Mapping(target = "mcc", source = "op.mcc")
    @Mapping(target = "suggestedCategoryId", source = "ctx.categoryId")
    @Mapping(target = "suggestedCategoryName", source = "ctx.categoryName")
    @Mapping(target = "suggestedRelatedAccountId", source = "ctx.suggestedRelatedAccount.id")
    @Mapping(target = "suggestedRelatedAccountName", source = "ctx.suggestedRelatedAccount.name")
    @Mapping(target = "note", source = "op.note", qualifiedByName = "truncateText")
    @Mapping(target = "isPending", expression = "java(Boolean.TRUE.equals(op.isPending()))")
    @Mapping(target = "confidence", expression = "java(op.confidence() != null ? op.confidence() : 1.0)")
    @Mapping(target = "duplicateStatus", source = "ctx.duplicateStatus")
    @Mapping(target = "existingOperationId", source = "ctx.existingOperationId")
    @Mapping(target = "selectedByDefault", expression = "java(ctx.duplicateStatus() == DuplicateStatus.NONE && !Boolean.TRUE.equals(op.isPending()))")
    StatementPreviewItemResponse toPreviewItemResponse(ParserParsedOperation op, PreviewItemContext ctx);

    @Mapping(target = "type", constant = "TRANSFER")
    @Mapping(target = "amount", source = "item.amount")
    @Mapping(target = "currency", expression = "java(normalizeCurrency(item.currency(), sourceAccount.getCurrency()))")
    @Mapping(target = "accountId", source = "sourceAccount.id")
    @Mapping(target = "categoryId", ignore = true)
    @Mapping(target = "relatedAccountId", source = "targetAccount.id")
    @Mapping(target = "targetAmount", source = "targetAmount")
    @Mapping(target = "dateTime", source = "item.dateTime")
    @Mapping(target = "merchant", source = "item.merchant", qualifiedByName = "truncateText")
    @Mapping(target = "place", source = "item.place", qualifiedByName = "truncateText")
    @Mapping(target = "recipient", source = "item.recipient", qualifiedByName = "truncateText")
    @Mapping(target = "note", source = "item.note", qualifiedByName = "truncateText")
    @Mapping(target = "photoUrl", ignore = true)
    @Mapping(target = "isPinned", constant = "false")
    @Mapping(target = "tagIds", source = "item.tagIds")
    OperationCreateRequest toOutgoingTransferRequest(
            StatementConfirmItemRequest item,
            Account sourceAccount,
            Account targetAccount,
            BigDecimal targetAmount
    );

    @Mapping(target = "type", constant = "TRANSFER")
    @Mapping(target = "amount", source = "debitAmount")
    @Mapping(target = "currency", source = "sourceAccount.currency")
    @Mapping(target = "accountId", source = "sourceAccount.id")
    @Mapping(target = "categoryId", ignore = true)
    @Mapping(target = "relatedAccountId", source = "targetAccount.id")
    @Mapping(target = "targetAmount", source = "item.amount")
    @Mapping(target = "dateTime", source = "item.dateTime")
    @Mapping(target = "merchant", source = "item.merchant", qualifiedByName = "truncateText")
    @Mapping(target = "place", source = "item.place", qualifiedByName = "truncateText")
    @Mapping(target = "recipient", source = "item.recipient", qualifiedByName = "truncateText")
    @Mapping(target = "note", source = "item.note", qualifiedByName = "truncateText")
    @Mapping(target = "photoUrl", ignore = true)
    @Mapping(target = "isPinned", constant = "false")
    @Mapping(target = "tagIds", source = "item.tagIds")
    OperationCreateRequest toIncomingTransferRequest(
            StatementConfirmItemRequest item,
            Account sourceAccount,
            Account targetAccount,
            BigDecimal debitAmount
    );

    @Mapping(target = "type", source = "resolvedType")
    @Mapping(target = "amount", source = "item.amount")
    @Mapping(target = "currency", expression = "java(normalizeCurrency(item.currency(), account.getCurrency()))")
    @Mapping(target = "accountId", source = "account.id")
    @Mapping(target = "categoryId", source = "item.categoryId")
    @Mapping(target = "relatedAccountId", ignore = true)
    @Mapping(target = "targetAmount", ignore = true)
    @Mapping(target = "dateTime", source = "item.dateTime")
    @Mapping(target = "merchant", source = "item.merchant", qualifiedByName = "truncateText")
    @Mapping(target = "place", source = "item.place", qualifiedByName = "truncateText")
    @Mapping(target = "recipient", source = "item.recipient", qualifiedByName = "truncateText")
    @Mapping(target = "note", source = "item.note", qualifiedByName = "truncateText")
    @Mapping(target = "photoUrl", ignore = true)
    @Mapping(target = "isPinned", constant = "false")
    @Mapping(target = "tagIds", source = "item.tagIds")
    OperationCreateRequest toSingleOperationRequest(
            StatementConfirmItemRequest item,
            OperationType resolvedType,
            Account account
    );

    default String normalizeCurrency(String rawCurrency, String fallbackCurrency) {
        if (rawCurrency != null && !rawCurrency.isBlank()) {
            return rawCurrency.trim().toUpperCase(Locale.ROOT);
        }
        return fallbackCurrency;
    }

    @Named("truncateText")
    default String truncateText(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.length() > MAX_TEXT_LENGTH ? trimmed.substring(0, MAX_TEXT_LENGTH) : trimmed;
    }
}
