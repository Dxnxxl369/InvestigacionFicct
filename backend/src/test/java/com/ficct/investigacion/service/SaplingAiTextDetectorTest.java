package com.ficct.investigacion.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.*;

class SaplingAiTextDetectorTest {
    private final SaplingAiTextDetector detector = new SaplingAiTextDetector("clave-de-prueba", new ObjectMapper());

    @Test
    void usaFraccionDeTextoClasificadoEnLugarDeConfianzaGlobal() {
        var resultado = detector.interpretarResultado("""
                {"score":0.91,"ai_fraction":0.375,"version":"20260820"}
                """, "uno dos tres cuatro");
        assertEquals(37.5, resultado.porcentajeIa().doubleValue());
        assertEquals(4, resultado.palabrasAnalizadas());
        assertEquals("Sapling", resultado.proveedor());
    }

    @Test
    void noInventaPorcentajeSiNoHayFraccion() {
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> detector.interpretarResultado("{\"score\":0.91,\"ai_fraction\":null}", "uno dos"));
        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
    }
}
