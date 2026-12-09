package com.flowly.api.utils;

import com.flowly.api.model.entity.Account;
import com.flowly.api.model.entity.Operation;
import com.flowly.api.model.enums.AccountType;
import com.flowly.api.model.enums.OperationType;
import com.flowly.api.repository.OperationRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@ExtendWith(MockitoExtension.class)
@DisplayName("Модульные тесты детектора дубликатов (StatementDuplicateDetector)")
class StatementDuplicateDetectorTest {

    @Mock
    OperationRepository operationRepository;

    @InjectMocks
    StatementDuplicateDetector duplicateDetector;

    @Test
    @DisplayName("Не помечает разные магазины на одинаковую сумму как дубликат")
    void findDuplicate_skipsWhenMerchantsClearlyDiffer() {
        Account acc = Account.builder().id(1).currency("BYN").type(AccountType.CARD).build();
        Operation existing = Operation.builder()
                .id(10)
                .account(acc)
                .type(OperationType.EXPENSE)
                .amount(new BigDecimal("5.00"))
                .currency("BYN")
                .merchant("SHOP SOSEDI")
                .date(OffsetDateTime.of(2026, 11, 20, 12, 0, 0, 0, ZoneOffset.ofHours(3)))
                .build();

        Optional<Operation> found = duplicateDetector.findDuplicate(
                OffsetDateTime.of(2026, 11, 20, 14, 0, 0, 0, ZoneOffset.ofHours(3)),
                new BigDecimal("5.00"),
                "BYN",
                "KOFEYNYA VARKA",
                null,
                OperationType.EXPENSE,
                null,
                List.of(existing),
                Set.of(),
                ZoneId.of("Europe/Minsk")
        );

        assertTrue(found.isEmpty());
    }

    @Test
    @DisplayName("Учитывает валюту и единый часовой пояс около полуночи")
    void findDuplicate_matchesSameMerchantInClientTimezoneAndRejectsDifferentCurrency() {
        Account acc = Account.builder().id(1).currency("BYN").type(AccountType.CARD).build();
        // 2026-11-22 01:30 +03:00 == 2026-11-21 22:30 UTC
        Operation existing = Operation.builder()
                .id(11)
                .account(acc)
                .type(OperationType.EXPENSE)
                .amount(new BigDecimal("12.50"))
                .currency("BYN")
                .merchant("GREEN")
                .date(OffsetDateTime.of(2026, 11, 21, 22, 30, 0, 0, ZoneOffset.UTC))
                .build();

        Optional<Operation> matched = duplicateDetector.findDuplicate(
                OffsetDateTime.of(2026, 11, 24, 1, 0, 0, 0, ZoneOffset.ofHours(3)),
                new BigDecimal("12.50"),
                "BYN",
                "SHOP GREEN 12",
                null,
                OperationType.EXPENSE,
                null,
                List.of(existing),
                Set.of(),
                ZoneId.of("Europe/Minsk")
        );
        assertTrue(matched.isPresent());
        assertEquals(11, matched.get().getId());

        Optional<Operation> diffCurrency = duplicateDetector.findDuplicate(
                OffsetDateTime.of(2026, 11, 22, 1, 30, 0, 0, ZoneOffset.ofHours(3)),
                new BigDecimal("12.50"),
                "EUR",
                "SHOP GREEN 12",
                null,
                OperationType.EXPENSE,
                null,
                List.of(existing),
                Set.of(),
                ZoneId.of("Europe/Minsk")
        );
        assertTrue(diffCurrency.isEmpty());
    }

    @Test
    @DisplayName("J-3: не путает похожие подстроки мерчантов (GREEN vs GREENFOOD) и пустой мерчант из regex-fallback")
    void findDuplicate_preventsSubstringAndBlindEmptyMerchantFalsePositives() {
        Account acc = Account.builder().id(1).currency("BYN").type(AccountType.CARD).build();
        Operation greenfood = Operation.builder()
                .id(20)
                .account(acc)
                .type(OperationType.EXPENSE)
                .amount(new BigDecimal("15.00"))
                .currency("BYN")
                .merchant("GREENFOOD")
                .date(OffsetDateTime.of(2026, 11, 20, 12, 0, 0, 0, ZoneOffset.ofHours(3)))
                .build();

        Optional<Operation> substringFalseMatch = duplicateDetector.findDuplicate(
                OffsetDateTime.of(2026, 11, 20, 14, 0, 0, 0, ZoneOffset.ofHours(3)),
                new BigDecimal("15.00"),
                "BYN",
                "GREEN",
                null,
                OperationType.EXPENSE,
                null,
                List.of(greenfood),
                Set.of(),
                ZoneId.of("Europe/Minsk")
        );
        assertTrue(substringFalseMatch.isEmpty());

        Optional<Operation> blindEmptyMerchant = duplicateDetector.findDuplicate(
                OffsetDateTime.of(2026, 11, 21, 14, 0, 0, 0, ZoneOffset.ofHours(3)),
                new BigDecimal("15.00"),
                "BYN",
                null,
                null,
                OperationType.EXPENSE,
                null,
                List.of(greenfood),
                Set.of(),
                ZoneId.of("Europe/Minsk")
        );
        assertTrue(blindEmptyMerchant.isEmpty());
    }
}

