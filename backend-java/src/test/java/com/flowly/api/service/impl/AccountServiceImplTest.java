package com.flowly.api.service.impl;

import com.flowly.api.exception.ForbiddenAccessException;
import com.flowly.api.exception.ResourceNotFoundException;
import com.flowly.api.mapper.AccountMapper;
import com.flowly.api.model.entity.Account;
import com.flowly.api.model.entity.User;
import com.flowly.api.model.enums.AccountType;
import com.flowly.api.model.request.account.AccountCreateRequest;
import com.flowly.api.model.request.account.AccountReorderRequest;
import com.flowly.api.model.request.account.AccountSortOrderItem;
import com.flowly.api.model.response.account.AccountResponse;
import com.flowly.api.repository.AccountRepository;
import com.flowly.api.security.CurrentUserResolver;
import com.flowly.api.support.AbstractServiceTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mapstruct.factory.Mappers;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;

import java.math.BigDecimal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@DisplayName("Модульные тесты сервиса счетов (AccountServiceImpl)")
class AccountServiceImplTest extends AbstractServiceTest {

    @Mock
    AccountRepository accountRepository;
    @Mock
    CurrentUserResolver currentUserResolver;

    AccountServiceImpl accountService;

    @BeforeEach
    void setUpService() {
        AccountMapper accountMapper = Mappers.getMapper(AccountMapper.class);
        accountService = new AccountServiceImpl(
                accountRepository,
                currentUserResolver,
                accountMapper
        );
    }

    @Test
    @DisplayName("getAccounts использует упорядоченный запрос и возвращает sortOrder")
    void getAccounts_returnsOrderedAccountsWithSortOrder() {
        when(currentUserResolver.getCurrentUserId()).thenReturn(DEFAULT_USER_ID);
        User user = User.builder().id(DEFAULT_USER_ID).build();

        Account first = Account.builder()
                .id(1)
                .user(user)
                .name("Карта")
                .balance(BigDecimal.TEN)
                .currency("BYN")
                .type(AccountType.CARD)
                .sortOrder(1)
                .build();
        Account second = Account.builder()
                .id(2)
                .user(user)
                .name("Наличные")
                .balance(BigDecimal.ONE)
                .currency("USD")
                .type(AccountType.CASH)
                .sortOrder(2)
                .build();

        when(accountRepository.findByUserIdOrdered(DEFAULT_USER_ID))
                .thenReturn(List.of(first, second));

        List<AccountResponse> result = accountService.getAccounts();

        assertEquals(2, result.size());
        assertEquals(1, result.get(0).id());
        assertEquals(1, result.get(0).sortOrder());
        assertEquals(2, result.get(1).id());
        assertEquals(2, result.get(1).sortOrder());
        verify(accountRepository).findByUserIdOrdered(DEFAULT_USER_ID);
    }

    @Test
    @DisplayName("createAccount назначает sortOrder равный maxSortOrder + 1")
    void createAccount_assignsNextSortOrder() {
        User user = User.builder().id(DEFAULT_USER_ID).build();
        when(currentUserResolver.getCurrentUser()).thenReturn(user);
        when(accountRepository.findMaxSortOrderByUserId(DEFAULT_USER_ID)).thenReturn(3);
        when(accountRepository.save(any(Account.class))).thenAnswer(inv -> {
            Account a = inv.getArgument(0);
            a.setId(99);
            return a;
        });

        AccountCreateRequest request = new AccountCreateRequest(
                "Копилка",
                new BigDecimal("100.00"),
                "BYN",
                AccountType.SAVINGS,
                "#1AB78D",
                "target"
        );

        AccountResponse created = accountService.createAccount(request);

        assertEquals(99, created.id());
        assertEquals(4, created.sortOrder());

        ArgumentCaptor<Account> captor = ArgumentCaptor.forClass(Account.class);
        verify(accountRepository).save(captor.capture());
        assertEquals(4, captor.getValue().getSortOrder());
    }

    @Test
    @DisplayName("reorderAccounts атомарно обновляет порядок счетов пользователя")
    void reorderAccounts_updatesOwnedAccounts() {
        User user = User.builder().id(DEFAULT_USER_ID).build();
        when(currentUserResolver.getCurrentUserId()).thenReturn(DEFAULT_USER_ID);

        Account a1 = Account.builder().id(1).user(user).name("A1").sortOrder(1).build();
        Account a2 = Account.builder().id(2).user(user).name("A2").sortOrder(2).build();

        when(accountRepository.findAllById(any())).thenReturn(List.of(a1, a2));

        accountService.reorderAccounts(new AccountReorderRequest(List.of(
                new AccountSortOrderItem(2, 1),
                new AccountSortOrderItem(1, 2)
        )));

        assertEquals(2, a1.getSortOrder());
        assertEquals(1, a2.getSortOrder());
        verify(accountRepository).saveAll(List.of(a2, a1));
    }

    @Test
    @DisplayName("reorderAccounts отклоняет чужой счёт")
    void reorderAccounts_throwsForbiddenForForeignAccount() {
        User otherUser = User.builder().id(DEFAULT_USER_ID + 99).build();
        when(currentUserResolver.getCurrentUserId()).thenReturn(DEFAULT_USER_ID);

        Account foreign = Account.builder().id(42).user(otherUser).name("Foreign").sortOrder(1).build();
        when(accountRepository.findAllById(any())).thenReturn(List.of(foreign));

        assertThrows(
                ForbiddenAccessException.class,
                () -> accountService.reorderAccounts(new AccountReorderRequest(List.of(
                        new AccountSortOrderItem(42, 1)
                )))
        );
    }

    @Test
    @DisplayName("reorderAccounts возвращает 404 если счёт не найден")
    void reorderAccounts_throwsNotFoundWhenAccountMissing() {
        when(currentUserResolver.getCurrentUserId()).thenReturn(DEFAULT_USER_ID);
        when(accountRepository.findAllById(any())).thenReturn(List.of());

        assertThrows(
                ResourceNotFoundException.class,
                () -> accountService.reorderAccounts(new AccountReorderRequest(List.of(
                        new AccountSortOrderItem(999, 1)
                )))
        );
    }
}

