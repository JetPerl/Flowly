package com.flowly.api.support;

import com.flowly.api.model.entity.Account;
import com.flowly.api.model.entity.Operation;
import com.flowly.api.model.enums.AccountType;
import com.flowly.api.model.enums.OperationType;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

/**
 * Базовый класс для модульных тестов сервисного слоя.
 * Подключает расширение Mockito, автоматически инициализирует контекст безопасности
 * Spring Security с тестовым JWT-токеном перед каждым тестом и очищает его после завершения.
 * Содержит фабричные методы для создания тестовых сущностей и утилиты проверки денежных сумм.
 */
@ExtendWith(MockitoExtension.class)
public abstract class AbstractServiceTest {

    /** Идентификатор тестового пользователя по умолчанию. */
    protected static final Integer DEFAULT_USER_ID = 10;

    /** Keycloak subject тестового пользователя по умолчанию. */
    protected static final String DEFAULT_KEYCLOAK_ID = "test-keycloak-sub-10";

    /** Email тестового пользователя по умолчанию. */
    protected static final String DEFAULT_USER_EMAIL = "test@flowly.local";

    @BeforeEach
    void initDefaultAuthentication() {
        authenticateAs(DEFAULT_USER_ID, DEFAULT_KEYCLOAK_ID, DEFAULT_USER_EMAIL);
    }

    @AfterEach
    void cleanupAuthentication() {
        clearAuthentication();
    }

    protected void authenticateAs(Integer userId) {
        authenticateAs(userId, "test-keycloak-sub-" + userId, "user" + userId + "@flowly.local");
    }

    /**
     * Устанавливает в SecurityContextHolder тестовый JWT-токен с произвольными атрибутами.
     *
     * @param userId     внутренний идентификатор пользователя (claim {@code user_id})
     * @param keycloakId внешний идентификатор пользователя в Keycloak (claim {@code sub})
     * @param email      адрес электронной почты пользователя (claim {@code email})
     */
    protected void authenticateAs(Integer userId, String keycloakId, String email) {
        Jwt jwt = Jwt.withTokenValue("test-token")
                .header("alg", "none")
                .subject(keycloakId)
                .claim("user_id", userId)
                .claim("email", email)
                .build();
        SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt));
    }

    protected void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    /**
     * Создаёт тестовый экземпляр банковского счёта.
     *
     * @param id       идентификатор счёта
     * @param name     название счёта
     * @param currency трёхбуквенный ISO-код валюты
     * @param type     тип счёта
     * @param balance  начальный баланс строкой (например, {@code "500.00"})
     * @return заполненная сущность {@link Account}
     */
    protected Account account(Integer id, String name, String currency, AccountType type, String balance) {
        return Account.builder()
                .id(id)
                .name(name)
                .currency(currency)
                .type(type)
                .balance(new BigDecimal(balance))
                .build();
    }

    /**
     * Создаёт тестовый экземпляр финансовой операции, привязанной к счёту.
     *
     * @param id      идентификатор операции
     * @param account счёт, к которому относится операция
     * @param type    тип операции (доход, расход или перевод)
     * @param amount  сумма операции строкой (например, {@code "40.00"})
     * @param date    дата и время совершения операции
     * @return заполненная сущность {@link Operation}
     */
    protected Operation operation(Integer id, Account account, OperationType type, String amount, OffsetDateTime date) {
        return Operation.builder()
                .id(id)
                .account(account)
                .type(type)
                .currency(account.getCurrency())
                .amount(new BigDecimal(amount))
                .date(date)
                .build();
    }

    /**
     * Формирует объект {@link OffsetDateTime} в часовом поясе UTC.
     *
     * @param year   год
     * @param month  месяц (1–12)
     * @param day    день месяца (1–31)
     * @param hour   часы (0–23)
     * @param minute минуты (0–59)
     * @return дата и время в UTC
     */
    protected OffsetDateTime utcDateTime(int year, int month, int day, int hour, int minute) {
        return OffsetDateTime.of(year, month, day, hour, minute, 0, 0, ZoneOffset.UTC);
    }

    /**
     * Проверяет числовое равенство денежных сумм через {@link BigDecimal#compareTo(BigDecimal)},
     * игнорируя различия в количестве знаков после запятой (scale).
     *
     * @param expected ожидаемая сумма строкой
     * @param actual   фактическое значение {@link BigDecimal}
     */
    protected void assertAmountEquals(String expected, BigDecimal actual) {
        assertNotNull(actual, "Сумма не должна быть null");
        assertEquals(0, new BigDecimal(expected).compareTo(actual),
                () -> "Ожидалась сумма " + expected + ", но получено " + actual);
    }
}
