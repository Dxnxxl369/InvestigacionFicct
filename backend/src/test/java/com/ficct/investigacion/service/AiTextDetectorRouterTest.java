package com.ficct.investigacion.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.assertEquals;

class AiTextDetectorRouterTest {
    @Test
    void prefiereSaplingSiAmbosProveedoresEstanConfigurados() {
        var mapper = new ObjectMapper();
        var sapling = new SaplingAiTextDetector("sapling-clave", mapper) {
            @Override
            public Resultado analizar(String texto) {
                return new Resultado(BigDecimal.TEN, "Sapling", "v1", 5);
            }
        };
        var copyleaks = new CopyleaksAiTextDetector("correo@example.com", "clave", mapper) {
            @Override
            public Resultado analizar(String texto) {
                throw new AssertionError("No debe llamar a Copyleaks");
            }
        };
        var router = new AiTextDetectorRouter(sapling, copyleaks);
        assertEquals("Sapling", router.analizar("texto de prueba").proveedor());
    }
}
