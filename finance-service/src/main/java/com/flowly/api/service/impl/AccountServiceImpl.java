package com.flowly.api.service.impl;

import com.flowly.api.exception.BusinessValidationException;
import com.flowly.api.exception.ForbiddenAccessException;
import com.flowly.api.exception.ResourceNotFoundException;
import com.flowly.api.mapper.AccountMapper;
import com.flowly.api.model.entity.Account;
import com.flowly.api.model.entity.User;
import com.flowly.api.model.enums.AccountType;
import com.flowly.api.model.request.account.AccountCreateRequest;
import com.flowly.api.model.request.account.AccountReorderRequest;
import com.flowly.api.model.request.account.AccountSortOrderItem;
import com.flowly.api.model.request.account.AccountUpdateRequest;
import com.flowly.api.model.response.account.AccountResponse;
import com.flowly.api.repository.AccountRepository;
import com.flowly.api.security.CurrentUserResolver;
import com.flowly.api.service.AccountService;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class AccountServiceImpl implements AccountService {

    AccountRepository accountRepository;
    CurrentUserResolver currentUserResolver;
    AccountMapper accountMapper;

    @Override
    @Transactional(readOnly = true)
    public List<AccountResponse> getAccounts() {
        Integer userId = currentUserResolver.getCurrentUserId();
        List<Account> accounts = accountRepository.findByUserIdOrdered(userId);
        return accountMapper.toAccountResponseList(accounts);
    }

    @Override
    @Transactional(readOnly = true)
    public AccountResponse getAccountById(Integer id) {
        Integer userId = currentUserResolver.getCurrentUserId();
        Account account = findOwnedAccount(id, userId);
        return accountMapper.toAccountResponse(account);
    }

    @Override
    @Transactional
    public AccountResponse createAccount(AccountCreateRequest request) {
        User user = currentUserResolver.getCurrentUser();

        validateBalanceForType(request.type(), request.balance());

        Account account = accountMapper.toEntity(request, user);
        Integer maxSortOrder = accountRepository.findMaxSortOrderByUserId(user.getId());
        account.setSortOrder((maxSortOrder != null ? maxSortOrder : 0) + 1);
        Account saved = accountRepository.save(account);
        return accountMapper.toAccountResponse(saved);
    }

    @Override
    @Transactional
    public void reorderAccounts(AccountReorderRequest request) {
        Integer userId = currentUserResolver.getCurrentUserId();

        Map<Integer, Integer> orderById = new LinkedHashMap<>();
        for (AccountSortOrderItem item : request.items()) {
            orderById.put(item.id(), item.sortOrder());
        }

        Map<Integer, Account> accountsById = accountRepository.findAllById(orderById.keySet())
                .stream()
                .collect(Collectors.toMap(Account::getId, Function.identity()));

        List<Account> accountsToSave = new ArrayList<>();
        for (Map.Entry<Integer, Integer> entry : orderById.entrySet()) {
            Integer accountId = entry.getKey();
            Integer sortOrder = entry.getValue();

            Account account = accountsById.get(accountId);
            if (account == null) {
                throw new ResourceNotFoundException("Счет с ID " + accountId + " не найден");
            }
            if (account.getUser() == null || !account.getUser().getId().equals(userId)) {
                throw new ForbiddenAccessException("У вас нет прав для изменения этого счета");
            }
            account.setSortOrder(sortOrder);
            accountsToSave.add(account);
        }

        if (!accountsToSave.isEmpty()) {
            accountRepository.saveAll(accountsToSave);
        }
    }

    @Override
    @Transactional
    public AccountResponse updateAccount(Integer id, AccountUpdateRequest request) {
        Integer userId = currentUserResolver.getCurrentUserId();
        Account account = findOwnedAccountForUpdate(id, userId);

        AccountType effectiveType = request.type() != null ? request.type() : account.getType();
        BigDecimal effectiveBalance = request.balance() != null ? request.balance() : account.getBalance();
        validateBalanceForType(effectiveType, effectiveBalance);

        accountMapper.updateEntityFromRequest(request, account);
        Account updated = accountRepository.save(account);
        return accountMapper.toAccountResponse(updated);
    }

    @Override
    @Transactional
    public void deleteAccount(Integer id) {
        Integer userId = currentUserResolver.getCurrentUserId();
        Account account = findOwnedAccount(id, userId);
        accountRepository.delete(account);
    }

    private void validateBalanceForType(AccountType type, BigDecimal balance) {
        if (type == AccountType.CASH && balance != null && balance.compareTo(BigDecimal.ZERO) < 0) {
            throw new BusinessValidationException("Баланс наличного счета не может быть отрицательным");
        }
    }

    private Account findOwnedAccount(Integer id, Integer userId) {
        Account account = accountRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Счет с ID " + id + " не найден"));

        if (account.getUser() == null || !account.getUser().getId().equals(userId)) {
            throw new ForbiddenAccessException("У вас нет прав для доступа к этому счету");
        }

        return account;
    }

    private Account findOwnedAccountForUpdate(Integer id, Integer userId) {
        Account account = accountRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Счет с ID " + id + " не найден"));

        if (account.getUser() == null || !account.getUser().getId().equals(userId)) {
            throw new ForbiddenAccessException("У вас нет прав для доступа к этому счету");
        }

        return account;
    }
}
