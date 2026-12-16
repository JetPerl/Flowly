package com.flowly.api.utils;

import org.junit.jupiter.api.Test;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

class CursorCodecTest {

    @Test
    void encodeAndDecodeCompositeCursorPreservesInstantAndId() {
        OffsetDateTime date = OffsetDateTime.of(2026, 12, 1, 14, 30, 15, 0, ZoneOffset.UTC);
        String encoded = CursorCodec.encode(date, 481);

        CursorCodec.OperationCursor decoded = CursorCodec.decodeComposite(encoded);
        assertNotNull(decoded);
        assertEquals(date.toInstant(), decoded.date().toInstant());
        assertEquals(481, decoded.id());
    }

    @Test
    void decodeCompositeSupportsLegacyIdOnlyCursor() {
        String legacy = CursorCodec.encode(481);

        CursorCodec.OperationCursor decoded = CursorCodec.decodeComposite(legacy);
        assertNotNull(decoded);
        assertNull(decoded.date());
        assertEquals(481, decoded.id());
    }
}

