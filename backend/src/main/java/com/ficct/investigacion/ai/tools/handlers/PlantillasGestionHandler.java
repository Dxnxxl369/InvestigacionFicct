package com.ficct.investigacion.ai.tools.handlers;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ficct.investigacion.dto.CopilotoDTO.ConfirmacionPendiente;
import com.ficct.investigacion.dto.CopilotoDTO.CopilotoResponse;
import com.ficct.investigacion.dto.CopilotoDTO.ItemConfirmacion;
import com.ficct.investigacion.model.Rol;
import com.ficct.investigacion.model.User;
import com.ficct.investigacion.service.PlantillaService;
import com.ficct.investigacion.service.PlantillaService.ActividadDatos;
import com.ficct.investigacion.service.PlantillaService.PlantillaDatos;
import org.springframework.stereotype.Component;

import java.text.Normalizer;
import java.util.*;

@Component
public class PlantillasGestionHandler {

    private final PlantillaService plantillaService;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public PlantillasGestionHandler(PlantillaService plantillaService) {
        this.plantillaService = plantillaService;
    }

    public String consultar(JsonNode args) throws Exception {
        String filtroNombre = normalizar(args.path("plantillaNombre").asText(""));
        List<PlantillaDatos> plantillas = plantillaService.listar();
        List<Map<String, Object>> resultado = new ArrayList<>();
        for (PlantillaDatos plantilla : plantillas) {
            if (!filtroNombre.isBlank() && !normalizar(plantilla.titulo()).contains(filtroNombre)) continue;
            resultado.add(resumirPlantilla(plantilla, null));
        }
        String resumen = resultado.stream()
                .map(p -> p.get("titulo") + " (" + p.get("totalTareas") + " tarea(s))")
                .reduce((a, b) -> a + "; " + b).orElse("ninguna");
        return objectMapper.writeValueAsString(Map.of(
                "ok", true,
                "resumenTexto", "Tienes " + resultado.size() + " plantilla(s): " + resumen + ".",
                "totalPlantillas", plantillas.size(),
                "coincidencias", resultado.size(),
                "plantillas", resultado
        ));
    }
    private Map<String, Object> resumirPlantilla(PlantillaDatos p, Integer orden) {
        List<String> tareas = new ArrayList<>();
        if (p.actividades() != null) {
            for (ActividadDatos a : p.actividades()) {
                tareas.add(a.titulo());
            }
        }
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", p.id());
        map.put("titulo", p.titulo());
        map.put("totalTareas", tareas.size());
        map.put("tareas", tareas);
        return map;
    }

    public String gestionarEstructura(JsonNode args, User user, CopilotoResponse response) throws Exception {
        if (user.getRol() != Rol.ADMIN) {
            return "{\"ok\":false,\"error\":\"Solo Administradores pueden crear, editar o eliminar plantillas.\"}";
        }

        String accion = args.path("accion").asText("").toUpperCase(Locale.ROOT);
        String plantillaNombre = args.path("plantillaNombre").asText("").trim();
        String nuevoTitulo = args.path("nuevoTitulo").asText("").trim();
        String tareaTitulo = args.path("tareaTitulo").asText("").trim();

        ConfirmacionPendiente conf = new ConfirmacionPendiente();
        conf.setTipoAccion("GESTIONAR_PLANTILLA_ESTRUCTURA");

        switch (accion) {
            case "CREAR_PLANTILLA" -> {
                String nombre = !nuevoTitulo.isBlank() ? nuevoTitulo : plantillaNombre;
                if (nombre.isBlank()) return "{\"ok\":false,\"error\":\"Indica el nombre de la nueva plantilla.\"}";
                List<String> tareasList = new ArrayList<>();
                if (args.path("tareas").isArray()) {
                    for (JsonNode t : args.path("tareas")) {
                        if (!t.asText("").isBlank()) tareasList.add(t.asText("").trim());
                    }
                }
                conf.setTargetId(0L);
                conf.setValorTexto("CREAR_PLANTILLA::" + nombre + "::" + String.join("||", tareasList));
                conf.setTitulo("Crear plantilla \"" + nombre + "\"");
                conf.setDetalle(tareasList.isEmpty() ? "Plantilla vacÃ­a lista para configurar." : "Tareas iniciales: " + String.join(", ", tareasList));
            }
            case "RENOMBRAR_PLANTILLA", "ELIMINAR_PLANTILLA", "AGREGAR_TAREA", "ELIMINAR_TAREA" -> {
                PlantillaDatos p = plantillaService.listar().stream()
                        .filter(x -> normalizar(x.titulo()).contains(normalizar(plantillaNombre)))
                        .findFirst()
                        .orElse(null);
                if (p == null) return "{\"ok\":false,\"error\":\"No encontrÃ© la plantilla '" + plantillaNombre + "'.\"}";
                conf.setTargetId(p.id());
                if ("RENOMBRAR_PLANTILLA".equals(accion)) {
                    if (nuevoTitulo.isBlank()) return "{\"ok\":false,\"error\":\"Indica el nuevo tÃ­tulo para la plantilla.\"}";
                    conf.setValorTexto("RENOMBRAR_PLANTILLA::" + nuevoTitulo);
                    conf.setTitulo("Renombrar plantilla \"" + p.titulo() + "\"");
                    conf.setDetalle("Nuevo nombre: \"" + nuevoTitulo + "\"");
                } else if ("ELIMINAR_PLANTILLA".equals(accion)) {
                    conf.setValorTexto("ELIMINAR_PLANTILLA::");
                    conf.setTitulo("Eliminar plantilla \"" + p.titulo() + "\"");
                    conf.setDetalle("Se quitarÃ¡ la plantilla del catÃ¡logo global.");
                } else if ("AGREGAR_TAREA".equals(accion)) {
                    if (tareaTitulo.isBlank()) return "{\"ok\":false,\"error\":\"Indica el tÃ­tulo de la tarea a agregar.\"}";
                    conf.setValorTexto("AGREGAR_TAREA::" + tareaTitulo);
                    conf.setTitulo("Agregar tarea a \"" + p.titulo() + "\"");
                    conf.setDetalle("Nueva tarea: \"" + tareaTitulo + "\"");
                } else {
                    if (tareaTitulo.isBlank()) return "{\"ok\":false,\"error\":\"Indica el tÃ­tulo de la tarea a eliminar.\"}";
                    conf.setValorTexto("ELIMINAR_TAREA::" + tareaTitulo);
                    conf.setTitulo("Eliminar tarea de \"" + p.titulo() + "\"");
                    conf.setDetalle("Tarea a quitar: \"" + tareaTitulo + "\"");
                }
            }
            default -> {
                return "{\"ok\":false,\"error\":\"AcciÃ³n de plantilla no reconocida.\"}";
            }
        }

        response.setAccion("CONFIRMAR_ACCION");
        response.setConfirmacionPendiente(conf);
        return objectMapper.writeValueAsString(Map.of("ok", true, "requiereConfirmacion", true, "titulo", conf.getTitulo()));
    }

    private String normalizar(String s) {
        if (s == null) return "";
        return Normalizer.normalize(s, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT)
                .trim();
    }
}
