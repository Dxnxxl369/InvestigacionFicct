package com.ficct.investigacion.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.*;

class CopyleaksAiTextDetectorTest {
    @Test
    void convierteLaFraccionDePalabrasMarcadasAPorcentaje() {
        var detector = new CopyleaksAiTextDetector("email@example.com", "clave", new ObjectMapper());
        var resultado = detector.interpretarResultado("""
                {"summary":{"ai":0.7426},"modelVersion":"v11.0","scannedDocument":{"totalWords":73,"totalExcluded":3}}
                """);
        assertEquals(74.3, resultado.porcentajeIa().doubleValue());
        assertEquals("v11.0", resultado.versionModelo());
        assertEquals(70, resultado.palabrasAnalizadas());
    }

    @Test
    void noDevuelveUnPorcentajeInventadoSinCredenciales() {
        var detector = new CopyleaksAiTextDetector("", "", new ObjectMapper());
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> detector.analizar("Texto de prueba"));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, error.getStatusCode());
    }
}
