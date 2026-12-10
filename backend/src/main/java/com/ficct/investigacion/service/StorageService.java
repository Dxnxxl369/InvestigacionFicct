package com.ficct.investigacion.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.S3Exception;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

/**
 * Servicio unificado de almacenamiento de archivos.
 * Cuando S3_ENABLED=true y las credenciales/bucket están configurados,
 * guarda, lee y elimina todos los archivos directamente en Amazon S3.
 * Si S3 no está habilitado, usa el directorio local configurado como respaldo.
 */
@Service
public class StorageService {

    @Value("${app.s3.enabled:false}")
    private boolean s3Enabled;

    @Value("${app.s3.bucket:}")
    private String s3Bucket;

    @Value("${app.s3.region:us-east-1}")
    private String s3Region;

    @Value("${app.s3.access-key:}")
    private String s3AccessKey;

    @Value("${app.s3.secret-key:}")
    private String s3SecretKey;

    @Value("${app.s3.public-base-url:}")
    private String s3PublicBaseUrl;

    @Value("${app.upload.dir:uploads}")
    private String uploadDir;

    private volatile S3Client s3Client;

    public StorageService() {
    }

    public StorageService(String uploadDir) {
        this.uploadDir = uploadDir;
        this.s3Enabled = false;
    }

    public boolean isS3Configured() {
        return s3Enabled
                && s3Bucket != null && !s3Bucket.isBlank()
                && s3AccessKey != null && !s3AccessKey.isBlank()
                && s3SecretKey != null && !s3SecretKey.isBlank();
    }

    public String getS3Bucket() {
        return s3Bucket;
    }

    public String getS3Region() {
        return s3Region;
    }

    public String getS3PublicBaseUrl() {
        if (s3PublicBaseUrl != null && !s3PublicBaseUrl.isBlank()) {
            return s3PublicBaseUrl.trim().replaceAll("/+$", "");
        }
        if (s3Bucket != null && !s3Bucket.isBlank()) {
            return "https://" + s3Bucket.trim() + ".s3." + s3Region + ".amazonaws.com";
        }
        return "";
    }

    private S3Client client() {
        S3Client current = s3Client;
        if (current != null) return current;
        synchronized (this) {
            if (s3Client == null) {
                String region = (s3Region == null || s3Region.isBlank()) ? "us-east-1" : s3Region.trim();
                s3Client = S3Client.builder()
                        .region(Region.of(region))
                        .credentialsProvider(StaticCredentialsProvider.create(
                                AwsBasicCredentials.create(s3AccessKey.trim(), s3SecretKey.trim())))
                        .build();
            }
            return s3Client;
        }
    }

    private Path localPath(String key) {
        String cleanKey = normalizarKey(key);
        Path base = Paths.get(uploadDir).toAbsolutePath().normalize();
        // Si la key empieza con "uploads/", mapear directo dentro de uploadDir para compatibilidad local
        String relative = cleanKey.startsWith("uploads/") ? cleanKey.substring("uploads/".length()) : cleanKey;
        Path target = base.resolve(relative).normalize();
        if (!target.startsWith(base)) {
            throw new IllegalArgumentException("Ruta de archivo inválida.");
        }
        return target;
    }

    private static String normalizarKey(String key) {
        if (key == null || key.isBlank()) throw new IllegalArgumentException("Clave de archivo vacía.");
        String clean = key.replace('\\', '/').replaceAll("^/+", "");
        if (clean.contains("..")) throw new IllegalArgumentException("Ruta de archivo inválida.");
        return clean;
    }

    public void saveBytes(String key, byte[] bytes, String contentType) throws IOException {
        String cleanKey = normalizarKey(key);
        if (isS3Configured()) {
            PutObjectRequest.Builder req = PutObjectRequest.builder()
                    .bucket(s3Bucket.trim())
                    .key(cleanKey);
            if (contentType != null && !contentType.isBlank()) {
                req.contentType(contentType);
            }
            client().putObject(req.build(), RequestBody.fromBytes(bytes));
            return;
        }
        Path target = localPath(cleanKey);
        Files.createDirectories(target.getParent());
        Files.write(target, bytes);
    }

    public byte[] readBytes(String key) throws IOException {
        String cleanKey = normalizarKey(key);
        if (isS3Configured()) {
            try {
                return client().getObjectAsBytes(GetObjectRequest.builder()
                        .bucket(s3Bucket.trim())
                        .key(cleanKey)
                        .build()).asByteArray();
            } catch (NoSuchKeyException ignored) {
                // Fallback a disco local por si hubiera archivos previos antes de activar S3
            } catch (S3Exception ex) {
                if (ex.statusCode() != 404) {
                    throw new IOException("Error al leer desde S3 (" + cleanKey + "): " + ex.getMessage(), ex);
                }
            }
        }
        Path local = localPath(cleanKey);
        if (!Files.isRegularFile(local)) {
            return null;
        }
        return Files.readAllBytes(local);
    }

    public void delete(String key) {
        if (key == null || key.isBlank()) return;
        String cleanKey;
        try {
            cleanKey = normalizarKey(key);
        } catch (IllegalArgumentException ignored) {
            return;
        }
        if (isS3Configured()) {
            try {
                client().deleteObject(DeleteObjectRequest.builder()
                        .bucket(s3Bucket.trim())
                        .key(cleanKey)
                        .build());
            } catch (Exception ignored) {
            }
        }
        try {
            Files.deleteIfExists(localPath(cleanKey));
        } catch (Exception ignored) {
        }
    }
}
