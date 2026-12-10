package com.ficct.investigacion.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ficct.investigacion.ai.harness.CopilotoPromptBuilder;
import com.ficct.investigacion.ai.tools.CopilotoToolExecutor;
import com.ficct.investigacion.ai.tools.CopilotoToolRegistry;
import com.ficct.investigacion.dto.CopilotoDTO.*;
import com.ficct.investigacion.model.User;
import com.ficct.investigacion.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.HttpStatusCodeException;

import java.util.*;

@Service
public class CopilotoService {

    private static final Logger log = LoggerFactory.getLogger(CopilotoService.class);
    private static final int MAX_ITERACIONES = 4;
    private static final List<String> RAMAS_VALIDAS = List.of(
            "AULAS_TAREAS", "PLANTILLAS", "CONVOCATORIAS", "GRUPOS_INSCRIPCIONES",
            "JURADOS_REPORTES", "BIBLIOTECA_USUARIOS_CHARLA", "CHARLA"
    );

    private final UserRepository userRepository;
    private final LlmGatewayService llmGatewayService;
    private final CopilotoPromptBuilder promptBuilder;
    private final CopilotoToolRegistry toolRegistry;
    private final CopilotoToolExecutor toolExecutor;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public CopilotoService(UserRepository userRepository,
                           LlmGatewayService llmGatewayService,
                           CopilotoPromptBuilder promptBuilder,
                           CopilotoToolRegistry toolRegistry,
                           CopilotoToolExecutor toolExecutor) {
        this.userRepository = userRepository;
        this.llmGatewayService = llmGatewayService;
        this.promptBuilder = promptBuilder;
        this.toolRegistry = toolRegistry;
        this.toolExecutor = toolExecutor;
    }

    @Transactional
    public CopilotoResponse procesarMensaje(CopilotoRequest request, String userEmail) {
        User user = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new UsernameNotFoundException("Usuario no encontrado"));

        CopilotoResponse response = new CopilotoResponse();

        if (!llmGatewayService.hasAnyProviderConfigured()) {
            response.setMensaje("El servidor no tiene configurada ni LOCAL_AI_URL ni GROQ_API_KEY para el Copiloto IA.");
            return response;
        }

        try {
            String reply = ejecutarHarnessCopiloto(request, user, response);
            response.setMensaje(reply);
        } catch (HttpStatusCodeException httpEx) {
            log.error("Error HTTP en Copiloto ({}): {}", httpEx.getStatusCode(), httpEx.getResponseBodyAsString());
            if (request.isTienePortadaAdjunta()
                    && request.getContextoActivo() != null
                    && request.getContextoActivo().containsKey("convocatoriaActiva")) {
                toolExecutor.ejecutar("editar_convocatoria", "{}", user, request.getRutaActual(), response, null, response.getContextoActivo());
                if (response.getConfirmacionPendiente() != null) {
                    response.setMensaje("He cargado los datos de la convocatoria para editar.");
                    return response;
                }
            }
            response.setMensaje("Tuve un problema temporal al consultar el motor de IA. Inténtalo nuevamente en unos segundos.");
        } catch (Exception e) {
            log.error("Error en CopilotoService: {}", e.getMessage(), e);
            if (request.isTienePortadaAdjunta()
                    && request.getContextoActivo() != null
                    && request.getContextoActivo().containsKey("convocatoriaActiva")) {
                toolExecutor.ejecutar("editar_convocatoria", "{}", user, request.getRutaActual(), response, null, response.getContextoActivo());
                if (response.getConfirmacionPendiente() != null) {
                    response.setMensaje("He cargado los datos de la convocatoria para editar.");
                    return response;
                }
            }
            response.setMensaje("Ocurrió un inconveniente al procesar tu solicitud. Inténtalo de nuevo.");
        }

        return response;
    }

    private String ejecutarHarnessCopiloto(CopilotoRequest request, User user, CopilotoResponse response) throws Exception {
        Map<String, Object> contextoActivo = request.getContextoActivo() != null
                ? new LinkedHashMap<>(request.getContextoActivo())
                : new LinkedHashMap<>();
        if (request.isTienePortadaAdjunta()) {
            contextoActivo.put("portadaAdjunta", request.getNombrePortadaAdjunta() != null && !request.getNombrePortadaAdjunta().isBlank()
                    ? request.getNombrePortadaAdjunta() : "imagen.jpg");
        }
        response.setContextoActivo(contextoActivo);

        String rama = clasificarRama(request, user);
        String systemPrompt = promptBuilder.construirSystemPromptPorRama(user, request.getRutaActual(), rama, request.getDraftConvocatoria(), contextoActivo);
        List<Map<String, Object>> messages = new ArrayList<>();
        messages.add(Map.of("role", "system", "content", systemPrompt));

        if (request.getHistorial() != null && !request.getHistorial().isEmpty()) {
            int start = Math.max(0, request.getHistorial().size() - 4);
            for (int i = start; i < request.getHistorial().size(); i++) {
                ChatMessage hm = request.getHistorial().get(i);
                if (hm.getTexto() == null || hm.getTexto().isBlank()) continue;
                String role = "COPILOTO".equalsIgnoreCase(hm.getRemitente()) ? "assistant" : "user";
                String txt = hm.getTexto().length() > 350 ? hm.getTexto().substring(0, 350) : hm.getTexto();
                messages.add(Map.of("role", role, "content", txt));
            }
        }
        messages.add(Map.of("role", "user", "content", request.getMensaje()));

        List<Map<String, Object>> tools = toolRegistry.obtenerToolsPorRamaYRol(rama, user.getRol());
        if (!esSolicitudDeNavegacionExplicita(request.getMensaje())) {
            tools = tools.stream()
                    .filter(t -> {
                        Object fn = t.get("function");
                        return !(fn instanceof Map<?, ?> fm && "navegar_a".equals(fm.get("name")));
                    })
                    .toList();
        }
        boolean tieneDraftConvocatoria = "CONVOCATORIAS".equals(rama)
                && request.getDraftConvocatoria() != null
                && !request.getDraftConvocatoria().isEmpty();
        boolean tieneContextoActivo = !contextoActivo.isEmpty()
                && !"CHARLA".equals(rama);
        boolean forzarTool = !"CHARLA".equals(rama)
                && (tieneDraftConvocatoria || tieneContextoActivo || request.isTienePortadaAdjunta() || requiereToolObligatoria(request.getMensaje()));
        Set<String> llamadasPrevias = new HashSet<>();

        for (int iter = 0; iter < MAX_ITERACIONES; iter++) {
            Map<String, Object> body = new HashMap<>();
            body.put("messages", messages);
            if (!tools.isEmpty()) {
                body.put("tools", tools);
                body.put("tool_choice", (iter == 0 && forzarTool) ? "required" : "auto");
            }
            body.put("temperature", 0.2);
            body.put("max_tokens", 1000);

            JsonNode root;
            try {
                root = llmGatewayService.chatCompletions(body);
            } catch (HttpStatusCodeException httpEx) {
                if (iter == 0 && forzarTool && !tools.isEmpty()) {
                    body.put("tool_choice", "auto");
                    root = llmGatewayService.chatCompletions(body);
                } else {
                    throw httpEx;
                }
            }
            JsonNode choicesArr = root.path("choices");
            if (!choicesArr.isArray() || choicesArr.isEmpty()) {
                break;
            }
            JsonNode choiceMsg = choicesArr.get(0).path("message");
            JsonNode toolCalls = choiceMsg.path("tool_calls");

            if (toolCalls.isArray() && !toolCalls.isEmpty()) {
                Map<String, Object> assistantMsg = new HashMap<>();
                assistantMsg.put("role", "assistant");
                assistantMsg.put("tool_calls", objectMapper.convertValue(toolCalls, List.class));
                messages.add(assistantMsg);

                boolean huboNuevaLlamada = false;
                for (JsonNode tc : toolCalls) {
                    String callId = tc.path("id").asText("call_" + iter);
                    String fnName = tc.path("function").path("name").asText();
                    JsonNode argsNode = tc.path("function").path("arguments");
                    String argsRaw = argsNode.isTextual() ? argsNode.asText("{}") : argsNode.toString();

                    String firma = fnName + "::" + argsRaw;
                    String output;
                    if (!llamadasPrevias.add(firma)) {
                        output = "{\"ok\":false,\"info\":\"Esta misma consulta ya se ejecutó en este turno. Usa los datos ya obtenidos para responder al usuario.\"}";
                    } else {
                        huboNuevaLlamada = true;
                        output = toolExecutor.ejecutar(fnName, argsRaw, user, request.getRutaActual(), response, request.getDraftConvocatoria(), contextoActivo);
                        if ("navegar_a".equals(fnName) && "NAVEGAR".equals(response.getAccion())) {
                            return "Listo, te redirijo a la sección solicitada.";
                        }
                        if (response.getConfirmacionPendiente() != null) {
                            return switch (fnName) {
                                case "proponer_crear_convocatoria", "duplicar_convocatoria" ->
                                        "He rellenado los datos de la nueva convocatoria.";
                                case "editar_convocatoria" ->
                                        "He cargado los datos de la convocatoria para editar.";
                                case "gestionar_tarea_modulo", "gestionar_plantilla_tarea" ->
                                        "He preparado el formulario de la tarea para que lo revises.";
                                default ->
                                        "Revisa los datos y confirma la acción abajo.";
                            };
                        }
                        if ("consultar_plantillas".equals(fnName) && toolCalls.size() == 1) {
                            try {
                                JsonNode outJson = objectMapper.readTree(output);
                                String resumen = outJson.path("resumenTexto").asText("");
                                if (!resumen.isBlank()) {
                                    return resumen;
                                }
                            } catch (Exception ignored) {}
                        }
                    }

                    Map<String, Object> toolMsg = new HashMap<>();
                    toolMsg.put("role", "tool");
                    toolMsg.put("tool_call_id", callId);
                    toolMsg.put("content", output);
                    messages.add(toolMsg);
                }
                if (huboNuevaLlamada) {
                    continue;
                }
            }

            String content = choiceMsg.path("content").asText("").replaceAll("(?s)<think>.*?</think>", "").trim();
            if (!content.isEmpty()) return content;
        }

        return "¿En qué actividad o módulo te gustaría trabajar ahora?";
    }

    private boolean esSolicitudDeNavegacionExplicita(String mensaje) {
        if (mensaje == null) return false;
        String m = mensaje.toLowerCase(Locale.ROOT);
        return m.matches(".*\\b(ir a|ll[eé]vame|ve a|abre|abrir|navega|mu[eé]strame la vista|mu[eé]strame la pantalla|mu[eé]strame la secci[oó]n)\\b.*");
    }

    private boolean requiereToolObligatoria(String mensaje) {
        if (mensaje == null) return false;
        String m = mensaje.toLowerCase(Locale.ROOT);
        return m.matches(".*\\b(habilita|habilite|deshabilita|deshabilite|activa|desactiva|crea|crear|elimina|borrar|renombra|agrega|quita|cambia|edita|asigna|designa|desasignar|encargado|evaluador|publica|publique|publicar|publicadas|borrador|borradores|archiva|aprueba|rechaza|genera|exporta|lista|muestra|pasa|pasar|mueve|mover|vuelve|volver|duplica|duplicar|clona|clonar|pon|ponle|configura|foto|portada|imagen|docente|docentes|jurado|jurados|admitidos|inscritos|entregas|revisar|calificar|detalle|quien|quienes|qui[eé]n|cuantas|cuántas|cuantos|cuántos|hay|tiene|tengo|faltan|pendientes|ir a|llevame|llévame)\\b.*");
    }

    private String clasificarRama(CopilotoRequest request, User user) {
        String msg = request.getMensaje() != null ? request.getMensaje().toLowerCase(Locale.ROOT).trim() : "";
        if (msg.isBlank() || msg.matches("^(hola|buenas|buenos d[ií]as|buenas tardes|buenas noches|gracias|muchas gracias|ok|okay|listo|perfecto|chau|adi[oó]s|hasta luego|qu[eé] tal)[!.,?\\s]*$")) {
            return "CHARLA";
        }
        if (msg.matches("^(ayuda|qu[eé] puedes hacer)[!.,?\\s]*$")) {
            return "CHARLA";
        }
        if (request.getDraftConvocatoria() != null && !request.getDraftConvocatoria().isEmpty()) {
            if (!msg.contains("reporte") && !msg.contains("pdf") && !msg.contains("biblioteca")) {
                return "CONVOCATORIAS";
            }
        }
        if (request.getContextoActivo() != null && !request.getContextoActivo().isEmpty()) {
            if ((msg.contains("tarea") || msg.contains("fecha") || msg.contains("entrega") || msg.contains("cierre") || msg.contains("corte") || msg.contains("ponle") || msg.contains("algunas"))
                    && !msg.contains("reporte") && !msg.contains("pdf") && !msg.contains("crear plantilla") && !msg.contains("agrega una tarea")) {
                return "AULAS_TAREAS";
            }
        }
        if (msg.contains("plantilla") || msg.contains("primer avance") || msg.contains("segundo avance") || msg.contains("presentación final") || msg.contains("presentacion final")) {
            return "PLANTILLAS";
        }
        if (msg.contains("reporte") || msg.contains("pdf") || msg.contains("jurado") || msg.contains("evaluaci") || msg.contains("resum")) {
            return "JURADOS_REPORTES";
        }
        if (msg.contains("biblioteca") || msg.contains("usuario") || msg.contains("notificaci") || msg.contains("ir a ") || msg.contains("ll[eé]vame") || msg.contains("llévame")) {
            return "BIBLIOTECA_USUARIOS_CHARLA";
        }
        if (msg.contains("grupo") || msg.contains("equipo") || msg.contains("inscripci") || msg.contains("postulan")) {
            return "GRUPOS_INSCRIPCIONES";
        }
        if (msg.contains("convocatoria") || msg.contains("feria") || msg.contains("hackathon") || msg.contains("concurso") || msg.contains("investigacion") || msg.contains("investigación") || msg.contains("borrador") || msg.contains("portada") || msg.contains("foto")) {
            return "CONVOCATORIAS";
        }
        if (msg.contains("tarea") || msg.contains("pendiente") || msg.contains("entrega") || msg.contains("aula") || msg.contains("módulo") || msg.contains("modulo") || msg.contains("nota")) {
            return "AULAS_TAREAS";
        }

        try {
            Map<String, Object> clsBody = new HashMap<>();
            clsBody.put("messages", List.of(
                    Map.of("role", "system", "content", promptBuilder.construirPromptClasificador(user, request.getRutaActual())),
                    Map.of("role", "user", "content", request.getMensaje())
            ));
            clsBody.put("temperature", 0.0);
            clsBody.put("max_tokens", 20);
            JsonNode clsRoot = llmGatewayService.chatCompletions(clsBody);
            String raw = clsRoot.path("choices").path(0).path("message").path("content").asText("")
                    .toUpperCase(Locale.ROOT).trim();
            for (String r : RAMAS_VALIDAS) {
                if (raw.contains(r)) return r;
            }
        } catch (Exception e) {
            log.debug("[Copiloto] Clasificador ligero fallback: {}", e.getMessage());
        }
        return "AULAS_TAREAS";
    }
}
