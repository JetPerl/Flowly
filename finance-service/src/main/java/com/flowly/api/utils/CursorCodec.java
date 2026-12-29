package com.flowly.api.utils;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.Base64;

public final class CursorCodec {

    public record OperationCursor(OffsetDateTime date, Integer id) {
    }

    private CursorCodec() {
    }

    public static Integer decode(String cursor) {
        OperationCursor parsed = decodeComposite(cursor);
        return parsed != null ? parsed.id() : null;
    }

    public static OperationCursor decodeComposite(String cursor) {
        if (cursor == null || cursor.isBlank()) {
            return null;
        }
        try {
            byte[] bytes = decodeBase64Flexible(cursor.trim());
            String decoded = new String(bytes, StandardCharsets.UTF_8);
            int separatorIndex = decoded.lastIndexOf('|');
            if (separatorIndex > 0) {
                String datePart = decoded.substring(0, separatorIndex);
                String idPart = decoded.substring(separatorIndex + 1);
                OffsetDateTime date = parseDatePart(datePart);
                Integer id = Integer.valueOf(idPart);
                return new OperationCursor(date, id);
            }
            return new OperationCursor(null, Integer.valueOf(decoded));
        } catch (IllegalArgumentException | DateTimeParseException e) {
            throw new IllegalArgumentException("Некорректный формат курсора пагинации");
        }
    }

    public static String encode(Integer id) {
        if (id == null) {
            return null;
        }
        return Base64.getUrlEncoder()
                .withoutPadding()
                .encodeToString(id.toString().getBytes(StandardCharsets.UTF_8));
    }

    public static String encode(OffsetDateTime date, Integer id) {
        if (id == null) {
            return null;
        }
        if (date == null) {
            return encode(id);
        }
        String raw = date.toInstant().toString() + "|" + id;
        return Base64.getUrlEncoder()
                .withoutPadding()
                .encodeToString(raw.getBytes(StandardCharsets.UTF_8));
    }

    private static byte[] decodeBase64Flexible(String cursor) {
        // Normalize spaces back to '+' in case a proxy/client decoded '+' in query strings
        String normalized = cursor.replace(' ', '+');
        if (normalized.indexOf('-') >= 0 || normalized.indexOf('_') >= 0) {
            return Base64.getUrlDecoder().decode(normalized);
        }
        return Base64.getDecoder().decode(normalized);
    }

    private static OffsetDateTime parseDatePart(String value) {
        try {
            return OffsetDateTime.parse(value);
        } catch (DateTimeParseException ignored) {
            return Instant.parse(value).atOffset(ZoneOffset.UTC);
        }
    }
}
