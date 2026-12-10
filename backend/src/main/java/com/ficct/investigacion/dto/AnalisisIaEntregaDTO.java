package com.ficct.investigacion.dto;

import com.ficct.investigacion.model.AnalisisIaEntrega;
import java.time.LocalDateTime;

public record AnalisisIaEntregaDTO(
        Long entregaId,
        int archivoIndice,
        String nombreArchivo,
        double porcentajeIa,
        String proveedor,
        String versionModelo,
        LocalDateTime analizadoEn
) {
    public static AnalisisIaEntregaDTO from(AnalisisIaEntrega analisis) {
        return new AnalisisIaEntregaDTO(
                analisis.getEntrega().getId(), analisis.getArchivoIndice(),
                analisis.getNombreArchivo(), analisis.getPorcentajeIa().doubleValue(),
                analisis.getProveedor(), analisis.getVersionModelo(), analisis.getAnalizadoEn());
    }
}
