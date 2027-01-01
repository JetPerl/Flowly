package com.flowly.currency.model.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.math.BigDecimal;

public record NbrbRateDynamicDto(
        @JsonProperty("Cur_ID") Integer curId,
        @JsonProperty("Date") String date,
        @JsonProperty("Cur_OfficialRate") BigDecimal curOfficialRate
) {
}

