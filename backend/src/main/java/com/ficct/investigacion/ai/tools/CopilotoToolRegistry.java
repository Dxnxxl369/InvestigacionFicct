package com.ficct.investigacion.ai.tools;

import com.ficct.investigacion.model.Rol;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;
import java.util.Set;

@Component
public class CopilotoToolRegistry {

    public List<Map<String, Object>> obtenerToolsPorRamaYRol(String rama, Rol rol) {
        if ("CHARLA".equals(rama)) {
            return List.of();
        }

        Set<String> permitidasPorRol = switch (rol) {
            case ESTUDIANTE -> Set.of(
                    "consultar_mis_aulas_y_pendientes", "consultar_convocatorias", "consultar_detalle_convocatoria", "gestionar_grupos",
                    "buscar_biblioteca", "gestionar_notificaciones", "navegar_a"
            );
            case JURADO -> Set.of(
                    "consultar_mis_aulas_y_pendientes", "consultar_convocatorias", "consultar_detalle_convocatoria", "jurados_y_resumen_pdf",
                    "buscar_biblioteca", "gestionar_notificaciones", "navegar_a"
            );
            case DOCENTE -> Set.of(
                    "consultar_mis_aulas_y_pendientes", "consultar_convocatorias", "consultar_detalle_convocatoria", "navegar_a",
                    "gestionar_tarea_modulo", "marcar_tarea_biblioteca", "gestionar_convocatoria",
                    "gestionar_grupos", "gestionar_inscripciones",
                    "seguimiento_y_notas", "jurados_y_resumen_pdf",
                    "buscar_biblioteca", "gestionar_notificaciones",
                    "generar_reporte_pdf", "proponer_crear_convocatoria",
                    "editar_convocatoria", "duplicar_convocatoria", "designar_docentes_o_jurados"
            );
            case ADMIN -> Set.of(
                    "consultar_mis_aulas_y_pendientes", "consultar_convocatorias", "consultar_detalle_convocatoria", "navegar_a",
                    "gestionar_tarea_modulo", "marcar_tarea_biblioteca", "gestionar_convocatoria",
                    "gestionar_plantilla_tarea", "consultar_plantillas",
                    "asignar_plantilla_a_eventos", "gestionar_plantilla_estructura",
                    "gestionar_grupos",
                    "gestionar_inscripciones", "seguimiento_y_notas",
                    "jurados_y_resumen_pdf", "gestionar_usuarios_admin",
                    "buscar_biblioteca", "gestionar_notificaciones",
                    "generar_reporte_pdf", "proponer_crear_convocatoria",
                    "editar_convocatoria", "duplicar_convocatoria", "designar_docentes_o_jurados"
            );
        };

        Set<String> transversales = rol == Rol.JURADO
                ? Set.of("consultar_mis_aulas_y_pendientes", "consultar_convocatorias", "consultar_detalle_convocatoria",
                        "jurados_y_resumen_pdf", "buscar_biblioteca", "navegar_a")
                : Set.of("consultar_mis_aulas_y_pendientes", "consultar_convocatorias", "consultar_detalle_convocatoria",
                        "buscar_biblioteca", "navegar_a");

        Set<String> ramaTools = switch (rama) {
            case "AULAS_TAREAS" -> Set.of("consultar_mis_aulas_y_pendientes", "consultar_detalle_convocatoria", "gestionar_tarea_modulo", "marcar_tarea_biblioteca", "seguimiento_y_notas", "designar_docentes_o_jurados", "navegar_a");
            case "PLANTILLAS" -> Set.of("consultar_plantillas", "asignar_plantilla_a_eventos", "gestionar_plantilla_estructura", "gestionar_plantilla_tarea", "navegar_a");
            case "CONVOCATORIAS" -> Set.of("proponer_crear_convocatoria", "editar_convocatoria", "duplicar_convocatoria", "consultar_convocatorias", "consultar_detalle_convocatoria", "gestionar_convocatoria", "designar_docentes_o_jurados", "marcar_tarea_biblioteca", "consultar_plantillas", "navegar_a");
            case "GRUPOS_INSCRIPCIONES" -> Set.of("gestionar_grupos", "gestionar_inscripciones", "consultar_detalle_convocatoria", "designar_docentes_o_jurados", "navegar_a");
            case "JURADOS_REPORTES" -> Set.of("jurados_y_resumen_pdf", "generar_reporte_pdf", "seguimiento_y_notas", "consultar_mis_aulas_y_pendientes", "consultar_detalle_convocatoria", "designar_docentes_o_jurados", "navegar_a");
            default -> Set.of("buscar_biblioteca", "gestionar_notificaciones", "gestionar_usuarios_admin", "navegar_a");
        };

        return obtenerDefinicionTools().stream()
                .filter(t -> {
                    Object fnObj = t.get("function");
                    if (!(fnObj instanceof Map<?, ?> fnMap)) return false;
                    String name = String.valueOf(fnMap.get("name"));
                    return permitidasPorRol.contains(name)
                            && (ramaTools.contains(name) || transversales.contains(name));
                })
                .toList();
    }

    public List<Map<String, Object>> obtenerDefinicionTools() {
        return List.of(
                tool("consultar_mis_aulas_y_pendientes",
                        "Obtiene las aulas/convocatorias del usuario autenticado con la cantidad exacta de tareas pendientes o entregas por calificar según su rol.",
                        List.of(),
                        Map.of()),

                tool("navegar_a",
                        "Navega inmediatamente a una sección del dashboard autorizada para el rol del usuario.",
                        List.of("destino"),
                        Map.of(
                                "destino", Map.of(
                                        "type", "string",
                                        "enum", List.of("REPORTES", "CONVOCATORIAS", "AULAS", "PLANTILLAS", "USUARIOS", "BIBLIOTECA", "PERFIL", "JURADO", "MIS_PENDIENTES")
                                )
                        )),

                tool("gestionar_tarea_modulo",
                        "Busca una tarea o todas las tareas (en lote) dentro de los módulos/aulas y prepara una tarjeta de confirmación editable para habilitarlas, cerrarlas/deshabilitarlas o configurar sus 3 fechas.",
                        List.of("accion"),
                        Map.of(
                                "accion", Map.of("type", "string", "enum", List.of("HABILITAR", "DESHABILITAR", "EDITAR_FECHAS")),
                                "aplicarATodas", Map.of("type", "boolean"),
                                "tipoConvocatoria", Map.of("type", "string", "enum", List.of("FERIA", "HACKATHON", "CONCURSO", "INVESTIGACION", "TODAS")),
                                "tareaTitulo", Map.of("type", "string"),
                                "moduloNombre", Map.of("type", "string"),
                                "aulaNombre", Map.of("type", "string"),
                                "fechaHabilitacion", Map.of("type", "string"),
                                "fechaEntrega", Map.of("type", "string"),
                                "fechaCorte", Map.of("type", "string")
                        )),

                tool("marcar_tarea_biblioteca",
                        "Marca o desmarca una tarea específica de un módulo/aula para que sus entregas se publiquen automáticamente en la Biblioteca Virtual al finalizar la actividad (solo ADMIN o DOCENTE).",
                        List.of("tareaTitulo"),
                        Map.of(
                                "tareaTitulo", Map.of("type", "string"),
                                "aulaNombre", Map.of("type", "string"),
                                "moduloNombre", Map.of("type", "string"),
                                "publicar", Map.of("type", "boolean")
                        )),

                tool("consultar_convocatorias",
                        "Lista o cuenta convocatorias reales en la base de datos (ferias, hackathones, concursos, investigaciones) filtrando opcionalmente por tipo, estado o título.",
                        List.of(),
                        Map.of(
                                "tipoConvocatoria", Map.of("type", "string", "enum", List.of("FERIA", "HACKATHON", "CONCURSO", "INVESTIGACION", "TODAS")),
                                "estado", Map.of("type", "string", "enum", List.of("BORRADOR", "PUBLICADA", "FINALIZADA", "TODOS")),
                                "titulo", Map.of("type", "string")
                        )),

                tool("consultar_detalle_convocatoria",
                        "Obtiene la radiografía completa de una convocatoria específica (o de convocatoriaActiva en CONTEXTO_TRABAJO_ACTIVO): docentes a cargo, jurados designados, admitidos, solicitudes pendientes, grupos, módulos, tareas y entregas pendientes por revisar/calificar.",
                        List.of(),
                        Map.of(
                                "titulo", Map.of("type", "string", "description", "Título parcial o completo (opcional si ya hay convocatoriaActiva en CONTEXTO_TRABAJO_ACTIVO)")
                        )),

                tool("designar_docentes_o_jurados",
                        "Asigna o remueve docentes a cargo (solo ADMIN) o jurados evaluadores (ADMIN o DOCENTE) en una convocatoria o feria, mostrando tarjeta HITL con checkboxes para confirmar.",
                        List.of("rol"),
                        Map.of(
                                "accion", Map.of("type", "string", "enum", List.of("ASIGNAR", "REMOVER")),
                                "rol", Map.of("type", "string", "enum", List.of("DOCENTE", "JURADO")),
                                "aulaNombre", Map.of("type", "string", "description", "Nombre de la convocatoria (opcional si hay convocatoriaActiva en contexto)"),
                                "usuarioQuery", Map.of("type", "string", "description", "Nombre o correo opcional del docente o jurado; si se omite lista los disponibles")
                        )),

                tool("gestionar_convocatoria",
                        "Cambia el estado de una o varias convocatorias en lote (ej. pasar convocatorias de tipo INVESTIGACION, FERIA, HACKATHON o CONCURSO de PUBLICADA a BORRADOR, PUBLICADA, FINALIZADA o ARCHIVADA) con confirmación HITL.",
                        List.of("nuevoEstado"),
                        Map.of(
                                "nuevoEstado", Map.of("type", "string", "enum", List.of("BORRADOR", "PUBLICADA", "FINALIZADA", "ARCHIVADA")),
                                "tipoConvocatoria", Map.of("type", "string", "enum", List.of("FERIA", "HACKATHON", "CONCURSO", "INVESTIGACION", "TODAS")),
                                "estadoActual", Map.of("type", "string", "enum", List.of("BORRADOR", "PUBLICADA", "FINALIZADA")),
                                "titulo", Map.of("type", "string")
                        )),

                tool("editar_convocatoria",
                        "Edita título, descripción, fecha de cierre, modalidad, tamaño de equipo o foto de portada de una convocatoria existente, preparando tarjeta HITL para confirmar (solo ADMIN o DOCENTE). Si se omite tituloActual, usa convocatoriaActiva de CONTEXTO_TRABAJO_ACTIVO.",
                        List.of(),
                        Map.of(
                                "tituloActual", Map.of("type", "string"),
                                "nuevoTitulo", Map.of("type", "string"),
                                "descripcion", Map.of("type", "string"),
                                "fechaCierre", Map.of("type", "string", "description", "Formato YYYY-MM-DD"),
                                "tamanoEquipo", Map.of("type", "string"),
                                "modalidadInscripcion", Map.of("type", "string", "enum", List.of("INDIVIDUAL", "GRUPAL"))
                        )),

                tool("duplicar_convocatoria",
                        "Clona una convocatoria existente en estado BORRADOR con un nuevo título opcional y fecha de cierre opcional para una nueva gestión, con confirmación HITL (solo ADMIN o DOCENTE).",
                        List.of("tituloOrigen"),
                        Map.of(
                                "tituloOrigen", Map.of("type", "string"),
                                "nuevoTitulo", Map.of("type", "string"),
                                "fechaCierre", Map.of("type", "string", "description", "Formato YYYY-MM-DD")
                        )),

                tool("gestionar_plantilla_tarea",
                        "Prepara la edición de fechas o habilitación de una actividad dentro de una plantilla global (solo ADMIN).",
                        List.of("actividadTitulo"),
                        Map.of(
                                "plantillaNombre", Map.of("type", "string"),
                                "actividadTitulo", Map.of("type", "string"),
                                "habilitada", Map.of("type", "boolean"),
                                "fechaHabilitacion", Map.of("type", "string"),
                                "fechaEntrega", Map.of("type", "string"),
                                "fechaCorte", Map.of("type", "string")
                        )),

                tool("consultar_plantillas",
                        "Lista las plantillas globales existentes, sus tareas exactas y su orden de asignación. Si se pasa tipoConvocatoria (FERIA, HACKATHON, CONCURSO, INVESTIGACION), devuelve cuáles están asignadas en orden (1, 2...) y cuáles NO están asignadas.",
                        List.of(),
                        Map.of(
                                "plantillaNombre", Map.of("type", "string"),
                                "tipoConvocatoria", Map.of("type", "string", "enum", List.of("FERIA", "HACKATHON", "CONCURSO", "INVESTIGACION"))
                        )),

                tool("asignar_plantilla_a_eventos",
                        "Habilita, agrega, asigna o ordena una plantilla dentro de categorías globales (FERIA, HACKATHON, CONCURSO, INVESTIGACION) o en eventos específicos por nombre propio (solo ADMIN).",
                        List.of("plantillaNombre", "accion"),
                        Map.of(
                                "plantillaNombre", Map.of("type", "string", "description", "Nombre de la plantilla, ej. Presentación final"),
                                "accion", Map.of("type", "string", "enum", List.of("HABILITAR", "DESHABILITAR")),
                                "tipos", Map.of("type", "array", "items", Map.of("type", "string"), "description", "Usa FERIA, HACKATHON, CONCURSO o INVESTIGACION cuando pidan agregar/habilitar en una categoría."),
                                "orden", Map.of("type", "integer", "description", "Posición/orden 1-based opcional en la categoría (ej. 1 para primera posición)."),
                                "eventoNombre", Map.of("type", "string", "description", "SOLO usar si dan el título propio de una convocatoria específica (ej. ExpoFICCT). NUNCA poner aquí el nombre de la plantilla ni 'todas'.")
                        )),

                tool("gestionar_plantilla_estructura",
                        "Crea, renombra o elimina una plantilla, o agrega/elimina una TAREA dentro de una plantilla (solo ADMIN). NUNCA usar para asignar una plantilla a FERIA/HACKATHON/CONCURSO.",
                        List.of("accion", "plantillaNombre"),
                        Map.of(
                                "accion", Map.of("type", "string", "enum", List.of("CREAR_PLANTILLA", "RENOMBRAR_PLANTILLA", "ELIMINAR_PLANTILLA", "AGREGAR_TAREA", "ELIMINAR_TAREA")),
                                "plantillaNombre", Map.of("type", "string"),
                                "nuevoTitulo", Map.of("type", "string"),
                                "tareaTitulo", Map.of("type", "string"),
                                "tareas", Map.of("type", "array", "items", Map.of("type", "string"))
                        )),

                tool("gestionar_grupos",
                        "Consulta los grupos/equipos de una actividad (mi grupo, cupos disponibles, estudiantes sin grupo) o prepara la generación en lote de grupos (solo ADMIN/DOCENTE).",
                        List.of("accion"),
                        Map.of(
                                "accion", Map.of("type", "string", "enum", List.of("VER_GRUPOS", "ESTUDIANTES_SIN_GRUPO", "GENERAR_LOTE")),
                                "aulaNombre", Map.of("type", "string"),
                                "cantidad", Map.of("type", "integer"),
                                "cupoMaximo", Map.of("type", "integer")
                        )),

                tool("gestionar_inscripciones",
                        "Lista inscripciones pendientes de aprobar en una convocatoria y prepara tarjeta con checkboxes para aceptar o rechazar en lote (solo ADMIN/DOCENTE).",
                        List.of("accion"),
                        Map.of(
                                "accion", Map.of("type", "string", "enum", List.of("LISTAR_PENDIENTES", "APROBAR_PENDIENTES", "RECHAZAR_PENDIENTES")),
                                "aulaNombre", Map.of("type", "string")
                        )),

                tool("seguimiento_y_notas",
                        "Consulta qué estudiantes/grupos faltan por entregar una tarea o exporta la planilla de notas en CSV/Excel (solo lectura/exportación, nunca califica).",
                        List.of("accion"),
                        Map.of(
                                "accion", Map.of("type", "string", "enum", List.of("QUIEN_FALTA", "EXPORTAR_NOTAS")),
                                "aulaNombre", Map.of("type", "string"),
                                "tareaTitulo", Map.of("type", "string")
                        )),

                tool("jurados_y_resumen_pdf",
                        "Para JURADO: lista sus proyectos asignados (pendientes o evaluados) con botón al Panel de Evaluación, o resume el PDF de un proyecto asignado SIN calificar ni sugerir nota. Para ADMIN/DOCENTE: consulta jurados y evaluaciones de una convocatoria.",
                        List.of("accion"),
                        Map.of(
                                "accion", Map.of("type", "string", "enum", List.of("ESTADO_JURADOS", "RESUMIR_ENTREGA")),
                                "filtro", Map.of("type", "string", "enum", List.of("TODOS", "PENDIENTES", "EVALUADOS")),
                                "aulaNombre", Map.of("type", "string"),
                                "grupoNombre", Map.of("type", "string")
                        )),

                tool("gestionar_usuarios_admin",
                        "Solo ADMIN: obtiene estadísticas por rol, busca usuarios o prepara tarjeta de confirmación para suspender, reactivar o cambiar rol.",
                        List.of("accion"),
                        Map.of(
                                "accion", Map.of("type", "string", "enum", List.of("ESTADISTICAS", "BUSCAR", "SUSPENDER", "ACTIVAR", "CAMBIAR_ROL")),
                                "usuarioQuery", Map.of("type", "string"),
                                "nuevoRol", Map.of("type", "string", "enum", List.of("ADMIN", "DOCENTE", "JURADO", "ESTUDIANTE"))
                        )),

                tool("buscar_biblioteca",
                        "Busca proyectos y documentos académicos en la Biblioteca de la FICCT.",
                        List.of("consulta"),
                        Map.of(
                                "consulta", Map.of("type", "string"),
                                "area", Map.of("type", "string")
                        )),

                tool("gestionar_notificaciones",
                        "Resume las notificaciones recientes sin leer o las marca todas como leídas.",
                        List.of("accion"),
                        Map.of(
                                "accion", Map.of("type", "string", "enum", List.of("RESUMEN", "MARCAR_LEIDAS"))
                        )),

                tool("generar_reporte_pdf",
                        "Genera un reporte PDF descargable SOLO cuando el usuario pide explícitamente un reporte, tabla o PDF (ADMIN/DOCENTE). NO usar para preguntas informativas simples.",
                        List.of("consultaNatural"),
                        Map.of(
                                "consultaNatural", Map.of("type", "string")
                        )),

                tool("proponer_crear_convocatoria",
                        "Crea o actualiza incrementalmente un borrador de convocatoria en el chat (fusión con BORRADOR_CONVOCATORIA_ACTIVO). Todos los campos son opcionales: pasa solo los datos nuevos o modificados dictados por el usuario (solo ADMIN o DOCENTE).",
                        List.of(),
                        Map.of(
                                "titulo", Map.of("type", "string"),
                                "descripcion", Map.of("type", "string"),
                                "tipo", Map.of("type", "string", "enum", List.of("FERIA", "HACKATHON", "CONCURSO", "INVESTIGACION")),
                                "modalidadInscripcion", Map.of("type", "string", "enum", List.of("INDIVIDUAL", "GRUPAL")),
                                "fechaCierre", Map.of("type", "string", "description", "Formato YYYY-MM-DD"),
                                "tamanoEquipo", Map.of("type", "string", "description", "Ej. 30 equipos o hasta 4 integrantes"),
                                "maxIntegrantesFeria", Map.of("type", "integer"),
                                "plantillaNombre", Map.of("type", "string"),
                                "estadoDestino", Map.of("type", "string", "enum", List.of("PUBLICADA", "BORRADOR")),
                                "requisitos", Map.of("type", "array", "items", Map.of("type", "string"))
                        )),

                tool("abrir_agente_convocatorias",
                        "Transfiere al usuario al Agente IA especializado para crear o redactar una nueva convocatoria, feria, hackathon, concurso o investigación (solo ADMIN o DOCENTE).",
                        List.of(),
                        Map.of(
                                "promptInicial", Map.of("type", "string")
                        ))
        );
    }

    private Map<String, Object> tool(String name, String description, List<String> required, Map<String, Object> properties) {
        return Map.of(
                "type", "function",
                "function", Map.of(
                        "name", name,
                        "description", description,
                        "parameters", Map.of(
                                "type", "object",
                                "required", required,
                                "properties", properties
                        )
                )
        );
    }
}
