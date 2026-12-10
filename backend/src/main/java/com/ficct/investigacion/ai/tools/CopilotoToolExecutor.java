package com.ficct.investigacion.ai.tools;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ficct.investigacion.ai.tools.handlers.BibliotecaBusquedaHandler;
import com.ficct.investigacion.ai.tools.handlers.ConvocatoriasConsultaHandler;
import com.ficct.investigacion.ai.tools.handlers.ConvocatoriasLoteHandler;
import com.ficct.investigacion.ai.tools.handlers.GruposEquiposHandler;
import com.ficct.investigacion.ai.tools.handlers.InscripcionesHandler;
import com.ficct.investigacion.ai.tools.handlers.JuradosEvaluacionHandler;
import com.ficct.investigacion.ai.tools.handlers.NotificacionesHandler;
import com.ficct.investigacion.ai.tools.handlers.ParticipantesConvocatoriaHandler;
import com.ficct.investigacion.ai.tools.handlers.PlantillasFechasHandler;
import com.ficct.investigacion.ai.tools.handlers.PlantillasGestionHandler;
import com.ficct.investigacion.ai.tools.handlers.SeguimientoNotasHandler;
import com.ficct.investigacion.ai.tools.handlers.TareasLoteHandler;
import com.ficct.investigacion.ai.tools.handlers.UsuariosAdminHandler;
import com.ficct.investigacion.dto.ConvocatoriaDTO;
import com.ficct.investigacion.dto.CopilotoDTO.*;
import com.ficct.investigacion.dto.EntregaTareaDTO;
import com.ficct.investigacion.dto.ReporteGenerativoDTO.ConsultaRequest;
import com.ficct.investigacion.dto.ReporteGenerativoDTO.ConsultaResponse;
import com.ficct.investigacion.dto.TareaDTO;
import com.ficct.investigacion.model.EstadoEntrega;
import com.ficct.investigacion.model.Rol;
import com.ficct.investigacion.model.User;
import com.ficct.investigacion.service.ConvocatoriaService;
import com.ficct.investigacion.service.EvaluacionJuradoService;
import com.ficct.investigacion.service.ReporteGenerativoService;
import com.ficct.investigacion.service.TareaService;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Component
public class CopilotoToolExecutor {

    private static final Logger log = LoggerFactory.getLogger(CopilotoToolExecutor.class);

    private final ConvocatoriaService convocatoriaService;
    private final TareaService tareaService;
    private final EvaluacionJuradoService evaluacionJuradoService;
    private final ReporteGenerativoService reporteGenerativoService;
    private final ConvocatoriasLoteHandler convocatoriasLoteHandler;
    private final ConvocatoriasConsultaHandler convocatoriasConsultaHandler;
    private final PlantillasFechasHandler plantillasFechasHandler;
    private final PlantillasGestionHandler plantillasGestionHandler;
    private final TareasLoteHandler tareasLoteHandler;
    private final GruposEquiposHandler gruposEquiposHandler;
    private final InscripcionesHandler inscripcionesHandler;
    private final SeguimientoNotasHandler seguimientoNotasHandler;
    private final JuradosEvaluacionHandler juradosEvaluacionHandler;
    private final UsuariosAdminHandler usuariosAdminHandler;
    private final BibliotecaBusquedaHandler bibliotecaBusquedaHandler;
    private final NotificacionesHandler notificacionesHandler;
    private final ParticipantesConvocatoriaHandler participantesConvocatoriaHandler;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public CopilotoToolExecutor(ConvocatoriaService convocatoriaService,
                                TareaService tareaService,
                                EvaluacionJuradoService evaluacionJuradoService,
                                ReporteGenerativoService reporteGenerativoService,
                                ConvocatoriasLoteHandler convocatoriasLoteHandler,
                                ConvocatoriasConsultaHandler convocatoriasConsultaHandler,
                                PlantillasFechasHandler plantillasFechasHandler,
                                PlantillasGestionHandler plantillasGestionHandler,
                                TareasLoteHandler tareasLoteHandler,
                                GruposEquiposHandler gruposEquiposHandler,
                                InscripcionesHandler inscripcionesHandler,
                                SeguimientoNotasHandler seguimientoNotasHandler,
                                JuradosEvaluacionHandler juradosEvaluacionHandler,
                                UsuariosAdminHandler usuariosAdminHandler,
                                BibliotecaBusquedaHandler bibliotecaBusquedaHandler,
                                NotificacionesHandler notificacionesHandler,
                                ParticipantesConvocatoriaHandler participantesConvocatoriaHandler) {
        this.convocatoriaService = convocatoriaService;
        this.tareaService = tareaService;
        this.evaluacionJuradoService = evaluacionJuradoService;
        this.reporteGenerativoService = reporteGenerativoService;
        this.convocatoriasLoteHandler = convocatoriasLoteHandler;
        this.convocatoriasConsultaHandler = convocatoriasConsultaHandler;
        this.plantillasFechasHandler = plantillasFechasHandler;
        this.plantillasGestionHandler = plantillasGestionHandler;
        this.tareasLoteHandler = tareasLoteHandler;
        this.gruposEquiposHandler = gruposEquiposHandler;
        this.inscripcionesHandler = inscripcionesHandler;
        this.seguimientoNotasHandler = seguimientoNotasHandler;
        this.juradosEvaluacionHandler = juradosEvaluacionHandler;
        this.usuariosAdminHandler = usuariosAdminHandler;
        this.bibliotecaBusquedaHandler = bibliotecaBusquedaHandler;
        this.notificacionesHandler = notificacionesHandler;
        this.participantesConvocatoriaHandler = participantesConvocatoriaHandler;
    }

    public String ejecutar(String fnName, String argsRaw, User user, String rutaActual, CopilotoResponse response) {
        return ejecutar(fnName, argsRaw, user, rutaActual, response, null);
    }

    public String ejecutar(String fnName, String argsRaw, User user, String rutaActual, CopilotoResponse response, Map<String, Object> draftConvocatoria) {
        return ejecutar(fnName, argsRaw, user, rutaActual, response, draftConvocatoria, null);
    }

    public String ejecutar(String fnName, String argsRaw, User user, String rutaActual, CopilotoResponse response, Map<String, Object> draftConvocatoria, Map<String, Object> contextoActivo) {
        try {
            JsonNode args = objectMapper.readTree(argsRaw != null && !argsRaw.isBlank() ? argsRaw : "{}");
            String rutaEfectiva = rutaActual;
            if ((rutaEfectiva == null || !rutaEfectiva.matches(".*\\/convocatorias\\/\\d+.*"))
                    && contextoActivo != null
                    && contextoActivo.get("convocatoriaActiva") instanceof Map<?, ?> ca
                    && ca.get("id") instanceof Number n) {
                rutaEfectiva = "/dashboard/convocatorias/" + n.longValue();
            }
            return switch (fnName) {
                case "consultar_mis_aulas_y_pendientes" -> ejecutarConsultarAulas(user, response);
                case "navegar_a" -> ejecutarNavegar(args, user, response);
                case "gestionar_tarea_modulo" -> tareasLoteHandler.ejecutar(args, user, response, contextoActivo);
                case "marcar_tarea_biblioteca" -> tareasLoteHandler.marcarParaBiblioteca(args, user, rutaEfectiva, response);
                case "gestionar_convocatoria" -> convocatoriasLoteHandler.ejecutar(args, user, response);
                case "consultar_convocatorias" -> convocatoriasConsultaHandler.ejecutar(args, user);
                case "consultar_detalle_convocatoria" -> convocatoriasConsultaHandler.consultarDetalle(args, user, response, contextoActivo);
                case "designar_docentes_o_jurados" -> participantesConvocatoriaHandler.ejecutar(args, user, rutaEfectiva, response, contextoActivo);
                case "gestionar_plantilla_tarea" -> plantillasFechasHandler.ejecutar(args, user, response);
                case "consultar_plantillas" -> plantillasGestionHandler.consultar(args);
                case "asignar_plantilla_a_eventos" -> plantillasGestionHandler.asignarAEventos(args, user, response, contextoActivo);
                case "gestionar_plantilla_estructura" -> plantillasGestionHandler.gestionarEstructura(args, user, response);
                case "gestionar_grupos" -> gruposEquiposHandler.ejecutar(args, user, rutaEfectiva, response);
                case "gestionar_inscripciones" -> inscripcionesHandler.ejecutar(args, user, rutaEfectiva, response);
                case "seguimiento_y_notas" -> seguimientoNotasHandler.ejecutar(args, user, rutaEfectiva, response);
                case "jurados_y_resumen_pdf" -> juradosEvaluacionHandler.ejecutar(args, user, rutaEfectiva, response);
                case "gestionar_usuarios_admin" -> usuariosAdminHandler.ejecutar(args, user, response);
                case "buscar_biblioteca" -> bibliotecaBusquedaHandler.ejecutar(args, response);
                case "gestionar_notificaciones" -> notificacionesHandler.ejecutar(args, user);
                case "generar_reporte_pdf" -> ejecutarGenerarReportePdf(args, user, response);
                case "proponer_crear_convocatoria" -> ejecutarProponerCrearConvocatoria(args, user, draftConvocatoria, response);
                case "editar_convocatoria" -> ejecutarEditarConvocatoria(args, user, response, contextoActivo);
                case "duplicar_convocatoria" -> ejecutarDuplicarConvocatoria(args, user, response);
                case "abrir_agente_convocatorias" -> ejecutarAbrirAgente(args, user, response);
                default -> "{\"ok\":false,\"error\":\"Herramienta desconocida\"}";
            };
        } catch (Exception e) {
            log.warn("[CopilotoToolExecutor] Error en tool {}: {}", fnName, e.getMessage());
            String safeErr = e.getMessage() != null ? e.getMessage().replace("\"", "'") : "Error interno";
            return "{\"ok\":false,\"error\":\"" + safeErr + "\"}";
        }
    }

    private String ejecutarConsultarAulas(User user, CopilotoResponse response) throws Exception {
        List<Map<String, Object>> resumenAulas = new ArrayList<>();
        List<OpcionNavegacion> opciones = new ArrayList<>();
        Rol rol = user.getRol();
        String email = user.getEmail();

        if (rol == Rol.JURADO) {
            var grupos = evaluacionJuradoService.misGrupos(email);
            Map<Long, List<EvaluacionJuradoService.GrupoAsignado>> porConv = new LinkedHashMap<>();
            for (var g : grupos) {
                porConv.computeIfAbsent(g.convocatoriaId(), k -> new ArrayList<>()).add(g);
            }
            for (var entry : porConv.entrySet()) {
                long pendientes = entry.getValue().stream().filter(g -> !g.evaluado()).count();
                String titulo = entry.getValue().get(0).convocatoriaTitulo();
                String ruta = "/dashboard/jurado";
                resumenAulas.add(Map.of("titulo", titulo, "pendientes", pendientes, "ruta", ruta));
                opciones.add(new OpcionNavegacion(
                        titulo,
                        "Evaluación de Jurado · " + entry.getValue().size() + " grupos",
                        ruta,
                        pendientes + (pendientes == 1 ? " pendiente" : " pendientes"),
                        "NAVEGAR"
                ));
            }
        } else {
            List<ConvocatoriaDTO> areas = convocatoriaService.listarMisAreas(email);
            for (ConvocatoriaDTO area : areas) {
                List<TareaDTO> tareasArea = tareaService.listarPorConvocatoria(area.getId(), email);
                long pendientes = 0;

                if (rol == Rol.ESTUDIANTE) {
                    pendientes = tareasArea.stream()
                            .filter(t -> t.isHabilitada() && t.getMiEntrega() == null)
                            .count();
                } else {
                    for (TareaDTO t : tareasArea) {
                        try {
                            List<EntregaTareaDTO> entregas = tareaService.listarEntregasPorTarea(t.getId(), email);
                            pendientes += entregas.stream()
                                    .filter(e -> e.getEstado() == EstadoEntrega.ENTREGADO)
                                    .count();
                        } catch (Exception ignored) {}
                    }
                }

                String ruta = "/dashboard/convocatorias/" + area.getId() + "?tab=tareas";
                String badge = rol == Rol.ESTUDIANTE
                        ? pendientes + (pendientes == 1 ? " tarea pendiente" : " tareas pendientes")
                        : pendientes + (pendientes == 1 ? " entrega por calificar" : " entregas por calificar");

                resumenAulas.add(Map.of(
                        "titulo", area.getTitulo(),
                        "tipo", area.getTipo().name(),
                        "estado", area.getEstado().name(),
                        "pendientes", pendientes,
                        "ruta", ruta
                ));
                opciones.add(new OpcionNavegacion(
                        area.getTitulo(),
                        area.getTipo().name() + " · " + tareasArea.size() + " tareas",
                        ruta,
                        badge,
                        "NAVEGAR"
                ));
            }
        }

        if (!opciones.isEmpty()) {
            response.setOpciones(opciones);
            if (!"NAVEGAR".equals(response.getAccion())) {
                response.setAccion("MOSTRAR_OPCIONES");
            }
        }

        long totalPendientes = resumenAulas.stream()
                .mapToLong(a -> a.get("pendientes") instanceof Number n ? n.longValue() : 0L)
                .sum();

        return objectMapper.writeValueAsString(Map.of(
                "ok", true,
                "rol", rol.name(),
                "totalAulas", resumenAulas.size(),
                "totalPendientes", totalPendientes,
                "aulas", resumenAulas
        ));
    }

    private String ejecutarNavegar(JsonNode args, User user, CopilotoResponse response) throws Exception {
        String destino = args.path("destino").asText("").trim().toUpperCase(Locale.ROOT);
        String ruta = switch (destino) {
            case "REPORTES" -> "/dashboard/reportes";
            case "CONVOCATORIAS" -> "/dashboard/convocatorias";
            case "AULAS" -> "/dashboard/mis-areas";
            case "PLANTILLAS" -> "/dashboard/plantillas";
            case "USUARIOS" -> "/dashboard/usuarios";
            case "BIBLIOTECA" -> "/dashboard/biblioteca";
            case "PERFIL" -> "/dashboard/perfil";
            case "JURADO" -> "/dashboard/jurado";
            case "MIS_PENDIENTES" -> "/dashboard/mis-pendientes";
            default -> args.path("ruta").asText("").trim();
        };

        String error = validarRutaSegunRol(ruta, user);
        if (error != null) {
            return objectMapper.writeValueAsString(Map.of("ok", false, "error", error));
        }
        response.setAccion("NAVEGAR");
        response.setRutaDestino(ruta);
        return objectMapper.writeValueAsString(Map.of("ok", true, "navegandoA", destino.isEmpty() ? ruta : destino));
    }

    private List<ConvocatoriaDTO> obtenerAreasAutorizadas(User user) {
        return user.getRol() == Rol.ADMIN
                ? convocatoriaService.listarAdmin()
                : convocatoriaService.listarMisAreas(user.getEmail());
    }

    private String ejecutarGestionarTarea(JsonNode args, User user, CopilotoResponse response) throws Exception {
        if (user.getRol() != Rol.ADMIN && user.getRol() != Rol.DOCENTE) {
            return "{\"ok\":false,\"error\":\"Solo Docentes o Administradores pueden habilitar o editar tareas.\"}";
        }

        String accion = args.path("accion").asText("HABILITAR").trim().toUpperCase(Locale.ROOT);
        String aulaQuery = normalizar(args.path("aulaNombre").asText(""));
        String moduloQuery = normalizar(args.path("moduloNombre").asText(""));
        String tareaQuery = normalizar(args.path("tareaTitulo").asText(""));

        String fHabInput = normalizarFechaInput(args.path("fechaHabilitacion").asText(""), "00:00");
        String fEntInput = normalizarFechaInput(args.path("fechaEntrega").asText(""), "23:59");
        String fCorInput = normalizarFechaInput(args.path("fechaCorte").asText(""), "23:59");

        if (tareaQuery.isBlank()) {
            return "{\"ok\":false,\"error\":\"Indica el título aproximado de la tarea.\"}";
        }

        List<ConvocatoriaDTO> areas = obtenerAreasAutorizadas(user);
        List<TareaMatch> candidatos = new ArrayList<>();

        for (ConvocatoriaDTO area : areas) {
            String areaNorm = normalizar(area.getTitulo());
            List<TareaDTO> tareas = tareaService.listarPorConvocatoria(area.getId(), user.getEmail());
            for (TareaDTO t : tareas) {
                String tareaNorm = normalizar(t.getTitulo());
                String modNorm = t.getModuloTitulo() != null ? normalizar(t.getModuloTitulo()) : "";
                if (!coincideFlexible(tareaNorm, tareaQuery)) {
                    continue;
                }
                int score = 1;
                if (!moduloQuery.isBlank() && coincideFlexible(modNorm, moduloQuery)) score += 3;
                if (!aulaQuery.isBlank() && (coincideFlexible(areaNorm, aulaQuery) || coincideFlexible(modNorm, aulaQuery))) score += 2;
                if ("HABILITAR".equals(accion) && !t.isHabilitada()) score += 2;
                if ("DESHABILITAR".equals(accion) && t.isHabilitada()) score += 2;
                candidatos.add(new TareaMatch(area, t, score));
            }
        }

        if (candidatos.isEmpty()) {
            return objectMapper.writeValueAsString(Map.of(
                    "ok", false,
                    "error", "No encontré ninguna tarea que coincida con '" + args.path("tareaTitulo").asText("") + "' en tus aulas."
            ));
        }

        // Quedarse con los de mayor puntaje si hubo filtro por modulo/aula
        int maxScore = candidatos.stream().mapToInt(m -> m.score).max().orElse(1);
        List<TareaMatch> mejores = candidatos.stream().filter(m -> m.score == maxScore).toList();

        if (mejores.size() > 1) {
            List<OpcionNavegacion> opciones = new ArrayList<>();
            for (TareaMatch m : mejores) {
                opciones.add(new OpcionNavegacion(
                        m.tarea.getTitulo(),
                        m.area.getTitulo() + (m.tarea.getModuloTitulo() != null ? " · " + m.tarea.getModuloTitulo() : ""),
                        "/dashboard/convocatorias/" + m.area.getId() + "?tab=tareas",
                        m.tarea.isHabilitada() ? "Habilitada" : "Deshabilitada",
                        "NAVEGAR"
                ));
            }
            response.setOpciones(opciones);
            response.setAccion("MOSTRAR_OPCIONES");
            return objectMapper.writeValueAsString(Map.of(
                    "ok", false,
                    "error", "Encontré " + mejores.size() + " tareas coincidentes. Pide al usuario indicar de cuál aula o módulo desea configurarla."
            ));
        }

        TareaMatch unico = mejores.get(0);
        boolean habilitadaFinal = switch (accion) {
            case "HABILITAR" -> true;
            case "DESHABILITAR" -> false;
            default -> unico.tarea.isHabilitada();
        };

        String fHabFinal = fHabInput != null ? fHabInput : formatearParaInput(unico.tarea.getFechaHabilitacion());
        String fEntFinal = fEntInput != null ? fEntInput : formatearParaInput(unico.tarea.getFechaEntrega() != null ? unico.tarea.getFechaEntrega() : unico.tarea.getFechaLimite());
        String fCorFinal = fCorInput != null ? fCorInput : formatearParaInput(unico.tarea.getFechaCorte());

        String tituloConfirm = switch (accion) {
            case "HABILITAR" -> "Habilitar \"" + unico.tarea.getTitulo() + "\"";
            case "DESHABILITAR" -> "Deshabilitar \"" + unico.tarea.getTitulo() + "\"";
            default -> "Configurar fechas de \"" + unico.tarea.getTitulo() + "\"";
        };

        String moduloNombre = unico.tarea.getModuloTitulo() != null ? unico.tarea.getModuloTitulo() : "General";
        ConfirmacionPendiente conf = new ConfirmacionPendiente(
                "GESTIONAR_TAREA",
                tituloConfirm,
                unico.area.getTipo().name() + " · " + unico.area.getTitulo() + " · " + moduloNombre,
                unico.tarea.getId(),
                null,
                habilitadaFinal
        );
        conf.setAulaNombre(unico.area.getTitulo());
        conf.setModuloNombre(moduloNombre);
        conf.setTipoActividad(unico.area.getTipo().name());
        conf.setFechaHabilitacion(fHabFinal);
        conf.setFechaEntrega(fEntFinal);
        conf.setFechaCorte(fCorFinal);

        response.setAccion("CONFIRMAR_ACCION");
        response.setConfirmacionPendiente(conf);

        return objectMapper.writeValueAsString(Map.of(
                "ok", true,
                "requiereConfirmacion", true,
                "tarea", unico.tarea.getTitulo(),
                "modulo", moduloNombre,
                "actividad", unico.area.getTitulo(),
                "tipoActividad", unico.area.getTipo().name(),
                "estadoActual", unico.tarea.isHabilitada() ? "Habilitada" : "Deshabilitada"
        ));
    }

    private boolean coincideFlexible(String texto, String query) {
        if (texto == null || query == null || query.isBlank()) return false;
        if (texto.contains(query)) return true;
        String[] tokens = query.split("\\s+");
        for (String tok : tokens) {
            if (tok.length() >= 3 && !texto.contains(tok)) {
                return false;
            }
        }
        return tokens.length > 0;
    }

    private String normalizarFechaInput(String raw, String horaDefault) {
        if (raw == null || raw.isBlank()) return null;
        String clean = raw.trim();
        if (clean.length() == 10) return clean + "T" + horaDefault;
        if (clean.length() >= 16) return clean.substring(0, 16);
        return clean;
    }

    private String formatearParaInput(LocalDateTime dt) {
        if (dt == null) return "";
        return dt.format(DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm"));
    }

    private String ejecutarGenerarReportePdf(JsonNode args, User user, CopilotoResponse response) throws Exception {
        if (user.getRol() != Rol.ADMIN && user.getRol() != Rol.DOCENTE) {
            return "{\"ok\":false,\"error\":\"Solo Docentes o Administradores pueden generar reportes.\"}";
        }

        String consulta = args.path("consultaNatural").asText("").trim();
        if (consulta.isBlank()) {
            return "{\"ok\":false,\"error\":\"Describe qué información deseas en el reporte.\"}";
        }

        ConsultaRequest req = new ConsultaRequest();
        req.setPrompt(consulta);
        ConsultaResponse rep = reporteGenerativoService.generarReporte(req);

        if (!rep.isExito()) {
            return objectMapper.writeValueAsString(Map.of(
                    "ok", false,
                    "error", rep.getError() != null ? rep.getError() : "No se pudo generar el reporte."
            ));
        }

        String titulo = rep.getTitulo() != null ? rep.getTitulo() : "Reporte FICCT";
        byte[] pdfBytes = construirPdfTabla(titulo, rep.getColumnas(), rep.getFilas());
        String base64 = Base64.getEncoder().encodeToString(pdfBytes);
        String filename = titulo.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "_") + ".pdf";
        String rutaReportes = "/dashboard/reportes?q=" + URLEncoder.encode(consulta, StandardCharsets.UTF_8);

        int totalFilas = rep.getFilas() != null ? rep.getFilas().size() : 0;
        int totalCols = rep.getColumnas() != null ? rep.getColumnas().size() : 0;

        response.setAccion("REPORTE_PDF");
        response.setReporteGenerado(new ReporteGeneradoDTO(
                titulo,
                totalFilas + " registros · " + totalCols + " columnas",
                filename,
                base64,
                rutaReportes
        ));

        return objectMapper.writeValueAsString(Map.of(
                "ok", true,
                "titulo", titulo,
                "totalFilas", totalFilas,
                "columnas", rep.getColumnas() != null ? rep.getColumnas() : List.of()
        ));
    }

    private String ejecutarProponerCrearConvocatoria(JsonNode args, User user, Map<String, Object> draftPrevio, CopilotoResponse response) throws Exception {
        if (user.getRol() != Rol.ADMIN && user.getRol() != Rol.DOCENTE) {
            return "{\"ok\":false,\"error\":\"Solo Docentes y Administradores pueden crear convocatorias.\"}";
        }

        Map<String, Object> merged = new LinkedHashMap<>();
        if (draftPrevio != null) {
            draftPrevio.forEach((k, v) -> {
                if (v != null && !String.valueOf(v).isBlank()) merged.put(k, v);
            });
        }

        String[] strKeys = {"titulo", "descripcion", "tipo", "modalidadInscripcion", "fechaCierre", "tamanoEquipo", "plantillaNombre", "estadoDestino"};
        for (String key : strKeys) {
            if (args.hasNonNull(key)) {
                String val = args.get(key).asText("").trim();
                if (!val.isBlank()) merged.put(key, val);
            }
        }
        if (args.hasNonNull("maxIntegrantesFeria")) {
            int maxInt = args.get("maxIntegrantesFeria").asInt(0);
            if (maxInt > 0) merged.put("maxIntegrantesFeria", maxInt);
        }
        if (args.has("requisitos") && args.get("requisitos").isArray()) {
            List<String> reqs = new ArrayList<>();
            args.get("requisitos").forEach(n -> {
                String r = n.asText("").trim();
                if (!r.isBlank()) reqs.add(r);
            });
            if (!reqs.isEmpty()) merged.put("requisitos", reqs);
        }

        merged.putIfAbsent("tipo", "FERIA");
        merged.putIfAbsent("modalidadInscripcion", "GRUPAL");
        merged.putIfAbsent("estadoDestino", "PUBLICADA");

        ConfirmacionPendiente conf = new ConfirmacionPendiente();
        conf.setTipoAccion("CREAR_CONVOCATORIA");
        conf.setTargetId(0L);
        conf.setTitulo("Borrador de Convocatoria (HITL)");
        conf.setDetalle("Puedes seguir dictando campos para actualizar este borrador o confirmar para crearla.");
        conf.setDatosConvocatoria(merged);

        response.setAccion("CONFIRMAR_ACCION");
        response.setConfirmacionPendiente(conf);

        return objectMapper.writeValueAsString(Map.of(
                "ok", true,
                "borradorActualizado", merged
        ));
    }

    private String ejecutarEditarConvocatoria(JsonNode args, User user, CopilotoResponse response, Map<String, Object> contextoActivo) throws Exception {
        if (user.getRol() != Rol.ADMIN && user.getRol() != Rol.DOCENTE) {
            return "{\"ok\":false,\"error\":\"Solo Docentes y Administradores pueden editar convocatorias.\"}";
        }
        String tituloActual = normalizar(args.path("tituloActual").asText(""));
        Long ctxConvId = null;
        if (contextoActivo != null && contextoActivo.get("convocatoriaActiva") instanceof Map<?, ?> ca) {
            if (ca.get("id") instanceof Number n) ctxConvId = n.longValue();
            if ((tituloActual.isBlank() || tituloActual.contains("borrador") || tituloActual.equals("esa") || tituloActual.equals("actual"))
                    && ca.get("titulo") != null) {
                tituloActual = normalizar(String.valueOf(ca.get("titulo")));
            }
        }
        if (tituloActual.isBlank() && ctxConvId == null) {
            return "{\"ok\":false,\"error\":\"Indica el título de la convocatoria que deseas editar.\"}";
        }
        List<ConvocatoriaDTO> lista = user.getRol() == Rol.ADMIN
                ? convocatoriaService.listarAdmin()
                : convocatoriaService.listarMisAreas(user.getEmail());
        final String tituloFiltro = tituloActual;
        final Long idFiltro = ctxConvId;
        ConvocatoriaDTO match = null;
        if (idFiltro != null && (tituloFiltro.isBlank() || lista.stream().noneMatch(c -> normalizar(c.getTitulo()).contains(tituloFiltro)))) {
            match = lista.stream().filter(c -> idFiltro.equals(c.getId())).findFirst().orElse(null);
        }
        if (match == null && !tituloFiltro.isBlank()) {
            match = lista.stream()
                    .filter(c -> normalizar(c.getTitulo()).contains(tituloFiltro))
                    .findFirst().orElse(null);
        }
        if (match == null) {
            return "{\"ok\":false,\"error\":\"No encontré ninguna convocatoria con ese título.\"}";
        }

        Map<String, Object> datos = new LinkedHashMap<>();
        datos.put("titulo", args.hasNonNull("nuevoTitulo") && !args.get("nuevoTitulo").asText("").isBlank() ? args.get("nuevoTitulo").asText().trim() : match.getTitulo());
        datos.put("descripcion", args.hasNonNull("descripcion") && !args.get("descripcion").asText("").isBlank() ? args.get("descripcion").asText().trim() : match.getDescripcion());
        datos.put("fechaCierre", args.hasNonNull("fechaCierre") && !args.get("fechaCierre").asText("").isBlank() ? args.get("fechaCierre").asText().trim() : (match.getFechaCierre() != null ? match.getFechaCierre().toString() : ""));
        datos.put("tamanoEquipo", args.hasNonNull("tamanoEquipo") && !args.get("tamanoEquipo").asText("").isBlank() ? args.get("tamanoEquipo").asText().trim() : (match.getTamanoEquipo() != null ? match.getTamanoEquipo() : ""));
        datos.put("modalidadInscripcion", args.hasNonNull("modalidadInscripcion") && !args.get("modalidadInscripcion").asText("").isBlank() ? args.get("modalidadInscripcion").asText().trim() : (match.getModalidadInscripcion() != null ? match.getModalidadInscripcion().name() : "GRUPAL"));
        datos.put("tipo", match.getTipo() != null ? match.getTipo().name() : "FERIA");
        if (match.getEstado() != null) {
            datos.put("estado", match.getEstado().name());
            datos.put("estadoDestino", match.getEstado().name());
        }
        if (match.getImagenPortada() != null && !match.getImagenPortada().isBlank()) {
            datos.put("imagenPortada", match.getImagenPortada());
        }

        if (contextoActivo != null) {
            contextoActivo.put("convocatoriaActiva", Map.of(
                    "id", match.getId(),
                    "titulo", match.getTitulo(),
                    "tipo", match.getTipo() != null ? match.getTipo().name() : "FERIA"
            ));
            response.setContextoActivo(contextoActivo);
        }

        ConfirmacionPendiente conf = new ConfirmacionPendiente();
        conf.setTipoAccion("EDITAR_CONVOCATORIA");
        conf.setTargetId(match.getId());
        conf.setTitulo("Editar convocatoria: " + match.getTitulo());
        conf.setDetalle("Confirma los nuevos datos antes de guardar:");
        conf.setDatosConvocatoria(datos);

        response.setAccion("CONFIRMAR_ACCION");
        response.setConfirmacionPendiente(conf);
        return objectMapper.writeValueAsString(Map.of("ok", true, "requiereConfirmacion", true, "convocatoria", match.getTitulo(), "cambios", datos));
    }

    private String ejecutarDuplicarConvocatoria(JsonNode args, User user, CopilotoResponse response) throws Exception {
        if (user.getRol() != Rol.ADMIN && user.getRol() != Rol.DOCENTE) {
            return "{\"ok\":false,\"error\":\"Solo Docentes y Administradores pueden duplicar convocatorias.\"}";
        }
        String tituloOrigen = normalizar(args.path("tituloOrigen").asText(""));
        if (tituloOrigen.isBlank()) {
            return "{\"ok\":false,\"error\":\"Indica el título de la convocatoria que deseas duplicar.\"}";
        }
        List<ConvocatoriaDTO> lista = user.getRol() == Rol.ADMIN
                ? convocatoriaService.listarAdmin()
                : convocatoriaService.listarMisAreas(user.getEmail());
        ConvocatoriaDTO match = lista.stream()
                .filter(c -> normalizar(c.getTitulo()).contains(tituloOrigen))
                .findFirst().orElse(null);
        if (match == null) {
            return "{\"ok\":false,\"error\":\"No encontré ninguna convocatoria con ese título.\"}";
        }

        String nuevoTitulo = args.hasNonNull("nuevoTitulo") && !args.get("nuevoTitulo").asText("").isBlank()
                ? args.get("nuevoTitulo").asText().trim()
                : match.getTitulo() + " (Copia)";
        String fechaCierre = args.hasNonNull("fechaCierre") && !args.get("fechaCierre").asText("").isBlank()
                ? args.get("fechaCierre").asText().trim()
                : "";

        Map<String, Object> datos = new LinkedHashMap<>();
        datos.put("titulo", nuevoTitulo);
        datos.put("descripcion", match.getDescripcion() != null ? match.getDescripcion() : "Convocatoria académica FICCT");
        datos.put("tipo", match.getTipo() != null ? match.getTipo().name() : "FERIA");
        datos.put("modalidadInscripcion", match.getModalidadInscripcion() != null ? match.getModalidadInscripcion().name() : "GRUPAL");
        if (!fechaCierre.isBlank()) datos.put("fechaCierre", fechaCierre);
        if (match.getTamanoEquipo() != null) datos.put("tamanoEquipo", match.getTamanoEquipo());
        datos.put("estadoDestino", "BORRADOR");

        ConfirmacionPendiente conf = new ConfirmacionPendiente();
        conf.setTipoAccion("CREAR_CONVOCATORIA");
        conf.setTargetId(0L);
        conf.setTitulo("Duplicar convocatoria en BORRADOR");
        conf.setDetalle("Se clonará \"" + match.getTitulo() + "\" como nuevo borrador:");
        conf.setDatosConvocatoria(datos);

        response.setAccion("CONFIRMAR_ACCION");
        response.setConfirmacionPendiente(conf);
        return objectMapper.writeValueAsString(Map.of("ok", true, "requiereConfirmacion", true, "origen", match.getTitulo(), "nuevoTitulo", nuevoTitulo));
    }

    private String ejecutarAbrirAgente(JsonNode args, User user, CopilotoResponse response) {
        if (user.getRol() != Rol.ADMIN && user.getRol() != Rol.DOCENTE) {
            return "{\"ok\":false,\"error\":\"Solo Docentes y Administradores pueden crear convocatorias con el Agente IA.\"}";
        }
        String prompt = args.path("promptInicial").asText("").trim();
        response.setAccion("ABRIR_AGENTE_CONVOCATORIA");
        response.setMensajeInicialAgente(prompt);
        return "{\"ok\":true,\"mensaje\":\"Transfiriendo al Agente IA de Convocatorias\"}";
    }

    private byte[] construirPdfTabla(String titulo, List<String> columnas, List<Map<String, Object>> filas) throws Exception {
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDType1Font fontBold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
            PDType1Font fontRegular = new PDType1Font(Standard14Fonts.FontName.HELVETICA);

            PDPage page = new PDPage(PDRectangle.LETTER);
            doc.addPage(page);
            PDPageContentStream cs = new PDPageContentStream(doc, page);

            float margin = 40;
            float y = page.getMediaBox().getHeight() - margin;
            float tableWidth = page.getMediaBox().getWidth() - (margin * 2);

            cs.beginText();
            cs.setFont(fontBold, 14);
            cs.newLineAtOffset(margin, y);
            cs.showText(limpiarTextoPdf(titulo));
            cs.endText();
            y -= 18;

            cs.beginText();
            cs.setFont(fontRegular, 9);
            cs.newLineAtOffset(margin, y);
            cs.showText("FICCT - UAGRM · Total de registros: " + (filas != null ? filas.size() : 0));
            cs.endText();
            y -= 22;

            List<String> cols = (columnas != null && !columnas.isEmpty()) ? columnas : List.of("Sin datos");
            int maxCols = Math.min(cols.size(), 6);
            float colWidth = tableWidth / maxCols;

            cs.setFont(fontBold, 8);
            for (int c = 0; c < maxCols; c++) {
                cs.beginText();
                cs.newLineAtOffset(margin + (c * colWidth), y);
                cs.showText(truncar(limpiarTextoPdf(cols.get(c)), 22));
                cs.endText();
            }
            y -= 14;

            cs.setFont(fontRegular, 8);
            if (filas != null) {
                int limit = Math.min(filas.size(), 250);
                for (int r = 0; r < limit; r++) {
                    if (y < margin + 20) {
                        cs.close();
                        page = new PDPage(PDRectangle.LETTER);
                        doc.addPage(page);
                        cs = new PDPageContentStream(doc, page);
                        y = page.getMediaBox().getHeight() - margin;
                        cs.setFont(fontRegular, 8);
                    }
                    Map<String, Object> row = filas.get(r);
                    for (int c = 0; c < maxCols; c++) {
                        Object val = row.get(cols.get(c));
                        String txt = val != null ? limpiarTextoPdf(String.valueOf(val)) : "-";
                        cs.beginText();
                        cs.newLineAtOffset(margin + (c * colWidth), y);
                        cs.showText(truncar(txt, 24));
                        cs.endText();
                    }
                    y -= 13;
                }
            }

            cs.close();
            doc.save(out);
            return out.toByteArray();
        }
    }

    private String limpiarTextoPdf(String s) {
        if (s == null) return "";
        String norm = Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        return norm.replaceAll("[^\\x20-\\x7E]", " ").trim();
    }

    private String truncar(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max - 2) + "..";
    }

    private String normalizar(String s) {
        if (s == null) return "";
        return Normalizer.normalize(s, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT)
                .trim();
    }

    private String validarRutaSegunRol(String ruta, User user) {
        if (ruta.isBlank() || !ruta.startsWith("/dashboard")) {
            return "Ruta inválida.";
        }
        Rol rol = user.getRol();
        if (ruta.startsWith("/dashboard/usuarios") && rol != Rol.ADMIN) {
            return "No tienes permisos para acceder a Gestión de Usuarios (solo Administradores).";
        }
        if ((ruta.startsWith("/dashboard/reportes") || ruta.startsWith("/dashboard/plantillas") || ruta.startsWith("/dashboard/convocatorias/nueva"))
                && rol != Rol.ADMIN && rol != Rol.DOCENTE) {
            return "No tienes permisos para acceder a esa sección (exclusiva para Docentes y Administradores).";
        }
        if (ruta.startsWith("/dashboard/jurado") && rol != Rol.JURADO && rol != Rol.ADMIN) {
            return "Esa sección es exclusiva para Jurados evaluadores.";
        }
        if (ruta.startsWith("/dashboard/mis-pendientes") && rol != Rol.ESTUDIANTE) {
            return "Mis Pendientes es vista de estudiante; usa consultar_mis_aulas_y_pendientes para ver tus aulas.";
        }
        return null;
    }

    private record TareaMatch(ConvocatoriaDTO area, TareaDTO tarea, int score) {}
}
