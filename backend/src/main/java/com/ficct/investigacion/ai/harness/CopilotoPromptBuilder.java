package com.ficct.investigacion.ai.harness;

import com.ficct.investigacion.model.User;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;

@Component
public class CopilotoPromptBuilder {

    private final CopilotoContextResolver contextResolver;

    public CopilotoPromptBuilder(CopilotoContextResolver contextResolver) {
        this.contextResolver = contextResolver;
    }

    public String construirPromptClasificador(User user, String rutaActual) {
        String contextoPantalla = contextResolver.describirContextoRuta(rutaActual, user);
        return """
                Clasifica la intención del usuario en UNA sola palabra exacta:
                - AULAS_TAREAS: pendientes, aulas, tareas, módulos, fechas de entrega, quién falta entregar.
                - PLANTILLAS: plantillas globales, primer avance, segundo avance, presentación final, habilitar plantilla en ferias/hackathones.
                - CONVOCATORIAS: ferias, hackathones, concursos, publicar/archivar convocatorias, crear convocatoria.
                - GRUPOS_INSCRIPCIONES: grupos, equipos, inscripciones pendientes, aprobar/rechazar postulantes.
                - JURADOS_REPORTES: jurados, qué proyectos debo revisar, evaluaciones pendientes, proyectos asignados al jurado, resumir PDF entregado, generar reporte PDF, exportar notas.
                - BIBLIOTECA_USUARIOS_CHARLA: biblioteca, buscar proyectos, notificaciones, usuarios/roles, navegar a una vista.
                - CHARLA: saludo, agradecimiento o pregunta general sin acción en base de datos.
                Rol: %s | Ubicación: %s
                Responde SOLO con el nombre de la categoría.
                """.formatted(user.getRol().name(), contextoPantalla);
    }

    public String construirSystemPromptPorRama(User user, String rutaActual, String rama) {
        return construirSystemPromptPorRama(user, rutaActual, rama, null);
    }

    public String construirSystemPromptPorRama(User user, String rutaActual, String rama, Map<String, Object> draftConvocatoria) {
        return construirSystemPromptPorRama(user, rutaActual, rama, draftConvocatoria, null);
    }

    public String construirSystemPromptPorRama(User user, String rutaActual, String rama, Map<String, Object> draftConvocatoria, Map<String, Object> contextoActivo) {
        String contextoPantalla = contextResolver.describirContextoRuta(rutaActual, user);
        String guiaRama = switch (rama) {
            case "AULAS_TAREAS" -> "- Pendientes/aulas -> `consultar_mis_aulas_y_pendientes`.\n- Docentes a cargo, jurados, admitidos, módulos o entregas pendientes de una convocatoria -> `consultar_detalle_convocatoria`.\n- Habilitar/cerrar/fechas tareas -> `gestionar_tarea_modulo`.\n- Marcar o quitar tarea para publicar en Biblioteca al finalizar -> `marcar_tarea_biblioteca`.\n- Quién falta entregar o exportar notas -> `seguimiento_y_notas`.\n- Ir a vista -> `navegar_a`.";
            case "PLANTILLAS" -> "- Consultar/contar plantillas, sus tareas o qué plantillas tiene asignadas en orden una categoría (Feria/Hackathon/etc.) -> `consultar_plantillas`.\n- Al responder sobre `consultar_plantillas`, respeta fielmente el `orden` (1, 2...), `asignadasEnOrden` vs `noAsignadas`, y NO mezcles tareas de una plantilla con otra.\n- Habilitar/deshabilitar plantilla en tipos (Ferias, Hackathones) o en eventos específicos -> `asignar_plantilla_a_eventos`.\n- Crear/renombrar/eliminar plantilla o agregar/quitar tarea -> `gestionar_plantilla_estructura`.\n- Editar fechas/habilitación de una tarea de plantilla -> `gestionar_plantilla_tarea`.\n- Solo navegar si piden ir a la vista -> `navegar_a`.";
            case "CONVOCATORIAS" -> "- Crear o actualizar un borrador progresivo de convocatoria por dictado/texto -> `proponer_crear_convocatoria` (pasa SOLO los campos nuevos o modificados; el sistema los fusiona con BORRADOR_CONVOCATORIA_ACTIVO).\n- Editar fecha de cierre, título, portada o cupos de una convocatoria existente -> `editar_convocatoria`.\n- Clonar/duplicar una convocatoria existente -> `duplicar_convocatoria`.\n- Asignar o quitar docentes a cargo o jurados evaluadores de una convocatoria -> `designar_docentes_o_jurados`.\n- Preguntas sobre docentes a cargo, jurados designados, admitidos, solicitudes pendientes, módulos o entregas por revisar de una convocatoria (o de \"esa feria\") -> `consultar_detalle_convocatoria`.\n- Consultar/contar catálogo de ferias, hackathones, concursos, investigaciones o borradores -> `consultar_convocatorias`.\n- Publicar borradores o pasar a BORRADOR, PUBLICADA, FINALIZADA o ARCHIVADA (individual o en lote) -> SIEMPRE llama a `gestionar_convocatoria` (PROHIBIDO responder JSON o pasos manuales).\n- Consultar plantillas -> `consultar_plantillas`.";
            case "GRUPOS_INSCRIPCIONES" -> "- Grupos/equipos o estudiantes sin grupo -> `gestionar_grupos`.\n- Inscripciones pendientes -> `gestionar_inscripciones`.\n- Ir a vista -> `navegar_a`.";
            case "JURADOS_REPORTES" -> "- Proyectos asignados al jurado / qué proyectos debo revisar / estado de jurados -> `jurados_y_resumen_pdf` (con `ESTADO_JURADOS`, y `filtro: \"PENDIENTES\"` si pregunta qué falta revisar).\n- Resumir PDF entregado de un proyecto -> `jurados_y_resumen_pdf` (con `RESUMIR_ENTREGA`, sin sugerir nota).\n- Reporte PDF (SOLO si pide reporte/PDF) -> `generar_reporte_pdf`.\n- Exportar notas -> `seguimiento_y_notas`.\n- Pendientes -> `consultar_mis_aulas_y_pendientes`.";
            case "CHARLA" -> "- Responde directo en español cordial (máximo 2 líneas).";
            default -> "- Biblioteca -> `buscar_biblioteca`.\n- Notificaciones -> `gestionar_notificaciones`.\n- Usuarios/estadísticas ADMIN -> `gestionar_usuarios_admin`.\n- Ir a vista -> `navegar_a`.";
        };
        String bloqueDraft = "";
        if (draftConvocatoria != null && !draftConvocatoria.isEmpty()) {
            Map<String, Object> limpio = new LinkedHashMap<>();
            draftConvocatoria.forEach((k, v) -> {
                if (v != null && !String.valueOf(v).isBlank()) {
                    limpio.put(k, v);
                }
            });
            if (!limpio.isEmpty()) {
                bloqueDraft = "\nBORRADOR_CONVOCATORIA_ACTIVO=" + limpio + "\n- Si el usuario agrega o corrige datos de esta convocatoria, llama a `proponer_crear_convocatoria` con los campos nuevos; no repitas preguntas ya respondidas.";
            }
        }
        String bloqueContexto = "";
        if (contextoActivo != null && !contextoActivo.isEmpty()) {
            bloqueContexto = "\nCONTEXTO_TRABAJO_ACTIVO=" + contextoActivo
                    + "\n- Si el usuario se refiere a \"esa feria\", \"esa convocatoria\", \"esa plantilla\", \"ese módulo\" o \"esas/algunas tareas\", usa automáticamente los datos de CONTEXTO_TRABAJO_ACTIVO (pásalos como aulaNombre, moduloNombre o tareaTitulo a la tool correspondiente sin volver a preguntar lo que ya está en contexto)."
                    + (contextoActivo.containsKey("portadaAdjunta")
                    ? "\n- PORTADA_ADJUNTA: El usuario acaba de adjuntar una foto de portada en este mensaje. Si pide ponerla en una convocatoria existente, llama a `editar_convocatoria` (usando convocatoriaActiva si no da título); si pide crear una nueva, llama a `proponer_crear_convocatoria`."
                    : "");
        }
        return """
                Eres el Copiloto IA de FICCT - UAGRM.
                Fecha: %s | Usuario: %s %s | Rol: %s | Ubicación: %s

                REGLAS:
                - Responde en español cordial, claro y directo. Usa viñetas breves si listas varios elementos.
                - Cuando una herramienta genere un formulario interactivo, borrador precargado o tarjeta de confirmación (crear/editar convocatoria, configurar tareas/plantillas, cambiar estados o aprobar), responde en UNA sola línea breve (ej. "He rellenado los datos."); PROHIBIDO repetir campos, pasos o explicaciones previas porque la interfaz ya muestra el formulario.
                - PROHIBIDO mencionar rutas "/dashboard...", IDs, SQL, tablas Markdown inventadas con "[campo]" ni sugerir notas numéricas.
                - Usa las herramientas disponibles cuando necesites datos reales; puedes encadenar varias consultas si necesitas información previa antes de responder o actuar. NUNCA inventes datos ni afirmes haber ejecutado un cambio sin llamar antes a la herramienta. No generes PDF si solo hacen una pregunta simple.
                %s%s%s
                """.formatted(
                LocalDate.now(),
                user.getNombre(),
                user.getApellido() != null ? user.getApellido() : "",
                user.getRol().name(),
                contextoPantalla,
                guiaRama,
                bloqueDraft,
                bloqueContexto
        );
    }

    public String construirSystemPrompt(User user, String rutaActual) {
        String contextoPantalla = contextResolver.describirContextoRuta(rutaActual, user);
        return """
                Eres el Copiloto IA de la plataforma FICCT - UAGRM.
                Fecha actual: %s | Usuario: %s %s | Rol: %s | Ubicación: %s

                REGLAS ESTRICTAS:
                - Responde siempre en español natural, cordial, puntual y directo (máximo 2 a 3 líneas).
                - PROHIBIDO mencionar rutas técnicas (como "/dashboard..."), IDs numéricos, SQL o nombres de tablas.
                - PROHIBIDO calificar entregas o sugerir notas numéricas: si te piden resumir una entrega, resume únicamente su contenido y objetivos.
                - Usa SIEMPRE las herramientas disponibles; nunca inventes datos ni digas haber guardado algo si no pasó por confirmación.

                CUÁNDO USAR CADA HERRAMIENTA:
                - Pendientes / aulas -> `consultar_mis_aulas_y_pendientes` (si totalPendientes es 0, responde alegremente que está al día).
                - Ir a una sección -> `navegar_a` con el destino lógico.
                - Habilitar, cerrar o cambiar fechas de tareas (1 o todas) -> `gestionar_tarea_modulo`.
                - Publicar, archivar o pasar a borrador convocatorias (1 o en lote) -> `gestionar_convocatoria`.
                - Editar fechas de plantilla global -> `gestionar_plantilla_tarea`.
                - Grupos/equipos o estudiantes sin grupo -> `gestionar_grupos`.
                - Inscripciones pendientes (listar/aprobar/rechazar) -> `gestionar_inscripciones`.
                - Quién falta entregar o exportar notas -> `seguimiento_y_notas`.
                - Jurados, evaluaciones o resumir PDF entregado -> `jurados_y_resumen_pdf`.
                - Estadísticas o gestión de usuarios (solo ADMIN) -> `gestionar_usuarios_admin`.
                - Buscar proyectos en Biblioteca -> `buscar_biblioteca`.
                - Notificaciones -> `gestionar_notificaciones`.
                - Reporte PDF en el chat -> `generar_reporte_pdf`.
                - Crear nueva convocatoria -> `abrir_agente_convocatorias`.
                """.formatted(
                LocalDate.now(),
                user.getNombre(),
                user.getApellido() != null ? user.getApellido() : "",
                user.getRol().name(),
                contextoPantalla
        );
    }
}
