package com.ficct.investigacion.controller;

import com.ficct.investigacion.dto.AnalisisIaEntregaDTO;
import com.ficct.investigacion.service.AnalisisIaEntregaService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/entregas/{entregaId}/analisis-ia")
public class AnalisisIaEntregaController {
    private final AnalisisIaEntregaService service;

    public AnalisisIaEntregaController(AnalisisIaEntregaService service) {
        this.service = service;
    }

    @GetMapping
    public List<AnalisisIaEntregaDTO> listar(@PathVariable Long entregaId,
                                              @AuthenticationPrincipal UserDetails usuario) {
        return service.listar(entregaId, usuario.getUsername());
    }

    @PostMapping("/{archivoIndice}")
    public AnalisisIaEntregaDTO analizar(@PathVariable Long entregaId,
                                         @PathVariable int archivoIndice,
                                         @AuthenticationPrincipal UserDetails usuario) {
        return service.analizar(entregaId, archivoIndice, usuario.getUsername());
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<Map<String, String>> accesoDenegado(AccessDeniedException error) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", error.getMessage()));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, String>> solicitudInvalida(IllegalArgumentException error) {
        return ResponseEntity.badRequest().body(Map.of("error", error.getMessage()));
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, String>> servicioExterno(ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode()).body(Map.of("error", error.getReason()));
    }
}
