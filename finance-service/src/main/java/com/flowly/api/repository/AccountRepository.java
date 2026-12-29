package com.flowly.api.repository;

import com.flowly.api.model.entity.Account;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface AccountRepository extends JpaRepository<Account, Integer> {

    List<Account> findByUserId(Integer userId);

    @Query("SELECT a FROM Account a WHERE a.user.id = :userId ORDER BY CASE WHEN a.sortOrder IS NULL THEN 1 ELSE 0 END ASC, a.sortOrder ASC, a.id ASC")
    List<Account> findByUserIdOrdered(@Param("userId") Integer userId);

    @Query("SELECT COALESCE(MAX(a.sortOrder), 0) FROM Account a WHERE a.user.id = :userId")
    Integer findMaxSortOrderByUserId(@Param("userId") Integer userId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT a FROM Account a WHERE a.id = :id")
    Optional<Account> findByIdForUpdate(@Param("id") Integer id);
}
