package com.ficct.investigacion.ai.tools.handlers;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ficct.investigacion.ai.harness.CopilotoContextResolver;
import com.ficct.investigacion.dto.ConvocatoriaDTO;
import com.ficct.investigacion.dto.CopilotoDTO.CopilotoResponse;
import com.ficct.investigacion.dto.CopilotoDTO.OpcionNavegacion;
import com.ficct.investigacion.dto.EntregaTareaDTO;
import com.ficct.investigacion.dto.JuradosConvocatoriaDTO;
import com.ficct.investigacion.dto.TareaDTO;
import com.ficct.investigacion.model.Rol;
import com.ficct.investigacion.model.User;
import com.ficct.investigacion.service.EvaluacionJuradoService;
import com.ficct.investigacion.service.JuradoAsignacionService;
import com.ficct.investigacion.service.StorageService;
import com.ficct.investigacion.service.TareaService;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.stereotype.Component;

import java.text.Normalizer;
import java.util.*;

/**
 * Handler de apoyo a Jurados y Docentes (SOLO lectura, asignacion y resumen de PDFs).
 * Prohibido asignar o modificar calificaciones desde el agente.
 */
@Component
public class JuradosEvaluacionHandler {

    private final JuradoAsignacionService juradoAsignacionService;
    private final EvaluacionJuradoService evaluacionJuradoService;
    private final TareaService tareaService;
    private final CopilotoContextResolver contextResolver;
    private final StorageService storageService;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public JuradosEvaluacionHandler(JuradoAsignacionService juradoAsignacionService,
                                    EvaluacionJuradoService evaluacionJuradoService,
                                    TareaService tareaService,
                                    CopilotoContextResolver contextResolver,
                                    StorageService storageService) {
        this.juradoAsignacionService = juradoAsignacionService;
        this.evaluacionJuradoService = evaluacionJuradoService;
        this.tareaService = tareaService;
        this.contextResolver = contextResolver;
        this.storageService = storageService;
    }

    public String ejecutar(JsonNode args, User user, String rutaActual, CopilotoResponse response) throws Exception {
        String accion = args.path("accion").asText("ESTADO_JURADOS").trim().toUpperCase(Locale.ROOT);
        String aulaNombre = args.path("aulaNombre").asText("").trim();

        if ("RESUMIR_ENTREGA".equals(accion)) {
            return resumirEntregaPdf(args, user, rutaActual);
        }

        if (user.getRol() == Rol.JURADO) {
            String filtro = args.path("filtro").asText("TODOS").trim().toUpperCase(Locale.ROOT);
            var grupos = evaluacionJuradoService.misGrupos(user.getEmail());
            long totalEvaluados = grupos.stream().filter(g -> g.evaluado()).count();
            long totalPendientes = grupos.size() - totalEvaluados;

            List<Map<String, Object>> lista = grupos.stream()
                    .filter(g -> switch (filtro) {
                        case "PENDIENTES" -> !g.evaluado();
                        case "EVALUADOS" -> g.evaluado();
                        default -> true;
                    })
                    .map(g -> {
                        Map<String, Object> item = new LinkedHashMap<>();
                        item.put("convocatoriaId", g.convocatoriaId());
                        item.put("convocatoria", g.convocatoriaTitulo());
                        item.put("codigo", g.codigo() != null ? g.codigo() : "");
                        item.put("nombre", g.nombre());
                        item.put("tipo", g.tipo());
                        item.put("evaluado", g.evaluado());
                        item.put("estado", g.evaluado() ? "Evaluado" : "Pendiente de evaluación");
                        return item;
                    })
                    .toList();

            response.setOpciones(List.of(new OpcionNavegacion(
                    "Abrir Panel de Evaluación",
                    grupos.size() + " proyecto(s) asignado(s)",
                    "/dashboard/jurado",
                    totalPendientes + " pendiente(s)",
                    "NAVEGAR"
            )));
            response.setAccion("MOSTRAR_OPCIONES");

            return objectMapper.writeValueAsString(Map.of(
                    "ok", true,
                    "filtroAplicado", filtro,
                    "totalAsignados", grupos.size(),
                    "pendientes", totalPendientes,
                    "evaluados", totalEvaluados,
                    "proyectos", lista
            ));
        }

        if (user.getRol() != Rol.ADMIN && user.getRol() != Rol.DOCENTE) {
            return "{\"ok\":false,\"error\":\"Solo Jurados, Docentes o Administradores pueden consultar evaluaciones.\"}";
        }

        ConvocatoriaDTO area = contextResolver.resolverConvocatoria(aulaNombre, rutaActual, user);
        if (area == null) {
            return "{\"ok\":false,\"error\":\"Indica el nombre de la convocatoria para revisar los jurados.\"}";
        }

        JuradosConvocatoriaDTO datos = juradoAsignacionService.listar(area.getId(), user.getEmail());
        response.setOpciones(List.of(new OpcionNavegacion(
                "Gestionar Jurados en " + area.getTitulo(),
                datos.jurados().size() + " jurado(s) · " + datos.proyectos().size() + " proyecto/grupo(s)",
                "/dashboard/convocatorias/" + area.getId() + "?tab=jurados",
                "Abrir",
                "NAVEGAR"
        )));
        response.setAccion("MOSTRAR_OPCIONES");

        return objectMapper.writeValueAsString(Map.of(
                "ok", true,
                "actividad", area.getTitulo(),
                "totalJurados", datos.jurados().size(),
                "totalGrupos", datos.proyectos().size()
        ));
    }

    private String resumirEntregaPdf(JsonNode args, User user, String rutaActual) throws Exception {
        if (user.getRol() == Rol.ESTUDIANTE) {
            return "{\"ok\":false,\"error\":\"Solo Jurados, Docentes o Administradores pueden solicitar resúmenes de entregas.\"}";
        }

        String grupoQuery = normalizar(args.path("grupoNombre").asText(""));
        String aulaNombre = args.path("aulaNombre").asText("").trim();

        List<Long> convocatoriaIds = new ArrayList<>();
        ConvocatoriaDTO area = contextResolver.resolverConvocatoria(aulaNombre, rutaActual, user);
        if (area != null) {
            convocatoriaIds.add(area.getId());
        } else if (user.getRol() == Rol.JURADO) {
            evaluacionJuradoService.misGrupos(user.getEmail()).stream()
                    .map(EvaluacionJuradoService.GrupoAsignado::convocatoriaId)
                    .distinct()
                    .forEach(convocatoriaIds::add);
        }
        if (convocatoriaIds.isEmpty()) {
            return "{\"ok\":false,\"error\":\"Indica la convocatoria o proyecto donde está la entrega.\"}";
        }

        EntregaTareaDTO encontrada = null;
        String pdfUrlEncontrada = null;

        for (Long convId : convocatoriaIds) {
            List<TareaDTO> tareas = new ArrayList<>(tareaService.listarPorConvocatoria(convId, user.getEmail()));
            // Priorizar tareas marcadas para Biblioteca (documento final)
            tareas.sort(Comparator.comparing(TareaDTO::isPublicarEnBiblioteca).reversed());

            for (TareaDTO t : tareas) {
                try {
                    List<EntregaTareaDTO> entregas = tareaService.listarEntregasPorTarea(t.getId(), user.getEmail());
                    for (EntregaTareaDTO e : entregas) {
                        String pdfUrl = primerPdfUrl(e.getArchivoUrl());
                        if (pdfUrl == null) continue;
                        if (grupoQuery.isBlank()
                                || (e.getGrupoNombre() != null && normalizar(e.getGrupoNombre()).contains(grupoQuery))
                                || (e.getEstudianteNombre() != null && normalizar(e.getEstudianteNombre()).contains(grupoQuery))) {
                            encontrada = e;
                            pdfUrlEncontrada = pdfUrl;
                            break;
                        }
                    }
                } catch (Exception ignored) {}
                if (encontrada != null) break;
            }
            if (encontrada != null) break;
        }

        if (encontrada == null || pdfUrlEncontrada == null) {
            return "{\"ok\":false,\"error\":\"No encontré ninguna entrega PDF que coincida para resumir.\"}";
        }

        String textoExtraido = extraerTextoPdf(pdfUrlEncontrada);
        if (textoExtraido.isBlank()) {
            return "{\"ok\":false,\"error\":\"El PDF no contiene texto seleccionable o no está disponible.\"}";
        }

        return objectMapper.writeValueAsString(Map.of(
                "ok", true,
                "instruccion", "Resume brevemente los puntos clave del documento sin asignar ni sugerir ninguna nota numérica.",
                "grupo", encontrada.getGrupoNombre() != null ? encontrada.getGrupoNombre() : encontrada.getEstudianteNombre(),
                "tarea", encontrada.getTareaTitulo() != null ? encontrada.getTareaTitulo() : "",
                "extractoPdf", textoExtraido
        ));
    }

    private String primerPdfUrl(String archivoUrl) {
        if (archivoUrl == null || archivoUrl.isBlank()) return null;
        for (String parte : archivoUrl.split(",")) {
            String p = parte.trim();
            if (p.toLowerCase(Locale.ROOT).contains(".pdf")) return p;
        }
        return null;
    }

    private String extraerTextoPdf(String archivoUrl) {
        try {
            String limpio = archivoUrl.trim();
            int idx = limpio.lastIndexOf("/api/uploads/");
            String nombreArchivo = idx >= 0 ? limpio.substring(idx + "/api/uploads/".length()) : limpio;
            if (nombreArchivo.contains("?")) {
                nombreArchivo = nombreArchivo.substring(0, nombreArchivo.indexOf('?'));
            }
            if (nombreArchivo.contains("/")) {
                nombreArchivo = nombreArchivo.substring(nombreArchivo.lastIndexOf('/') + 1);
            }
            byte[] bytes = storageService.readBytes("uploads/" + nombreArchivo);
            if (bytes == null || bytes.length == 0) return "";

            try (PDDocument doc = Loader.loadPDF(bytes)) {
                PDFTextStripper stripper = new PDFTextStripper();
                stripper.setEndPage(Math.min(5, doc.getNumberOfPages()));
                String text = stripper.getText(doc).replaceAll("\\s+", " ").trim();
                return text.length() > 3000 ? text.substring(0, 3000) : text;
            }
        } catch (Exception e) {
            return "";
        }
    }

    private String normalizar(String s) {
        if (s == null) return "";
        return Normalizer.normalize(s, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT)
                .trim();
    }
}
