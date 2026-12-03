package com.ficct.investigacion.service;

import java.math.BigDecimal;

public interface AiTextDetector {
    record Resultado(BigDecimal porcentajeIa, String proveedor, String versionModelo, int palabrasAnalizadas) {}
    Resultado analizar(String texto);
}
