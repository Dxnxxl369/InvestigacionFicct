package com.ficct.investigacion.service;

import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
@Primary
public class AiTextDetectorRouter implements AiTextDetector {
    private final SaplingAiTextDetector sapling;
    private final CopyleaksAiTextDetector copyleaks;

    public AiTextDetectorRouter(SaplingAiTextDetector sapling, CopyleaksAiTextDetector copyleaks) {
        this.sapling = sapling;
        this.copyleaks = copyleaks;
    }

    @Override
    public Resultado analizar(String texto) {
        if (sapling.isConfigurado()) return sapling.analizar(texto);
        if (copyleaks.isConfigurado()) return copyleaks.analizar(texto);
        throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                "Detección de IA no configurada. Se requiere SAPLING_API_KEY o las credenciales de Copyleaks.");
    }
}
