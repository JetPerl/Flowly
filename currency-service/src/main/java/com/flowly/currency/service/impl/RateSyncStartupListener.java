package com.flowly.currency.service.impl;

import com.flowly.currency.config.RatesProperties;
import com.flowly.currency.service.RateService;
import com.flowly.currency.service.RateSyncService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Вынесенный слушатель старта приложения, чтобы вызов {@link RateSyncService#syncRates()}
 * проходил через Spring AOP-прокси и корректно открывал транзакцию {@code @Transactional}.
 */
@Component
@Slf4j
@RequiredArgsConstructor
public class RateSyncStartupListener {

    private final RateService rateService;
    private final RateSyncService rateSyncService;
    private final RatesProperties props;

    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        rateService.getRatesDecimalMap();
        if (!props.syncOnStartup()) {
            return;
        }
        try {
            rateSyncService.syncRates();
        } catch (Exception ex) {
            log.error("Ошибка первичной синхронизации курсов валют при старте: {}", ex.getMessage(), ex);
        }
    }
}

