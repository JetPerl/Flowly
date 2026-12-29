package com.flowly.media.service;

import com.flowly.media.config.MediaProperties;
import com.flowly.media.exception.BusinessValidationException;
import com.flowly.media.model.enums.MediaCategory;
import com.flowly.media.storage.AwsSigV4Signer;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.ImageIO;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * Проверяет размер и magic bytes изображений, пропорционально уменьшает слишком большие фото
 * и перекодирует JPEG/PNG через {@link ImageIO}, чтобы удалить EXIF/GPS-метаданные.
 */
@Service
@RequiredArgsConstructor
public class ImageSanitizerService {

    private final MediaProperties props;

    public SanitizedImage sanitize(MultipartFile file, MediaCategory category) {
        if (file == null || file.isEmpty()) {
            throw new BusinessValidationException("Файл изображения не может быть пустым");
        }

        long maxBytes = category == MediaCategory.AVATAR ? props.maxAvatarBytes() : props.maxReceiptBytes();
        if (file.getSize() > maxBytes) {
            long maxMb = Math.max(1, maxBytes / (1024L * 1024L));
            throw new BusinessValidationException("Размер файла не должен превышать " + maxMb + " МБ");
        }

        byte[] raw;
        try {
            raw = file.getBytes();
        } catch (IOException ex) {
            throw new BusinessValidationException("Не удалось прочитать загруженный файл");
        }

        DetectedFormat format = detectFormat(raw);
        if (format == null) {
            throw new BusinessValidationException("Поддерживаются только изображения JPG, PNG или WEBP");
        }

        if (format == DetectedFormat.WEBP) {
            return new SanitizedImage(raw, "image/webp", "webp", AwsSigV4Signer.sha256Hex(raw));
        }

        int maxDim = category == MediaCategory.AVATAR ? props.maxAvatarDimension() : props.maxReceiptDimension();
        byte[] sanitized = reencodeImage(raw, format, maxDim);
        return new SanitizedImage(sanitized, format.contentType, format.extension, AwsSigV4Signer.sha256Hex(sanitized));
    }

    private byte[] reencodeImage(byte[] raw, DetectedFormat format, int maxDimension) {
        BufferedImage source;
        try {
            source = ImageIO.read(new ByteArrayInputStream(raw));
        } catch (IOException ex) {
            throw new BusinessValidationException("Повреждённое изображение");
        }
        if (source == null || source.getWidth() <= 0 || source.getHeight() <= 0) {
            throw new BusinessValidationException("Не удалось декодировать изображение");
        }

        BufferedImage target = resizeIfNeeded(source, maxDimension, format == DetectedFormat.PNG);
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            boolean written = ImageIO.write(target, format.imageIoFormat, out);
            if (!written) {
                throw new BusinessValidationException("Не удалось обработать изображение");
            }
            return out.toByteArray();
        } catch (IOException ex) {
            throw new BusinessValidationException("Ошибка при сохранении обработанного изображения");
        }
    }

    private BufferedImage resizeIfNeeded(BufferedImage source, int maxDimension, boolean preserveAlpha) {
        int width = source.getWidth();
        int height = source.getHeight();
        int targetWidth = width;
        int targetHeight = height;

        if (width > maxDimension || height > maxDimension) {
            double scale = Math.min((double) maxDimension / width, (double) maxDimension / height);
            targetWidth = Math.max(1, (int) Math.round(width * scale));
            targetHeight = Math.max(1, (int) Math.round(height * scale));
        }

        int imageType = preserveAlpha ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB;
        BufferedImage output = new BufferedImage(targetWidth, targetHeight, imageType);
        Graphics2D g = output.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            g.drawImage(source, 0, 0, targetWidth, targetHeight, null);
        } finally {
            g.dispose();
        }
        return output;
    }

    private DetectedFormat detectFormat(byte[] bytes) {
        if (bytes.length >= 3
                && (bytes[0] & 0xFF) == 0xFF
                && (bytes[1] & 0xFF) == 0xD8
                && (bytes[2] & 0xFF) == 0xFF) {
            return DetectedFormat.JPEG;
        }
        if (bytes.length >= 8
                && (bytes[0] & 0xFF) == 0x89
                && bytes[1] == 0x50
                && bytes[2] == 0x4E
                && bytes[3] == 0x47
                && bytes[4] == 0x0D
                && bytes[5] == 0x0A
                && bytes[6] == 0x1A
                && bytes[7] == 0x0A) {
            return DetectedFormat.PNG;
        }
        if (bytes.length >= 12) {
            String riff = new String(Arrays.copyOfRange(bytes, 0, 4), StandardCharsets.US_ASCII);
            String webp = new String(Arrays.copyOfRange(bytes, 8, 12), StandardCharsets.US_ASCII);
            if ("RIFF".equals(riff) && "WEBP".equals(webp)) {
                return DetectedFormat.WEBP;
            }
        }
        return null;
    }

    private enum DetectedFormat {
        JPEG("image/jpeg", "jpg", "jpg"),
        PNG("image/png", "png", "png"),
        WEBP("image/webp", "webp", "webp");

        final String contentType;
        final String extension;
        final String imageIoFormat;

        DetectedFormat(String contentType, String extension, String imageIoFormat) {
            this.contentType = contentType;
            this.extension = extension;
            this.imageIoFormat = imageIoFormat;
        }
    }

    public record SanitizedImage(
            byte[] bytes,
            String contentType,
            String extension,
            String sha256
    ) {
    }
}

