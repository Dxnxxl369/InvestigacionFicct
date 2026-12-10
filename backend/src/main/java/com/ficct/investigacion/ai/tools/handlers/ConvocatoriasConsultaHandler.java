package com.ficct.investigacion.ai.tools.handlers;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ficct.investigacion.dto.CopilotoDTO.CopilotoResponse;
import com.ficct.investigacion.model.Convocatoria;
import com.ficct.investigacion.model.ConvocatoriaParticipante;
import com.ficct.investigacion.model.EstadoConvocatoria;
import com.ficct.investigacion.model.EstadoEntrega;
import com.ficct.investigacion.model.EstadoInscripcion;
import com.ficct.investigacion.model.Modulo;
import com.ficct.investigacion.model.Rol;
import com.ficct.investigacion.model.Tarea;
import com.ficct.investigacion.model.TipoConvocatoria;
import com.ficct.investigacion.model.User;
import com.ficct.investigacion.repository.ConvocatoriaParticipanteRepository;
import com.ficct.investigacion.repository.ConvocatoriaRepository;
import com.ficct.investigacion.repository.EntregaTareaRepository;
import com.ficct.investigacion.repository.GrupoRepository;
import com.ficct.investigacion.repository.ModuloRepository;
import com.ficct.investigacion.repository.TareaRepository;
import org.springframework.stereotype.Component;

import java.text.Normalizer;
import java.util.*;

@Component
public class ConvocatoriasConsultaHandler {

    private final ConvocatoriaRepository convocatoriaRepository;
    private final ConvocatoriaParticipanteRepository participanteRepository;
    private final ModuloRepository moduloRepository;
    private final TareaRepository tareaRepository;
    private final EntregaTareaRepository entregaRepository;
    private final GrupoRepository grupoRepository;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public ConvocatoriasConsultaHandler(ConvocatoriaRepository convocatoriaRepository,
                                        ConvocatoriaParticipanteRepository participanteRepository,
                                        ModuloRepository moduloRepository,
                                        TareaRepository tareaRepository,
                                        EntregaTareaRepository entregaRepository,
                                        GrupoRepository grupoRepository) {
        this.convocatoriaRepository = convocatoriaRepository;
        this.participanteRepository = participanteRepository;
        this.moduloRepository = moduloRepository;
        this.tareaRepository = tareaRepository;
        this.entregaRepository = entregaRepository;
        this.grupoRepository = grupoRepository;
    }

    public String ejecutar(JsonNode args, User user) throws Exception {
        String tipoRaw = normalizar(args.path("tipoConvocatoria").asText(""));
        String estadoRaw = normalizar(args.path("estado").asText(""));
        String tituloQuery = normalizar(args.path("titulo").asText(""));

        TipoConvocatoria tipoFiltro = parseTipo(tipoRaw).orElse(null);
        EstadoConvocatoria estadoFiltro = parseEstado(estadoRaw).orElse(null);
        boolean soloPublicadas = user.getRol() == Rol.ESTUDIANTE || user.getRol() == Rol.JURADO;
        boolean puedeVerBorradores = user.getRol() == Rol.ADMIN;

        List<Convocatoria> todas = convocatoriaRepository.findAll();
        List<Map<String, Object>> filtradas = new ArrayList<>();
        Map<String, Long> porTipo = new LinkedHashMap<>();
        Map<String, Long> porEstado = new LinkedHashMap<>();

        for (Convocatoria c : todas) {
            if (soloPublicadas && c.getEstado() != EstadoConvocatoria.PUBLICADA) {
                continue;
            }
            if (!puedeVerBorradores && c.getEstado() == EstadoConvocatoria.BORRADOR) {
                continue;
            }
            if (tipoFiltro != null && c.getTipo() != tipoFiltro) {
                continue;
            }
            if (estadoFiltro != null && c.getEstado() != estadoFiltro) {
                continue;
            }
            if (!tituloQuery.isBlank() && !normalizar(c.getTitulo()).contains(tituloQuery)) {
                continue;
            }
            porTipo.merge(c.getTipo().name(), 1L, Long::sum);
            porEstado.merge(c.getEstado().name(), 1L, Long::sum);

            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", c.getId());
            item.put("titulo", c.getTitulo());
            item.put("tipo", c.getTipo().name());
            item.put("estado", c.getEstado().name());
            item.put("modalidad", c.getModalidadInscripcion() != null ? c.getModalidadInscripcion().name() : "");
            item.put("fechaCierre", c.getFechaCierre() != null ? c.getFechaCierre().toString() : "");
            filtradas.add(item);
        }

        return objectMapper.writeValueAsString(Map.of(
                "ok", true,
                "totalEncontradas", filtradas.size(),
                "totalCatalogo", todas.size(),
                "resumenPorTipo", porTipo,
                "resumenPorEstado", porEstado,
                "convocatorias", filtradas.size() > 20 ? filtradas.subList(0, 20) : filtradas
        ));
    }

    public String consultarDetalle(JsonNode args, User user, CopilotoResponse response, Map<String, Object> contextoActivo) throws Exception {
        String tituloQuery = normalizar(args.path("titulo").asText(""));
        Long ctxId = null;
        if (contextoActivo != null && contextoActivo.get("convocatoriaActiva") instanceof Map<?, ?> ca) {
            if (ca.get("id") instanceof Number n) ctxId = n.longValue();
            if ((tituloQuery.isBlank() || tituloQuery.equals("esa") || tituloQuery.equals("actual"))
                    && ca.get("titulo") != null) {
                tituloQuery = normalizar(String.valueOf(ca.get("titulo")));
            }
        }

        boolean soloPublicadas = user.getRol() == Rol.ESTUDIANTE || user.getRol() == Rol.JURADO;
        boolean puedeVerBorradores = user.getRol() == Rol.ADMIN;

        final String tituloF = tituloQuery;
        List<Convocatoria> todas = convocatoriaRepository.findAll();
        Convocatoria match = null;
        if (ctxId != null && (tituloF.isBlank() || todas.stream().noneMatch(c -> normalizar(c.getTitulo()).contains(tituloF)))) {
            final Long idF = ctxId;
            match = todas.stream().filter(c -> idF.equals(c.getId())).findFirst().orElse(null);
        }
        if (match == null && !tituloF.isBlank()) {
            match = todas.stream()
                    .filter(c -> !soloPublicadas || c.getEstado() == EstadoConvocatoria.PUBLICADA)
                    .filter(c -> puedeVerBorradores || c.getEstado() != EstadoConvocatoria.BORRADOR)
                    .filter(c -> normalizar(c.getTitulo()).contains(tituloF))
                    .findFirst()
                    .orElse(null);
        }

        if (match == null) {
            return "{\"ok\":false,\"error\":\"Indica el nombre de la convocatoria para consultar sus docentes, jurados, inscritos o entregas.\"}";
        }
        if ((soloPublicadas && match.getEstado() != EstadoConvocatoria.PUBLICADA)
                || (!puedeVerBorradores && match.getEstado() == EstadoConvocatoria.BORRADOR)) {
            return "{\"ok\":false,\"error\":\"No tienes permisos para ver esa convocatoria.\"}";
        }

        Long cid = match.getId();
        List<ConvocatoriaParticipante> participantes = participanteRepository.findByConvocatoriaIdOrderByFechaAsignacionAsc(cid);
        List<Map<String, String>> docentes = new ArrayList<>();
        List<Map<String, String>> jurados = new ArrayList<>();
        long admitidos = 0;
        long pendientes = 0;

        for (ConvocatoriaParticipante p : participantes) {
            if (p.getUsuario() == null) continue;
            if (p.getRol() == Rol.DOCENTE && p.getEstadoInscripcion() == EstadoInscripcion.ACEPTADO) {
                docentes.add(Map.of(
                        "nombre", p.getUsuario().getNombreCompleto() != null ? p.getUsuario().getNombreCompleto() : p.getUsuario().getNombre(),
                        "email", p.getUsuario().getEmail()
                ));
            } else if (p.getRol() == Rol.JURADO && p.getEstadoInscripcion() == EstadoInscripcion.ACEPTADO) {
                jurados.add(Map.of(
                        "nombre", p.getUsuario().getNombreCompleto() != null ? p.getUsuario().getNombreCompleto() : p.getUsuario().getNombre(),
                        "email", p.getUsuario().getEmail()
                ));
            } else if (p.getRol() == Rol.ESTUDIANTE) {
                if (p.getEstadoInscripcion() == EstadoInscripcion.ACEPTADO) admitidos++;
                else if (p.getEstadoInscripcion() == EstadoInscripcion.PENDIENTE) pendientes++;
            }
        }

        List<Modulo> modulos = moduloRepository.findByConvocatoriaIdOrderByOrdenAscCreatedAtAsc(cid);
        List<Map<String, Object>> modulosInfo = modulos.stream()
                .map(m -> Map.<String, Object>of("titulo", m.getTitulo(), "activo", m.isActivo()))
                .toList();

        List<Tarea> tareas = tareaRepository.findByConvocatoriaIdOrderByCreatedAtDesc(cid);
        long tareasHabilitadas = tareas.stream().filter(Tarea::isHabilitada).count();
        long totalEntregasPorCalificar = 0;
        List<Map<String, Object>> tareasInfo = new ArrayList<>();
        for (int i = 0; i < tareas.size(); i++) {
            Tarea t = tareas.get(i);
            long porCalificar = entregaRepository.findByTareaOrderByFechaEntregaDesc(t).stream()
                    .filter(e -> e.getEstado() == EstadoEntrega.ENTREGADO)
                    .count();
            totalEntregasPorCalificar += porCalificar;
            if (i < 10) {
                tareasInfo.add(Map.of(
                        "titulo", t.getTitulo(),
                        "habilitada", t.isHabilitada(),
                        "entregasPorCalificar", porCalificar
                ));
            }
        }

        int totalGrupos = grupoRepository.findByConvocatoriaIdOrderByNombreAsc(cid).size();

        if (contextoActivo != null) {
            contextoActivo.put("convocatoriaActiva", Map.of(
                    "id", match.getId(),
                    "titulo", match.getTitulo(),
                    "tipo", match.getTipo() != null ? match.getTipo().name() : "FERIA"
            ));
            response.setContextoActivo(contextoActivo);
        }

        Map<String, Object> detalle = new LinkedHashMap<>();
        detalle.put("ok", true);
        detalle.put("id", cid);
        detalle.put("titulo", match.getTitulo());
        detalle.put("tipo", match.getTipo() != null ? match.getTipo().name() : "");
        detalle.put("estado", match.getEstado().name());
        detalle.put("docentesACargo", docentes);
        detalle.put("totalDocentes", docentes.size());
        detalle.put("juradosDesignados", jurados);
        detalle.put("totalJurados", jurados.size());
        detalle.put("estudiantesAdmitidos", admitidos);
        detalle.put("solicitudesPendientes", pendientes);
        detalle.put("totalGrupos", totalGrupos);
        detalle.put("modulos", modulosInfo);
        detalle.put("totalTareas", tareas.size());
        detalle.put("tareasHabilitadas", tareasHabilitadas);
        detalle.put("entregasPorCalificar", totalEntregasPorCalificar);
        detalle.put("tareas", tareasInfo);

        return objectMapper.writeValueAsString(detalle);
    }

    private Optional<TipoConvocatoria> parseTipo(String n) {
        if (n.isBlank() || n.contains("todas") || n.contains("todos")) return Optional.empty();
        if (n.contains("feria")) return Optional.of(TipoConvocatoria.FERIA);
        if (n.contains("hack")) return Optional.of(TipoConvocatoria.HACKATHON);
        if (n.contains("concurs")) return Optional.of(TipoConvocatoria.CONCURSO);
        if (n.contains("invest")) return Optional.of(TipoConvocatoria.INVESTIGACION);
        return Optional.empty();
    }

    private Optional<EstadoConvocatoria> parseEstado(String n) {
        if (n.isBlank() || n.contains("todos") || n.contains("todas")) return Optional.empty();
        if (n.contains("borrador")) return Optional.of(EstadoConvocatoria.BORRADOR);
        if (n.contains("publicad") || n.contains("activ") || n.contains("abiert")) return Optional.of(EstadoConvocatoria.PUBLICADA);
        if (n.contains("finaliz") || n.contains("cerrad")) return Optional.of(EstadoConvocatoria.FINALIZADA);
        return Optional.empty();
    }

    private String normalizar(String s) {
        if (s == null) return "";
        return Normalizer.normalize(s, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT)
                .trim();
    }
}
