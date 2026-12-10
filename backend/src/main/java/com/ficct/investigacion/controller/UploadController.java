package com.ficct.investigacion.controller;

import com.ficct.investigacion.service.StorageService;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

import java.io.IOException;
import java.net.URLConnection;
import java.nio.charset.StandardCharsets;
import java.util.*;

@RestController
@RequestMapping("/api/uploads")
public class UploadController {

    private final StorageService storageService;

    public UploadController(StorageService storageService) {
        this.storageService = storageService;
    }

    /**
     * Subir imagen para convocatorias, áreas o perfil
     */
    @PostMapping("/imagen")
    public ResponseEntity<?> subirImagen(@RequestParam("file") MultipartFile file) {
        if (file == null || file.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Debe proporcionar un archivo de imagen válido."));
        }

        String originalFilename = StringUtils.cleanPath(Objects.requireNonNullElse(file.getOriginalFilename(), "imagen.jpg"));
        String extension = "";
        int dotIdx = originalFilename.lastIndexOf('.');
        if (dotIdx > 0) {
            extension = originalFilename.substring(dotIdx).toLowerCase();
        }

        List<String> extensionesValidas = Arrays.asList(".jpg", ".jpeg", ".png", ".webp", ".gif");
        if (!extensionesValidas.contains(extension)) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "Formato no permitido. Solo se aceptan imágenes JPG, PNG, WEBP o GIF."));
        }

        try {
            String baseName = originalFilename.replaceAll("[^a-zA-Z0-9._-]", "_");
            String uniqueName = UUID.randomUUID().toString().substring(0, 8) + "_" + baseName;
            String contentType = resolverContentType(uniqueName, file.getContentType());

            storageService.saveBytes("uploads/" + uniqueName, file.getBytes(), contentType);

            String fileDownloadUri = buildPublicUri(uniqueName);
            Map<String, Object> response = new HashMap<>();
            response.put("url", fileDownloadUri);
            response.put("relativePath", "/api/uploads/" + uniqueName);
            response.put("filename", uniqueName);
            response.put("size", file.getSize());
            response.put("storage", storageService.isS3Configured() ? "S3" : "LOCAL");

            return ResponseEntity.status(HttpStatus.CREATED).body(response);
        } catch (IOException e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Error al guardar el archivo: " + e.getMessage()));
        }
    }

    /**
     * Subir archivo o documento para entregas académicas, proyectos e investigaciones
     */
    @PostMapping("/documento")
    public ResponseEntity<?> subirDocumento(@RequestParam("file") MultipartFile file) {
        if (file == null || file.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Debe proporcionar un archivo válido."));
        }

        String originalFilename = StringUtils.cleanPath(Objects.requireNonNullElse(file.getOriginalFilename(), "entrega_documento.pdf"));
        String extension = "";
        int dotIdx = originalFilename.lastIndexOf('.');
        if (dotIdx > 0) {
            extension = originalFilename.substring(dotIdx).toLowerCase();
        }

        List<String> extensionesPeligrosas = Arrays.asList(
                ".exe", ".bat", ".cmd", ".sh", ".com", ".msi", ".vbs", ".js", ".jar", ".scr", ".pif"
        );
        if (extensionesPeligrosas.contains(extension)) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "Tipo de archivo peligroso no permitido (.exe, .bat, scripts)."));
        }

        try {
            String baseName = originalFilename.replaceAll("[^a-zA-Z0-9._-]", "_");
            String uniqueName = UUID.randomUUID().toString().substring(0, 8) + "_" + baseName;
            String contentType = resolverContentType(uniqueName, file.getContentType());

            storageService.saveBytes("uploads/" + uniqueName, file.getBytes(), contentType);

            String fileDownloadUri = buildPublicUri(uniqueName);
            Map<String, Object> response = new HashMap<>();
            response.put("url", fileDownloadUri);
            response.put("relativePath", "/api/uploads/" + uniqueName);
            response.put("filename", uniqueName);
            response.put("originalFilename", originalFilename);
            response.put("size", file.getSize());
            response.put("storage", storageService.isS3Configured() ? "S3" : "LOCAL");

            return ResponseEntity.status(HttpStatus.CREATED).body(response);
        } catch (IOException e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Error al guardar el archivo: " + e.getMessage()));
        }
    }

    /**
     * Servir la imagen o archivo subido públicamente (desde S3 cuando está habilitado, o disco local)
     */
    @GetMapping("/{filename:.+}")
    public ResponseEntity<Resource> obtenerArchivo(@PathVariable String filename,
                                                   @RequestParam(defaultValue = "false") boolean download,
                                                   @RequestParam(required = false) String nombre) {
        try {
            if (filename == null || filename.contains("..") || filename.contains("/") || filename.contains("\\")) {
                return ResponseEntity.badRequest().build();
            }

            byte[] bytes = storageService.readBytes("uploads/" + filename);
            if (bytes == null) {
                return ResponseEntity.notFound().build();
            }

            String contentType = resolverContentType(filename, null);
            String nombreDescarga = nombre == null || nombre.isBlank() ? filename :
                    StringUtils.cleanPath(nombre.replace('\\', '/')).replaceAll("^.*[/]", "");
            nombreDescarga = nombreDescarga.replaceAll("[\\r\\n]", "_");
            if (nombreDescarga.length() > 255) nombreDescarga = nombreDescarga.substring(nombreDescarga.length() - 255);
            if (nombreDescarga.isBlank() || nombreDescarga.equals(".") || nombreDescarga.equals("..")) {
                nombreDescarga = filename;
            }
            ContentDisposition disposicion = (download ? ContentDisposition.attachment() : ContentDisposition.inline())
                    .filename(download ? nombreDescarga : filename, StandardCharsets.UTF_8)
                    .build();
            return ResponseEntity.ok()
                    .contentType(MediaType.parseMediaType(contentType))
                    .header(HttpHeaders.CONTENT_DISPOSITION, disposicion.toString())
                    .body(new ByteArrayResource(bytes));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().build();
        } catch (IOException e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    private static String buildPublicUri(String uniqueName) {
        String uri = ServletUriComponentsBuilder.fromCurrentContextPath()
                .path("/api/uploads/")
                .path(uniqueName)
                .toUriString();
        if (uri.startsWith("http://") && !uri.contains("localhost") && !uri.contains("127.0.0.1")) {
            uri = "https://" + uri.substring("http://".length());
        }
        return uri;
    }

    private static String resolverContentType(String filename, String fallback) {
        String lower = filename.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".pdf")) return "application/pdf";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
        if (lower.endsWith(".doc")) return "application/msword";
        if (lower.endsWith(".csv")) return "text/csv";
        if (lower.endsWith(".txt")) return "text/plain";
        String guessed = URLConnection.guessContentTypeFromName(filename);
        if (guessed != null) return guessed;
        if (fallback != null && !fallback.isBlank()) return fallback;
        return "application/octet-stream";
    }
}
