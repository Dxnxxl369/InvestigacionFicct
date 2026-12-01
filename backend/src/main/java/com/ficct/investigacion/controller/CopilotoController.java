package com.ficct.investigacion.controller;

import com.ficct.investigacion.ai.harness.CopilotoConfirmacionService;
import com.ficct.investigacion.dto.CopilotoDTO;
import com.ficct.investigacion.service.CopilotoService;
import com.ficct.investigacion.service.LlmGatewayService;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.Map;

@RestController
@RequestMapping("/api/copiloto")
public class CopilotoController {

    private final CopilotoService copilotoService;
    private final CopilotoConfirmacionService confirmacionService;
    private final LlmGatewayService llmGatewayService;

    public CopilotoController(CopilotoService copilotoService,
                              CopilotoConfirmacionService confirmacionService,
                              LlmGatewayService llmGatewayService) {
        this.copilotoService = copilotoService;
        this.confirmacionService = confirmacionService;
        this.llmGatewayService = llmGatewayService;
    }

    @PostMapping("/chat")
    public ResponseEntity<CopilotoDTO.CopilotoResponse> chat(
            @RequestBody CopilotoDTO.CopilotoRequest request,
            @AuthenticationPrincipal UserDetails userDetails) {
        return ResponseEntity.ok(copilotoService.procesarMensaje(request, userDetails.getUsername()));
    }

    @PostMapping("/confirmar")
    public ResponseEntity<CopilotoDTO.CopilotoResponse> confirmarAccion(
            @RequestBody CopilotoDTO.ConfirmarAccionRequest request,
            @AuthenticationPrincipal UserDetails userDetails) {
        return ResponseEntity.ok(confirmacionService.ejecutarConfirmacion(request, userDetails.getUsername()));
    }

    @PostMapping(value = "/transcribir", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> transcribirAudio(@RequestParam("audio") MultipartFile audio) {
        try {
            String texto = llmGatewayService.transcribeAudio(audio);
            return ResponseEntity.ok(Map.of("texto", texto));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage() != null ? e.getMessage() : "No se pudo transcribir el audio."));
        }
    }
}
