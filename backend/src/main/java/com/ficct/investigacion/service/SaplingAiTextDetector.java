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
import java.util.Map;

@Service
public class SaplingAiTextDetector implements AiTextDetector {
    private static final URI DETECTOR_URL = URI.create("https://api.sapling.ai/api/v1/aidetect");

    private final String apiKey;
    private final ObjectMapper mapper;
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10)).build();

    public SaplingAiTextDetector(@Value("${app.sapling.api-key:}") String apiKey, ObjectMapper mapper) {
        this.apiKey = apiKey;
        this.mapper = mapper;
    }

    boolean isConfigurado() {
        return apiKey != null && !apiKey.isBlank();
    }

    @Override
    public Resultado analizar(String texto) {
        if (!isConfigurado()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Detección de IA no configurada. Se requiere SAPLING_API_KEY.");
        }
        try {
            String payload = mapper.writeValueAsString(Map.of("text", texto, "zero_retention", true));
            HttpRequest request = HttpRequest.newBuilder(DETECTOR_URL)
                    .timeout(Duration.ofSeconds(120))
                    .header("Authorization", "Bearer " + apiKey)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(payload))
                    .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 429) {
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                        "Se agotó el cupo gratuito diario o mensual de Sapling. Intenta más tarde.");
            }
            if (response.statusCode() == 402) {
                throw new ResponseStatusException(HttpStatus.PAYMENT_REQUIRED,
                        "La prueba gratuita de Sapling terminó o su cuenta no tiene saldo.");
            }
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                        "Sapling no pudo analizar el documento (HTTP " + response.statusCode() + ").");
            }
            return interpretarResultado(response.body(), texto);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Se interrumpió la comunicación con Sapling.", e);
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "No se pudo conectar con Sapling.", e);
        }
    }

    Resultado interpretarResultado(String body, String texto) {
        try {
            JsonNode data = mapper.readTree(body);
            JsonNode fraccionNode = data.path("ai_fraction");
            if (!fraccionNode.isNumber()) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                        "Sapling no informó qué proporción del texto fue clasificada como IA.");
            }
            double fraccion = fraccionNode.asDouble();
            if (!Double.isFinite(fraccion) || fraccion < 0 || fraccion > 1) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                        "Sapling devolvió un porcentaje inválido.");
            }
            int palabras = texto.isBlank() ? 0 : texto.trim().split("\\s+").length;
            if (palabras == 0) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                        "No hay palabras analizables en el documento.");
            }
            BigDecimal porcentaje = BigDecimal.valueOf(fraccion * 100).setScale(1, RoundingMode.HALF_UP);
            return new Resultado(porcentaje, "Sapling", data.path("version").asText(""), palabras);
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "No se pudo interpretar el resultado de Sapling.", e);
        }
    }
}
