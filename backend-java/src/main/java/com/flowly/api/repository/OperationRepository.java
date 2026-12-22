package com.flowly.api.repository;

import com.flowly.api.model.entity.Category;
import com.flowly.api.model.entity.Operation;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.List;

@Repository
public interface OperationRepository extends JpaRepository<Operation, Integer> {

    @Query("""
            SELECT o FROM Operation o
            JOIN FETCH o.account
            LEFT JOIN FETCH o.category
            WHERE o.account.id IN :accountIds
            ORDER BY o.date DESC, o.id DESC
            """)
    List<Operation> findFirstPage(
            @Param("accountIds") List<Integer> accountIds,
            Pageable pageable
    );

    @Query("""
            SELECT o FROM Operation o
            JOIN FETCH o.account
            LEFT JOIN FETCH o.category
            WHERE o.account.id IN :accountIds
              AND (
                o.date < :cursorDate
                OR (o.date = :cursorDate AND o.id < :cursorId)
              )
            ORDER BY o.date DESC, o.id DESC
            """)
    List<Operation> findOperationsAfterDateAndId(
            @Param("accountIds") List<Integer> accountIds,
            @Param("cursorDate") OffsetDateTime cursorDate,
            @Param("cursorId") Integer cursorId,
            Pageable pageable
    );

    @Query("""
            SELECT o FROM Operation o
            JOIN FETCH o.account
            LEFT JOIN FETCH o.category
            WHERE o.account.id IN :accountIds
              AND (:cursor IS NULL OR o.id < :cursor)
            ORDER BY o.date DESC, o.id DESC
            """)
    List<Operation> findOperationsWithCursor(
            @Param("accountIds") List<Integer> accountIds,
            @Param("cursor") Integer cursor,
            Pageable pageable
    );

    List<Operation> findAllByTransferId(Integer transferId);

    List<Operation> findAllByAccountIdAndDateBetween(
            Integer accountId,
            OffsetDateTime from,
            OffsetDateTime to
    );

    @Query("""
            SELECT o.merchant, o.type, o.category.id
            FROM Operation o
            WHERE o.account.id IN :accountIds
              AND o.merchant IS NOT NULL
              AND o.category IS NOT NULL
              AND o.transferId IS NULL
            ORDER BY o.date DESC, o.id DESC
            """)
    List<Object[]> findMerchantCategoryHistory(
            @Param("accountIds") List<Integer> accountIds,
            Pageable pageable
    );

    @Modifying
    @Query("UPDATE Operation o SET o.category = :fallbackCategory WHERE o.category.id = :categoryId")
    void reassignCategory(@Param("categoryId") Integer categoryId, @Param("fallbackCategory") Category fallbackCategory);

    @Query(value = "SELECT nextval('transfer_id_seq')", nativeQuery = true)
    Long nextTransferId();

    @Query("""
            SELECT o.photoUrl
            FROM Operation o
            WHERE o.account.user.id = :userId
              AND o.photoUrl IS NOT NULL
              AND o.photoUrl <> ''
            """)
    List<String> findPhotoUrlsByUserId(@Param("userId") Integer userId);
}
