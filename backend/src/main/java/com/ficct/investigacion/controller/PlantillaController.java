package com.ficct.investigacion.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ficct.investigacion.model.Rol;
import com.ficct.investigacion.model.TipoConvocatoria;
import com.ficct.investigacion.model.User;
import com.ficct.investigacion.repository.UserRepository;
import com.ficct.investigacion.service.LlmGatewayService;
import com.ficct.investigacion.service.PlantillaService;
import com.ficct.investigacion.service.PlantillaService.AsignacionDatos;
import com.ficct.investigacion.service.PlantillaService.PlantillaDatos;
import com.ficct.investigacion.service.RolPermisoService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/plantillas")
@PreAuthorize("isAuthenticated()")
public class PlantillaController {
    private final PlantillaService service;
    private final RolPermisoService rolPermisoService;
    private final UserRepository userRepository;
    private final LlmGatewayService llmGatewayService;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public PlantillaController(PlantillaService service,
                               RolPermisoService rolPermisoService,
                               UserRepository userRepository,
                               LlmGatewayService llmGatewayService) {
        this.service = service;
        this.rolPermisoService = rolPermisoService;
        this.userRepository = userRepository;
        this.llmGatewayService = llmGatewayService;
    }

    private User usuario(UserDetails ud) {
        return userRepository.findByEmail(ud.getUsername())
                .orElseThrow(() -> new AccessDeniedException("Usuario no autenticado."));
    }

    private void exigirVer(UserDetails ud) {
        User u = usuario(ud);
        if (u.getRol() == Rol.ADMIN) return;
        if (!rolPermisoService.puedeVer(u.getRol(), "PLANTILLAS")) {
            throw new AccessDeniedException("No tienes permiso para ver el módulo de Plantillas.");
        }
    }

    private void exigirEditar(UserDetails ud) {
        User u = usuario(ud);
        if (u.getRol() == Rol.ADMIN) return;
        if (!rolPermisoService.puedeEditar(u.getRol(), "PLANTILLAS")) {
            throw new AccessDeniedException("No tienes permiso para editar el módulo de Plantillas.");
        }
    }

    @GetMapping
    public ResponseEntity<?> listar(@AuthenticationPrincipal UserDetails ud) {
        exigirVer(ud);
        return ResponseEntity.ok(service.listar());
    }

    @GetMapping("/tipos")
    public ResponseEntity<?> tipos(@AuthenticationPrincipal UserDetails ud) {
        exigirVer(ud);
        return ResponseEntity.ok(service.configuracionTipos());
    }

    @PostMapping
    public ResponseEntity<?> crear(@RequestBody PlantillaDatos datos, @AuthenticationPrincipal UserDetails ud) {
        exigirEditar(ud);
        return ResponseEntity.status(HttpStatus.CREATED).body(service.crear(datos));
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> actualizar(@PathVariable Long id, @RequestBody PlantillaDatos datos,
                                        @AuthenticationPrincipal UserDetails ud) {
        exigirEditar(ud);
        return ResponseEntity.ok(service.actualizar(id, datos));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> eliminar(@PathVariable Long id, @AuthenticationPrincipal UserDetails ud) {
        exigirEditar(ud);
        service.eliminar(id);
        return ResponseEntity.ok(Map.of("message", "Plantilla eliminada."));
    }

    @PutMapping("/tipos/{tipo}")
    public ResponseEntity<?> configurarTipo(@PathVariable TipoConvocatoria tipo,
                                            @RequestBody AsignacionDatos datos,
                                            @AuthenticationPrincipal UserDetails ud) {
        exigirEditar(ud);
        return ResponseEntity.ok(service.configurarTipo(tipo, datos));
    }

    @PostMapping("/studio-prompt")
    public ResponseEntity<?> generarConPrompt(@RequestBody Map<String, Object> body,
                                              @AuthenticationPrincipal UserDetails ud) {
        exigirEditar(ud);
        String prompt = String.valueOf(body.getOrDefault("prompt", "")).trim();
        if (prompt.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Describe la plantilla o cambio que deseas realizar."));
        }
        if (!llmGatewayService.hasAnyProviderConfigured()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("error", "El motor de IA no está configurado en el servidor."));
        }

        try {
            Object actualObj = body.get("plantillaActual");
            String actualJson = actualObj != null ? objectMapper.writeValueAsString(actualObj) : "null";

            String systemPrompt = """
                    Eres el arquitecto de Plantillas Studio de FICCT.
                    Devuelve ÚNICAMENTE un JSON válido (sin markdown, sin ```json, sin explicaciones extra) con esta estructura exacta:
                    {
                      "modo": "CREACION",
                      "tituloEditado": false,
                      "indicesEditados": [],
                      "titulo": "Nombre de la plantilla",
                      "descripcion": "Breve descripción opcional",
                      "actividades": [
                        {
                          "titulo": "Nombre de la tarea",
                          "descripcion": "",
                          "tiposArchivosPermitidos": ".png, .jpg, .jpeg, .webp",
                          "tamanoMaximoMb": 15,
                          "puntajeMaximo": 100,
                          "visibleJurados": false,
                          "entregaGrupal": false,
                          "fechaHabilitacion": null,
                          "fechaEntrega": null,
                          "fechaLimite": null
                        }
                      ]
                    }

                    REGLAS ESTRICTAS:
                    1. Si `plantillaActual` no es null y el usuario pide editarla (ej. "la tarea 4 debe ser de tipo pdf", "la primera y última tarea...", "cambia el título de la plantilla", "agrega una tarea después de Banner"):
                       - Pon `"modo": "EDICION"`.
                       - Conserva TODAS las demás tareas de `plantillaActual` intactas.
                       - En `"indicesEditados"`, pon SOLO los índices base-0 de las tareas modificadas o recién insertadas (ej. tarea 4 -> `[3]`, primera y quinta -> `[0, 4]`).
                       - Pon `"tituloEditado": true` SOLO si se cambió el título de la plantilla.
                    2. Si `plantillaActual` es null o el usuario pide explícitamente crear una plantilla nueva/otra: pon `"modo": "CREACION"`.
                    3. Formatos permitidos (`tiposArchivosPermitidos`):
                       - Si pide una extensión específica ("solo .png", "solo .pdf", "solo .docx"), coloca ÚNICAMENTE esa extensión.
                       - Si pide "foto" o "imagen" o "tipo foto" sin restringir a una extensión -> ".png, .jpg, .jpeg, .webp"
                       - Si pide "word" -> ".docx"
                       - Si pide "documento" o "pdf o word" (sin restringir a uno) -> ".pdf, .docx"
                    4. NUNCA inventes fechas ni horas: si el usuario no especifica fechas exactas, deja `fechaHabilitacion`, `fechaEntrega` y `fechaLimite` en null.
                    5. Analiza toda la instrucción completa aunque esté desordenada; no agregues ni quites tareas de las solicitadas y respeta el `titulo` pedido para el módulo y cada tarea.
                    """;

            String userMsg = "plantillaActual=" + actualJson + "\nInstrucción del usuario: " + prompt;
            JsonNode llmResp = llmGatewayService.chatCompletions(Map.of(
                    "messages", List.of(
                            Map.of("role", "system", "content", systemPrompt),
                            Map.of("role", "user", "content", userMsg)
                    ),
                    "temperature", 0.15,
                    "max_tokens", 2000
            ));

            String raw = llmResp.path("choices").path(0).path("message").path("content").asText("")
                    .replaceAll("(?s)<think>.*?</think>", "")
                    .replaceAll("(?s)^```json\\s*", "")
                    .replaceAll("(?s)^```\\s*", "")
                    .replaceAll("(?s)```\\s*$", "")
                    .trim();

            JsonNode parsed = objectMapper.readTree(raw);
            if (parsed.has("plantilla") && parsed.get("plantilla").isObject()) {
                parsed = parsed.get("plantilla");
            }
            return ResponseEntity.ok(parsed);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "No pude interpretar la plantilla: " + e.getMessage()));
        }
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<?> error(IllegalArgumentException ex) {
        return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<?> denegado(AccessDeniedException ex) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", ex.getMessage()));
    }
}
