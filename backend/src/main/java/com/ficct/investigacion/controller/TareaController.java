package com.ficct.investigacion.controller;

import com.ficct.investigacion.dto.*;
import com.ficct.investigacion.exception.TareaConEntregasException;
import com.ficct.investigacion.service.TareaService;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class TareaController {

    private final TareaService tareaService;

    public TareaController(TareaService tareaService) {
        this.tareaService = tareaService;
    }

    @GetMapping("/convocatorias/{convocatoriaId}/tareas")
    public ResponseEntity<?> listarTareasPorConvocatoria(
            @PathVariable Long convocatoriaId,
            @AuthenticationPrincipal UserDetails userDetails
    ) {
        try {
            List<TareaDTO> tareas = tareaService.listarPorConvocatoria(convocatoriaId, userDetails.getUsername());
            return ResponseEntity.ok(tareas);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/convocatorias/{convocatoriaId}/tareas")
    public ResponseEntity<?> crearTareaEnConvocatoria(
            @PathVariable Long convocatoriaId,
            @Valid @RequestBody TareaRequest request,
            @AuthenticationPrincipal UserDetails userDetails
    ) {
        try {
            TareaDTO creada = tareaService.crearTarea(convocatoriaId, request, userDetails.getUsername());
            return ResponseEntity.ok(creada);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // Endpoint específico /tareas/mis-tareas ANTES de /tareas/{id} para evitar colisión de ruta
    @GetMapping("/tareas/mis-tareas")
    public ResponseEntity<?> getMisTareas(@AuthenticationPrincipal UserDetails userDetails) {
        try {
            List<TareaDTO> misTareas = tareaService.getMisTareas(userDetails.getUsername());
            return ResponseEntity.ok(misTareas);
        } catch (org.springframework.security.access.AccessDeniedException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/tareas/{id}")
    public ResponseEntity<?> obtenerTarea(@PathVariable Long id,
                                          @RequestParam(required = false) Long feriaPostulacionId,
                                          @AuthenticationPrincipal UserDetails userDetails) {
        try {
            TareaDTO tarea = tareaService.obtenerPorId(id, userDetails.getUsername(), feriaPostulacionId);
            return ResponseEntity.ok(tarea);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PutMapping("/tareas/{id}")
    public ResponseEntity<?> actualizarTarea(@PathVariable Long id,
                                            @Valid @RequestBody TareaRequest request,
                                            @AuthenticationPrincipal UserDetails userDetails) {
        try {
            TareaDTO actualizada = tareaService.actualizarTarea(id, request, userDetails.getUsername());
            return ResponseEntity.ok(actualizada);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @DeleteMapping("/tareas/{id}")
    public ResponseEntity<?> eliminarTarea(
            @PathVariable Long id,
            @RequestParam(defaultValue = "false") boolean forzar,
            @AuthenticationPrincipal UserDetails userDetails
    ) {
        try {
            tareaService.eliminarTarea(id, forzar, userDetails.getUsername());
            return ResponseEntity.ok(Map.of("message", "Tarea eliminada exitosamente."));
        } catch (TareaConEntregasException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "error", e.getMessage(),
                    "tieneEntregas", true,
                    "totalEntregas", e.getTotalEntregas()
            ));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PutMapping("/tareas/{id}/habilitar")
    public ResponseEntity<?> toggleHabilitar(@PathVariable Long id, @AuthenticationPrincipal UserDetails userDetails) {
        try {
            TareaDTO actualizada = tareaService.toggleHabilitada(id, userDetails.getUsername());
            return ResponseEntity.ok(actualizada);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PutMapping("/tareas/{id}/biblioteca")
    public ResponseEntity<?> togglePublicarEnBiblioteca(@PathVariable Long id, @AuthenticationPrincipal UserDetails userDetails) {
        try {
            TareaDTO actualizada = tareaService.togglePublicarEnBiblioteca(id, userDetails.getUsername());
            return ResponseEntity.ok(actualizada);
        } catch (org.springframework.security.access.AccessDeniedException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PutMapping("/tareas/{id}/portada-biblioteca")
    public ResponseEntity<?> togglePortadaBiblioteca(@PathVariable Long id, @AuthenticationPrincipal UserDetails userDetails) {
        try {
            TareaDTO actualizada = tareaService.togglePortadaBiblioteca(id, userDetails.getUsername());
            return ResponseEntity.ok(actualizada);
        } catch (org.springframework.security.access.AccessDeniedException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/tareas/{id}/entregar")
    public ResponseEntity<?> entregarTarea(@PathVariable Long id,
                                          @RequestBody EntregaRequest request,
                                          @AuthenticationPrincipal UserDetails userDetails) {
        try {
            EntregaTareaDTO entrega = tareaService.entregarTarea(id, request, userDetails.getUsername());
            return ResponseEntity.ok(entrega);
        } catch (org.springframework.security.access.AccessDeniedException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/tareas/{id}/entregas")
    public ResponseEntity<?> listarEntregas(@PathVariable Long id, @AuthenticationPrincipal UserDetails userDetails) {
        try {
            List<EntregaTareaDTO> entregas = tareaService.listarEntregasPorTarea(id, userDetails.getUsername());
            return ResponseEntity.ok(entregas);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/entregas/{entregaId}/calificar")
    public ResponseEntity<?> calificarEntrega(@PathVariable Long entregaId,
                                             @Valid @RequestBody CalificarEntregaRequest request,
                                             @AuthenticationPrincipal UserDetails userDetails) {
        try {
            EntregaTareaDTO evaluada = tareaService.calificarEntrega(entregaId, request, userDetails.getUsername());
            return ResponseEntity.ok(evaluada);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // ==========================================
    // MEJORAS: SEGUIMIENTO, HISTORIAL, EXPORTACIÓN Y LOTE
    // ==========================================

    @GetMapping("/tareas/{id}/seguimiento")
    public ResponseEntity<?> getSeguimiento(@PathVariable Long id, @AuthenticationPrincipal UserDetails userDetails) {
        try {
            MejorasDTOs.SeguimientoTarea seguimiento = tareaService.getSeguimiento(id, userDetails.getUsername());
            return ResponseEntity.ok(seguimiento);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/tareas/{id}/pendientes")
    public ResponseEntity<?> getPendientes(@PathVariable Long id, @AuthenticationPrincipal UserDetails userDetails) {
        try {
            return ResponseEntity.ok(tareaService.getPendientes(id, userDetails.getUsername()));
        } catch (org.springframework.security.access.AccessDeniedException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/entregas/{entregaId}/historial")
    public ResponseEntity<?> getHistorial(@PathVariable Long entregaId, @AuthenticationPrincipal UserDetails userDetails) {
        try {
            List<MejorasDTOs.VersionDTO> historial = tareaService.getHistorial(entregaId, userDetails.getUsername());
            return ResponseEntity.ok(historial);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/tareas/{id}/export-notas")
    public ResponseEntity<?> exportNotasTarea(@PathVariable Long id, @AuthenticationPrincipal UserDetails userDetails) {
        try {
            String csv = tareaService.exportNotasTarea(id, userDetails.getUsername());
            byte[] bytes = csv.getBytes(StandardCharsets.UTF_8);
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"notas-tarea-" + id + ".csv\"")
                    .contentType(MediaType.parseMediaType("text/csv; charset=UTF-8"))
                    .body(bytes);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/convocatorias/{id}/export-notas")
    public ResponseEntity<?> exportNotasConvocatoria(@PathVariable Long id, @AuthenticationPrincipal UserDetails userDetails) {
        try {
            String csv = tareaService.exportNotasConvocatoria(id, userDetails.getUsername());
            byte[] bytes = csv.getBytes(StandardCharsets.UTF_8);
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"notas-convocatoria-" + id + ".csv\"")
                    .contentType(MediaType.parseMediaType("text/csv; charset=UTF-8"))
                    .body(bytes);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/convocatorias/{id}/participantes/responder-lote")
    public ResponseEntity<?> responderLote(
            @PathVariable Long id,
            @RequestBody MejorasDTOs.ResponderLoteRequest request,
            @AuthenticationPrincipal UserDetails userDetails
    ) {
        try {
            MejorasDTOs.ResultadoLote resultado = tareaService.responderLote(id, request, userDetails.getUsername());
            return ResponseEntity.ok(resultado);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }
}
