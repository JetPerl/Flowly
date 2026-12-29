package com.flowly.api.model.enums;

import java.util.Locale;
import java.util.Set;

public enum MerchantDictionary {
    LEADING_PREFIXES(
            "shop", "store", "magazin", "магазин", "supermarket", "gipermarket",
            "rbo", "pt", "рт",
            "ooo", "ооо", "oao", "оао", "zao", "зао", "odo", "одо",
            "chup", "чуп", "ptup", "птуп", "up", "уп", "ip", "ип",
            "f", "f-l", "ф-л"
    ),
    GENERIC_CATEGORY_NAMES(
            "без категории", "другое", "прочее", "uncategorized", "other", "misc"
    );

    private final Set<String> values;

    MerchantDictionary(String... values) {
        this.values = Set.of(values);
    }

    public boolean contains(String value) {
        return value != null && values.contains(value.trim().toLowerCase(Locale.ROOT));
    }
}
