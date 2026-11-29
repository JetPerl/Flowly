# Анализ характерных ошибок на тестовой выборке

## Прогон `baseline_regex` (всего ошибок: 164)

| Тип ошибки | Количество |
| :--- | :---: |
| `WRONG_DATE` | 85 |
| `MISSED_OPERATION` | 63 |
| `WRONG_TYPE` | 16 |

### Примеры ошибок (первые 20 характерных кейсов)
| # | Документ | Формат | Тип ошибки | Эталон (GT) | Предсказание |
| :---: | :--- | :--- | :--- | :--- | :--- |
| 1 | `test_038_bnb` | `BNB_PDF` | `MISSED_OPERATION` | 2026-07-28 | 5.72 | INCOME | Комиссионное вознаграждение (money-back) | — |
| 2 | `test_038_bnb` | `BNB_PDF` | `WRONG_DATE` | 2026-07-11 | 61.06 | INCOME | BNB-Bank Cash | 2026-07-12 | 61.06 | INCOME | None |
| 3 | `test_038_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-07-11 | 55.53 | TRANSFER | BNB-Bank P2P | 2026-07-11 | 55.53 | EXPENSE | None |
| 4 | `test_039_bnb` | `BNB_PDF` | `MISSED_OPERATION` | 2026-02-02 | 4.64 | INCOME | Комиссионное вознаграждение (money-back) | — |
| 5 | `test_038_bnb` | `BNB_PDF` | `WRONG_DATE` | 2026-07-13 | 53.03 | EXPENSE | RESTORAN DODO PIZZA | 2026-07-15 | 53.03 | EXPENSE | None |
| 6 | `test_038_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-07-13 | 62.06 | TRANSFER | BNB-Bank P2P | 2026-07-13 | 62.06 | EXPENSE | None |
| 7 | `test_040_bnb` | `BNB_PDF` | `MISSED_OPERATION` | 2026-08-30 | 3.04 | INCOME | Комиссионное вознаграждение (money-back) | — |
| 8 | `test_038_bnb` | `BNB_PDF` | `WRONG_DATE` | 2026-07-14 | 251.04 | INCOME | BNB-Bank Cash | 2026-07-15 | 251.04 | INCOME | None |
| 9 | `test_038_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-07-23 | 59.17 | TRANSFER | BNB-Bank P2P | 2026-07-23 | 59.17 | EXPENSE | None |
| 10 | `test_041_bnb` | `BNB_PDF` | `MISSED_OPERATION` | 2026-01-24 | 4.4 | INCOME | Комиссионное вознаграждение (money-back) | — |
| 11 | `test_038_bnb` | `BNB_PDF` | `WRONG_DATE` | 2026-07-15 | 10.63 | EXPENSE | SHOP "SOSEDI" | 2026-07-16 | 10.63 | EXPENSE | None |
| 12 | `test_039_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-01-18 | 67.59 | TRANSFER | BNB-Bank P2P | 2026-01-18 | 67.59 | EXPENSE | None |
| 13 | `test_042_bnb` | `BNB_PDF` | `MISSED_OPERATION` | 2026-09-30 | 2.54 | INCOME | Комиссионное вознаграждение (money-back) | — |
| 14 | `test_038_bnb` | `BNB_PDF` | `WRONG_DATE` | 2026-07-17 | 1.34 | EXPENSE | TRANSPORT PAYBYCARD.BY | 2026-07-18 | 1.34 | EXPENSE | None |
| 15 | `test_039_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-02-09 | 118.47 | TRANSFER | BNB-Bank P2P | 2026-02-09 | 118.47 | EXPENSE | None |
| 16 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-03 | 32.54 | EXPENSE | MAGAZIN EVROOPT | — |
| 17 | `test_038_bnb` | `BNB_PDF` | `WRONG_DATE` | 2026-07-18 | 409.81 | INCOME | BNB-Bank Cash | 2026-07-19 | 409.81 | INCOME | None |
| 18 | `test_040_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-08-26 | 114.11 | TRANSFER | BNB-Bank P2P | 2026-08-26 | 114.11 | EXPENSE | None |
| 19 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-04 | 30.38 | EXPENSE | KINOTEATR "SILVER SCREEN" | — |
| 20 | `test_038_bnb` | `BNB_PDF` | `WRONG_DATE` | 2026-07-19 | 8.24 | EXPENSE | VARKA | 2026-07-20 | 8.24 | EXPENSE | None |

## Прогон `gemini_35_flash_lite_fewshot` (всего ошибок: 68)

| Тип ошибки | Количество |
| :--- | :---: |
| `MISSED_OPERATION` | 40 |
| `WRONG_TYPE` | 20 |
| `WRONG_DATE` | 7 |
| `EXTRA_OPERATION` | 1 |

### Примеры ошибок (первые 20 характерных кейсов)
| # | Документ | Формат | Тип ошибки | Эталон (GT) | Предсказание |
| :---: | :--- | :--- | :--- | :--- | :--- |
| 1 | `test_049_scan` | `SCAN_SBER_PDF` | `EXTRA_OPERATION` | — | 2026-04-22 | 2762.19 | TRANSFER | VKLAD-KARTA |
| 2 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-03 | 32.54 | EXPENSE | MAGAZIN EVROOPT | — |
| 3 | `test_049_scan` | `SCAN_SBER_PDF` | `WRONG_DATE` | 2026-04-12 | 679.49 | EXPENSE | FRANKLINS BURGER SANKT-PETERBU RUS | 2026-04-14 | 679.49 | EXPENSE | FRANKLINS |
| 4 | `test_034_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-03-02 | 6826.91 | INCOME | VKLAD-KARTA | 2026-03-02 | 6826.91 | TRANSFER | VKLAD-KARTA |
| 5 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-04 | 30.38 | EXPENSE | KINOTEATR "SILVER SCREEN" | — |
| 6 | `test_049_scan` | `SCAN_SBER_PDF` | `WRONG_DATE` | 2026-04-13 | 916.19 | EXPENSE | FRANKLINS BURGER SANKT-PETERBU RUS | 2026-04-15 | 916.19 | EXPENSE | FRANKLINS BURGER |
| 7 | `test_035_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-03-27 | 10260.63 | INCOME | VKLAD-KARTA | 2026-03-27 | 10260.63 | TRANSFER | VKLAD-KARTA |
| 8 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-05 | 23.4 | TRANSFER | BNB-Bank P2P | — |
| 9 | `test_049_scan` | `SCAN_SBER_PDF` | `WRONG_DATE` | 2026-04-15 | 10870.6 | INCOME | Перевод от И. Алексей Петрович | 2026-04-17 | 10870.6 | INCOME | Перевод от И. Алексей Петрович |
| 10 | `test_035_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-03-27 | 6255.38 | INCOME | VKLAD-KARTA | 2026-03-27 | 6255.38 | TRANSFER | VKLAD-KARTA |
| 11 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-05 | 69.39 | EXPENSE | MED.CENTR "NORDIN" | — |
| 12 | `test_049_scan` | `SCAN_SBER_PDF` | `WRONG_DATE` | 2026-04-15 | 692.26 | EXPENSE | T2 MOSCOW RUS | 2026-04-16 | 692.26 | EXPENSE | T2 |
| 13 | `test_037_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-01-14 | 8666.99 | INCOME | VKLAD-KARTA | 2026-01-14 | 8666.99 | TRANSFER | VKLAD-KARTA |
| 14 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-07 | 339.55 | INCOME | BNB-Bank Cash | — |
| 15 | `test_049_scan` | `SCAN_SBER_PDF` | `WRONG_DATE` | 2026-04-16 | 315.02 | EXPENSE | METRO TPP SANKT-PETERBU RUS | 2026-04-18 | 315.02 | EXPENSE | METRO TPP |
| 16 | `test_037_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-01-18 | 8239.92 | INCOME | VKLAD-KARTA | 2026-01-18 | 8239.92 | TRANSFER | VKLAD-KARTA |
| 17 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-08 | 23.71 | EXPENSE | YANDEX.GO | — |
| 18 | `test_049_scan` | `SCAN_SBER_PDF` | `WRONG_DATE` | 2026-04-18 | 3202.11 | EXPENSE | KUCHENLAND HOME SANKT-PETERBU RUS | 2026-04-19 | 3202.11 | EXPENSE | KUCHENLAND HOME |
| 19 | `test_037_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-01-25 | 5872.27 | INCOME | VKLAD-KARTA | 2026-01-25 | 5872.27 | TRANSFER | VKLAD-KARTA |
| 20 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-09 | 23.54 | EXPENSE | YANDEX.GO | — |

## Прогон `gemini_35_flash_lite_zeroshot` (всего ошибок: 54)

| Тип ошибки | Количество |
| :--- | :---: |
| `MISSED_OPERATION` | 40 |
| `WRONG_TYPE` | 10 |
| `WRONG_DATE` | 3 |
| `EXTRA_OPERATION` | 1 |

### Примеры ошибок (первые 20 характерных кейсов)
| # | Документ | Формат | Тип ошибки | Эталон (GT) | Предсказание |
| :---: | :--- | :--- | :--- | :--- | :--- |
| 1 | `test_049_scan` | `SCAN_SBER_PDF` | `EXTRA_OPERATION` | — | 2026-04-22 | 2762.19 | TRANSFER | VKLAD-KARTA |
| 2 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-03 | 32.54 | EXPENSE | MAGAZIN EVROOPT | — |
| 3 | `test_049_scan` | `SCAN_SBER_PDF` | `WRONG_DATE` | 2026-04-07 | 14733.6 | INCOME | Перевод от И. Алексей Петрович | 2026-04-09 | 14733.6 | INCOME | И. Алексей Петрович |
| 4 | `test_033_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-08-13 | 14819.9 | INCOME | VKLAD-KARTA | 2026-08-13 | 14819.9 | TRANSFER | VKLAD-KARTA |
| 5 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-04 | 30.38 | EXPENSE | KINOTEATR "SILVER SCREEN" | — |
| 6 | `test_049_scan` | `SCAN_SBER_PDF` | `WRONG_DATE` | 2026-04-12 | 679.49 | EXPENSE | FRANKLINS BURGER SANKT-PETERBU RUS | 2026-04-14 | 679.49 | EXPENSE | FRANKLINS SANKT-PETERBU RUS |
| 7 | `test_033_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-08-29 | 7335.87 | INCOME | VKLAD-KARTA | 2026-08-29 | 7335.87 | TRANSFER | VKLAD-KARTA |
| 8 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-05 | 23.4 | TRANSFER | BNB-Bank P2P | — |
| 9 | `test_049_scan` | `SCAN_SBER_PDF` | `WRONG_DATE` | 2026-04-23 | 1825.65 | EXPENSE | PSKOV AZS 2 KIRISHI RUS | 2026-04-25 | 1825.65 | EXPENSE | PSKOV AZS 2 KIRISHI RUS |
| 10 | `test_033_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-08-31 | 5367.07 | INCOME | VKLAD-KARTA | 2026-08-31 | 5367.07 | TRANSFER | VKLAD-KARTA |
| 11 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-05 | 69.39 | EXPENSE | MED.CENTR "NORDIN" | — |
| 12 | `test_034_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-03-02 | 6826.91 | INCOME | VKLAD-KARTA | 2026-03-02 | 6826.91 | TRANSFER | VKLAD-KARTA |
| 13 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-07 | 339.55 | INCOME | BNB-Bank Cash | — |
| 14 | `test_037_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-01-14 | 8666.99 | INCOME | VKLAD-KARTA | 2026-01-14 | 8666.99 | TRANSFER | VKLAD-KARTA |
| 15 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-08 | 23.71 | EXPENSE | YANDEX.GO | — |
| 16 | `test_037_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-01-18 | 8239.92 | INCOME | VKLAD-KARTA | 2026-01-18 | 8239.92 | TRANSFER | VKLAD-KARTA |
| 17 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-09 | 23.54 | EXPENSE | YANDEX.GO | — |
| 18 | `test_037_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-01-25 | 5872.27 | INCOME | VKLAD-KARTA | 2026-01-25 | 5872.27 | TRANSFER | VKLAD-KARTA |
| 19 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-09 | 5.99 | EXPENSE | KOFEYNYA PARAGRAPH | — |
| 20 | `test_038_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-07-11 | 55.53 | TRANSFER | BNB-Bank P2P | 2026-07-11 | 55.53 | EXPENSE | BNB-Bank P2P |

## Прогон `gemini_35_v2_1call_vision` (всего ошибок: 22)

| Тип ошибки | Количество |
| :--- | :---: |
| `WRONG_TYPE` | 21 |
| `WRONG_DATE` | 1 |

### Примеры ошибок (первые 20 характерных кейсов)
| # | Документ | Формат | Тип ошибки | Эталон (GT) | Предсказание |
| :---: | :--- | :--- | :--- | :--- | :--- |
| 1 | `test_049_scan` | `SCAN_SBER_PDF` | `WRONG_DATE` | 2026-04-07 | 14733.6 | INCOME | Перевод от И. Алексей Петрович | 2026-04-04 | 14733.6 | INCOME | Перевод от И. Алексей Петрович |
| 2 | `test_033_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-08-13 | 14819.9 | INCOME | VKLAD-KARTA | 2026-08-13 | 14819.9 | TRANSFER | VKLAD-KARTA |
| 3 | `test_033_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-08-29 | 7335.87 | INCOME | VKLAD-KARTA | 2026-08-29 | 7335.87 | TRANSFER | VKLAD-KARTA |
| 4 | `test_033_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-08-31 | 5367.07 | INCOME | VKLAD-KARTA | 2026-08-31 | 5367.07 | TRANSFER | VKLAD-KARTA |
| 5 | `test_034_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-03-02 | 6826.91 | INCOME | VKLAD-KARTA | 2026-03-02 | 6826.91 | TRANSFER | VKLAD-KARTA |
| 6 | `test_037_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-01-14 | 8666.99 | INCOME | VKLAD-KARTA | 2026-01-14 | 8666.99 | TRANSFER | VKLAD-KARTA |
| 7 | `test_037_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-01-18 | 8239.92 | INCOME | VKLAD-KARTA | 2026-01-18 | 8239.92 | TRANSFER | VKLAD-KARTA |
| 8 | `test_037_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-01-25 | 5872.27 | INCOME | VKLAD-KARTA | 2026-01-25 | 5872.27 | TRANSFER | VKLAD-KARTA |
| 9 | `test_038_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-07-11 | 55.53 | TRANSFER | BNB-Bank P2P | 2026-07-11 | 55.53 | EXPENSE | BNB-Bank P2P |
| 10 | `test_038_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-07-13 | 62.06 | TRANSFER | BNB-Bank P2P | 2026-07-13 | 62.06 | EXPENSE | BNB-Bank P2P |
| 11 | `test_038_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-07-23 | 59.17 | TRANSFER | BNB-Bank P2P | 2026-07-23 | 59.17 | EXPENSE | BNB-Bank P2P |
| 12 | `test_039_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-01-18 | 67.59 | TRANSFER | BNB-Bank P2P | 2026-01-18 | 67.59 | EXPENSE | BNB-Bank P2P |
| 13 | `test_039_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-02-09 | 118.47 | TRANSFER | BNB-Bank P2P | 2026-02-09 | 118.47 | EXPENSE | BNB-Bank P2P |
| 14 | `test_041_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-01-06 | 16.91 | TRANSFER | BNB-Bank P2P | 2026-01-06 | 16.91 | EXPENSE | BNB-Bank P2P |
| 15 | `test_041_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-01-11 | 30.03 | TRANSFER | BNB-Bank P2P | 2026-01-11 | 30.03 | EXPENSE | BNB-Bank P2P |
| 16 | `test_041_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-01-13 | 54.98 | TRANSFER | BNB-Bank P2P | 2026-01-13 | 54.98 | EXPENSE | BNB-Bank P2P |
| 17 | `test_041_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-01-28 | 60.06 | TRANSFER | BNB-Bank P2P | 2026-01-28 | 60.06 | EXPENSE | BNB-Bank P2P |
| 18 | `test_041_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-02-01 | 77.91 | TRANSFER | BNB-Bank P2P | 2026-02-01 | 77.91 | EXPENSE | BNB-Bank P2P |
| 19 | `test_042_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-09-15 | 53.61 | TRANSFER | BNB-Bank P2P | 2026-09-15 | 53.61 | EXPENSE | BNB-Bank P2P |
| 20 | `test_042_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-10-01 | 47.66 | TRANSFER | BNB-Bank P2P | 2026-10-01 | 47.66 | EXPENSE | BNB-Bank P2P |

## Прогон `groq_gpt_oss_20b_fewshot` (всего ошибок: 126)

| Тип ошибки | Количество |
| :--- | :---: |
| `WRONG_TYPE` | 57 |
| `MISSED_OPERATION` | 50 |
| `WRONG_DATE` | 12 |
| `WRONG_AMOUNT` | 5 |
| `EXTRA_OPERATION` | 2 |

### Примеры ошибок (первые 20 характерных кейсов)
| # | Документ | Формат | Тип ошибки | Эталон (GT) | Предсказание |
| :---: | :--- | :--- | :--- | :--- | :--- |
| 1 | `test_049_scan` | `SCAN_SBER_PDF` | `EXTRA_OPERATION` | — | 2026-04-17 | 288288.0 | TRANSFER | Перевод от И. Алексей Петрович |
| 2 | `test_039_bnb` | `BNB_PDF` | `MISSED_OPERATION` | 2026-01-23 | 115.21 | EXPENSE | MED.CENTR "NORDIN" | — |
| 3 | `test_049_scan` | `SCAN_SBER_PDF` | `WRONG_AMOUNT` | 2026-04-10 | 462.92 | EXPENSE | METRO TPP SANKT-PETERBU RUS | 2026-04-10 | 67353.85 | EXPENSE | Транспорт |
| 4 | `test_038_bnb` | `BNB_PDF` | `WRONG_DATE` | 2026-07-17 | 1.34 | EXPENSE | TRANSPORT PAYBYCARD.BY | 2026-07-16 | 1.34 | EXPENSE | TRANSPORT PAYBYCARD.BY |
| 5 | `test_033_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-08-12 | 9128.31 | INCOME | Перевод от И. Алексей Петрович | 2026-08-12 | 9128.31 | TRANSFER | Перевод от И. Алексей Петрович |
| 6 | `test_049_scan` | `SCAN_SBER_PDF` | `EXTRA_OPERATION` | — | 2026-04-14 | 345147.0 | EXPENSE | Одежда и аксессуары |
| 7 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-03 | 32.54 | EXPENSE | MAGAZIN EVROOPT | — |
| 8 | `test_049_scan` | `SCAN_SBER_PDF` | `WRONG_AMOUNT` | 2026-04-15 | 692.26 | EXPENSE | T2 MOSCOW RUS | 2026-04-15 | 757.24 | EXPENSE | Коммунальные платежи, связь, интернет |
| 9 | `test_038_bnb` | `BNB_PDF` | `WRONG_DATE` | 2026-07-18 | 409.81 | INCOME | BNB-Bank Cash | 2026-07-17 | 409.81 | INCOME | BNB-Bank Cash |
| 10 | `test_033_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-08-13 | 14819.9 | INCOME | VKLAD-KARTA | 2026-08-13 | 14819.9 | TRANSFER | VKLAK-KARTA |
| 11 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-04 | 30.38 | EXPENSE | KINOTEATR "SILVER SCREEN" | — |
| 12 | `test_049_scan` | `SCAN_SBER_PDF` | `WRONG_AMOUNT` | 2026-04-16 | 315.02 | EXPENSE | METRO TPP SANKT-PETERBU RUS | 2026-04-16 | 125918.0 | EXPENSE | Т2 MOSCOW |
| 13 | `test_038_bnb` | `BNB_PDF` | `WRONG_DATE` | 2026-08-04 | 4.88 | EXPENSE | SHOP SEM PYATNITS | 2026-08-05 | 4.88 | EXPENSE | SHOP SEM PYATNITS |
| 14 | `test_033_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-08-30 | 5610.57 | TRANSFER | KARTA-VKLAD | 2026-08-30 | 5610.57 | EXPENSE | Перевод с карты KARTA-VKLAD |
| 15 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-05 | 23.4 | TRANSFER | BNB-Bank P2P | — |
| 16 | `test_049_scan` | `SCAN_SBER_PDF` | `WRONG_AMOUNT` | 2026-04-18 | 3202.11 | EXPENSE | KUCHENLAND HOME SANKT-PETERBU RUS | 2026-04-18 | 500944.0 | EXPENSE | METRO TPP |
| 17 | `test_038_bnb` | `BNB_PDF` | `WRONG_DATE` | 2026-08-05 | 36.38 | EXPENSE | AZS N38 BELARUSNEFT | 2026-08-06 | 36.38 | EXPENSE | AZS N38 BELARUSNEFT |
| 18 | `test_034_sber` | `SBER_PDF` | `WRONG_TYPE` | 2026-02-16 | 1243.32 | INCOME | Перевод от И. Алексей Петрович | 2026-02-16 | 1243.32 | EXPENSE | Перевод на карту Перевод от И. Алексей Петрович |
| 19 | `test_047_scan` | `SCAN_BNB_PDF` | `MISSED_OPERATION` | 2026-05-05 | 69.39 | EXPENSE | MED.CENTR "NORDIN" | — |
| 20 | `test_050_scan` | `SCAN_BNB_PDF` | `WRONG_AMOUNT` | 2026-02-14 | 46.1 | INCOME | BNB-Bank Cash | 2026-02-14 | 500.74 | INCOME | BNB-Gank Cash |

## Прогон `hybrid_router_gemini_vision` (всего ошибок: 15)

| Тип ошибки | Количество |
| :--- | :---: |
| `WRONG_TYPE` | 15 |

### Примеры ошибок (первые 20 характерных кейсов)
| # | Документ | Формат | Тип ошибки | Эталон (GT) | Предсказание |
| :---: | :--- | :--- | :--- | :--- | :--- |
| 1 | `test_038_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-07-11 | 55.53 | TRANSFER | BNB-Bank P2P | 2026-07-11 | 55.53 | EXPENSE | BNB-Bank P2P |
| 2 | `test_038_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-07-13 | 62.06 | TRANSFER | BNB-Bank P2P | 2026-07-13 | 62.06 | EXPENSE | BNB-Bank P2P |
| 3 | `test_038_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-07-23 | 59.17 | TRANSFER | BNB-Bank P2P | 2026-07-23 | 59.17 | EXPENSE | BNB-Bank P2P |
| 4 | `test_039_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-01-18 | 67.59 | TRANSFER | BNB-Bank P2P | 2026-01-18 | 67.59 | EXPENSE | BNB-Bank P2P |
| 5 | `test_039_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-02-09 | 118.47 | TRANSFER | BNB-Bank P2P | 2026-02-09 | 118.47 | EXPENSE | BNB-Bank P2P |
| 6 | `test_041_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-01-06 | 16.91 | TRANSFER | BNB-Bank P2P | 2026-01-06 | 16.91 | EXPENSE | BNB-Bank P2P |
| 7 | `test_041_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-01-11 | 30.03 | TRANSFER | BNB-Bank P2P | 2026-01-11 | 30.03 | EXPENSE | BNB-Bank P2P |
| 8 | `test_041_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-01-13 | 54.98 | TRANSFER | BNB-Bank P2P | 2026-01-13 | 54.98 | EXPENSE | BNB-Bank P2P |
| 9 | `test_041_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-01-28 | 60.06 | TRANSFER | BNB-Bank P2P | 2026-01-28 | 60.06 | EXPENSE | BNB-Bank P2P |
| 10 | `test_041_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-02-01 | 77.91 | TRANSFER | BNB-Bank P2P | 2026-02-01 | 77.91 | EXPENSE | BNB-Bank P2P |
| 11 | `test_042_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-09-15 | 53.61 | TRANSFER | BNB-Bank P2P | 2026-09-15 | 53.61 | EXPENSE | BNB-Bank P2P |
| 12 | `test_042_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-10-01 | 47.66 | TRANSFER | BNB-Bank P2P | 2026-10-01 | 47.66 | EXPENSE | BNB-Bank P2P |
| 13 | `test_042_bnb` | `BNB_PDF` | `WRONG_TYPE` | 2026-10-04 | 56.54 | TRANSFER | BNB-Bank P2P | 2026-10-04 | 56.54 | EXPENSE | BNB-Bank P2P |
| 14 | `test_049_scan` | `SCAN_SBER_PDF` | `WRONG_TYPE` | 2026-04-20 | 2762.19 | INCOME | VKLAD-KARTA | 2026-04-20 | 2762.19 | TRANSFER | VKLAD-KARTA |
| 15 | `test_050_scan` | `SCAN_BNB_PDF` | `WRONG_TYPE` | 2026-02-03 | 42.21 | TRANSFER | BNB-Bank P2P | 2026-02-03 | 42.21 | EXPENSE | BNB-Bank P2P |
