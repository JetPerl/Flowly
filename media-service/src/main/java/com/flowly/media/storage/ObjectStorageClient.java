package com.flowly.media.storage;

import java.util.Optional;

public interface ObjectStorageClient {

    void ensureBucketExists();

    void putObject(String key, byte[] content, String contentType);

    Optional<byte[]> getObject(String key);

    void deleteObject(String key);
}

