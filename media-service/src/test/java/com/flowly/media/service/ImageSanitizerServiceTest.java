package com.flowly.media.service;

import com.flowly.media.config.MediaProperties;
import com.flowly.media.exception.BusinessValidationException;
import com.flowly.media.model.enums.MediaCategory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

@DisplayName("Тесты валидации и санитизации изображений (ImageSanitizerService)")
class ImageSanitizerServiceTest {

    private ImageSanitizerService sanitizer;

    @BeforeEach
    void setUp() {
        MediaProperties props = new MediaProperties(1024 * 1024, 512 * 1024, 400, 200, 24, 3_600_000L);
        sanitizer = new ImageSanitizerService(props);
    }

    private byte[] createPng(int width, int height) throws Exception {
        BufferedImage img = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "png", out);
        return out.toByteArray();
    }

    @Test
    @DisplayName("Уменьшает слишком большой PNG и возвращает валидный image/png")
    void sanitize_resizesLargePng() throws Exception {
        byte[] png = createPng(800, 400);
        MockMultipartFile file = new MockMultipartFile("file", "receipt.png", "image/png", png);

        ImageSanitizerService.SanitizedImage result = sanitizer.sanitize(file, MediaCategory.RECEIPT);
        BufferedImage decoded = ImageIO.read(new ByteArrayInputStream(result.bytes()));

        assertEquals("image/png", result.contentType());
        assertEquals("png", result.extension());
        assertTrue(decoded.getWidth() <= 400);
        assertTrue(decoded.getHeight() <= 200);
    }

    @Test
    @DisplayName("Отклоняет HTML/фейковый JPG по magic bytes")
    void sanitize_rejectsFakeImage() {
        byte[] html = "<script>alert(1)</script>".getBytes(StandardCharsets.UTF_8);
        MockMultipartFile file = new MockMultipartFile("file", "evil.jpg", "image/jpeg", html);

        assertThrows(BusinessValidationException.class, () -> sanitizer.sanitize(file, MediaCategory.RECEIPT));
    }

    @Test
    @DisplayName("Отклоняет файл, превышающий лимит размера категории")
    void sanitize_rejectsOversizedFile() {
        byte[] big = new byte[600 * 1024];
        MockMultipartFile file = new MockMultipartFile("file", "avatar.jpg", "image/jpeg", big);

        assertThrows(BusinessValidationException.class, () -> sanitizer.sanitize(file, MediaCategory.AVATAR));
    }
}

