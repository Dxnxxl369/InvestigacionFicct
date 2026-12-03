package com.ficct.investigacion.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@Service
public class CopyleaksAiTextDetector implements AiTextDetector {
    private static final URI LOGIN_URL = URI.create("https://id.copyleaks.com/v3/account/login/api");
    private static final String SCAN_URL = "https://api.copyleaks.com/v2/writer-detector/%s/check";

    private final String email;
    private final String apiKey;
    private final ObjectMapper mapper;
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10)).build();

    private volatile String accessToken;
    private volatile Instant tokenVigenteHasta = Instant.EPOCH;

    public CopyleaksAiTextDetector(@Value("${app.copyleaks.email:}") String email,
                                  @Value("${app.copyleaks.api-key:}") String apiKey,
                                  ObjectMapper mapper) {
        this.email = email;
        this.apiKey = apiKey;
        this.mapper = mapper;
    }

    boolean isConfigurado() {
        return email != null && !email.isBlank() && apiKey != null && !apiKey.isBlank();
    }

    @Override
    public Resultado analizar(String texto) {
        if (!isConfigurado()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Detección de IA no configurada. Se requieren COPYLEAKS_EMAIL y COPYLEAKS_API_KEY.");
        }

        String scanId = UUID.randomUUID().toString();
        String payload = json(Map.of("text", texto));
        HttpResponse<String> response = solicitarAnalisis(scanId, payload, obtenerToken());
        if (response.statusCode() == 401) {
            invalidarToken();
            response = solicitarAnalisis(scanId, payload, obtenerToken());
        }
        if (response.statusCode() == 429) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "El servicio de detección alcanzó su límite de solicitudes. Intenta más tarde.");
        }
        if (response.statusCode() == 402) {
            throw new ResponseStatusException(HttpStatus.PAYMENT_REQUIRED,
                    "La cuenta de Copyleaks no tiene créditos suficientes para analizar este documento.");
        }
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "El servicio de detección no pudo analizar el documento (HTTP " + response.statusCode() + ").");
        }

        return interpretarResultado(response.body());
    }

    Resultado interpretarResultado(String body) {
        try {
            JsonNode data = mapper.readTree(body);
            double fraccion = data.path("summary").path("ai").asDouble(Double.NaN);
            if (!Double.isFinite(fraccion) || fraccion < 0 || fraccion > 1) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                        "El servicio de detección devolvió un resultado inválido.");
            }
            BigDecimal porcentaje = BigDecimal.valueOf(fraccion * 100).setScale(1, RoundingMode.HALF_UP);
            int palabras = data.path("scannedDocument").path("totalWords").asInt(0)
                    - data.path("scannedDocument").path("totalExcluded").asInt(0);
            if (palabras <= 0) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                        "El servicio de detección no informó cuántas palabras analizó.");
            }
            return new Resultado(porcentaje, "Copyleaks", data.path("modelVersion").asText(""), palabras);
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "No se pudo interpretar el resultado del servicio de detección.", e);
        }
    }

    private HttpResponse<String> solicitarAnalisis(String scanId, String payload, String token) {
        HttpRequest request = HttpRequest.newBuilder(URI.create(SCAN_URL.formatted(scanId)))
                .timeout(Duration.ofSeconds(90))
                .header("Authorization", "Bearer " + token)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(payload))
                .build();
        return enviar(request);
    }

    private String obtenerToken() {
        if (accessToken != null && Instant.now().isBefore(tokenVigenteHasta)) return accessToken;
        synchronized (this) {
            if (accessToken != null && Instant.now().isBefore(tokenVigenteHasta)) return accessToken;
            HttpRequest request = HttpRequest.newBuilder(LOGIN_URL)
                    .timeout(Duration.ofSeconds(30))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json(Map.of("email", email, "key", apiKey))))
                    .build();
            HttpResponse<String> response = enviar(request);
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                        "No se pudo autenticar el servicio de detección (HTTP " + response.statusCode() + ").");
            }
            try {
                String token = mapper.readTree(response.body()).path("access_token").asText();
                if (token.isBlank()) throw new IOException("Token ausente");
                accessToken = token;
                // Copyleaks indica 48 horas de vigencia; se renueva con margen.
                tokenVigenteHasta = Instant.now().plus(Duration.ofHours(24));
                return token;
            } catch (IOException e) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                        "El servicio de detección devolvió una autenticación inválida.", e);
            }
        }
    }

    private void invalidarToken() {
        synchronized (this) {
            accessToken = null;
            tokenVigenteHasta = Instant.EPOCH;
        }
    }

    private HttpResponse<String> enviar(HttpRequest request) {
        try {
            return httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Se interrumpió la comunicación con el servicio de detección.", e);
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "No se pudo conectar con el servicio de detección.", e);
        }
    }

    private String json(Map<String, String> value) {
        try {
            return mapper.writeValueAsString(value);
        } catch (IOException e) {
            throw new IllegalStateException("No se pudo preparar la solicitud de detección.", e);
        }
    }
}
