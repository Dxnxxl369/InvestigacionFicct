package com.ficct.investigacion.ai.tools.handlers;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ficct.investigacion.ai.harness.CopilotoContextResolver;
import com.ficct.investigacion.dto.ConvocatoriaDTO;
import com.ficct.investigacion.dto.CopilotoDTO.ConfirmacionPendiente;
import com.ficct.investigacion.dto.CopilotoDTO.CopilotoResponse;
import com.ficct.investigacion.dto.CopilotoDTO.ItemConfirmacion;
import com.ficct.investigacion.model.ConvocatoriaParticipante;
import com.ficct.investigacion.model.EstadoInscripcion;
import com.ficct.investigacion.model.EstadoUsuario;
import com.ficct.investigacion.model.Rol;
import com.ficct.investigacion.model.User;
import com.ficct.investigacion.repository.ConvocatoriaParticipanteRepository;
import com.ficct.investigacion.repository.UserRepository;
import org.springframework.stereotype.Component;

import java.text.Normalizer;
import java.util.*;

@Component
public class ParticipantesConvocatoriaHandler {

    private final UserRepository userRepository;
    private final ConvocatoriaParticipanteRepository participanteRepository;
    private final CopilotoContextResolver contextResolver;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public ParticipantesConvocatoriaHandler(UserRepository userRepository,
                                            ConvocatoriaParticipanteRepository participanteRepository,
                                            CopilotoContextResolver contextResolver) {
        this.userRepository = userRepository;
        this.participanteRepository = participanteRepository;
        this.contextResolver = contextResolver;
    }

    public String ejecutar(JsonNode args, User user, String rutaActual, CopilotoResponse response, Map<String, Object> contextoActivo) throws Exception {
        String rolRaw = args.path("rol").asText("DOCENTE").trim().toUpperCase(Locale.ROOT);
        Rol rolAsignar = "JURADO".equals(rolRaw) ? Rol.JURADO : Rol.DOCENTE;

        if (rolAsignar == Rol.DOCENTE && user.getRol() != Rol.ADMIN) {
            return "{\"ok\":false,\"error\":\"Solo los Administradores pueden asignar o quitar docentes a cargo.\"}";
        }
        if (rolAsignar == Rol.JURADO && user.getRol() != Rol.ADMIN && user.getRol() != Rol.DOCENTE) {
            return "{\"ok\":false,\"error\":\"Solo Administradores o Docentes pueden designar o quitar jurados evaluadores.\"}";
        }

        String accion = args.path("accion").asText("ASIGNAR").trim().toUpperCase(Locale.ROOT);
        String aulaNombre = args.path("aulaNombre").asText("").trim();
        String usuarioQuery = normalizar(args.path("usuarioQuery").asText(""));

        ConvocatoriaDTO area = contextResolver.resolverConvocatoria(aulaNombre, rutaActual, user);
        if (area == null) {
            return "{\"ok\":false,\"error\":\"Indica el nombre de la convocatoria o feria donde deseas designar " + rolAsignar.name().toLowerCase(Locale.ROOT) + "s.\"}";
        }

        if (contextoActivo != null) {
            contextoActivo.put("convocatoriaActiva", Map.of(
                    "id", area.getId(),
                    "titulo", area.getTitulo(),
                    "tipo", area.getTipo() != null ? area.getTipo().name() : "FERIA"
            ));
            response.setContextoActivo(contextoActivo);
        }

        List<ConvocatoriaParticipante> actuales = participanteRepository
                .findByConvocatoriaIdAndRolAndEstadoInscripcion(area.getId(), rolAsignar, EstadoInscripcion.ACEPTADO);

        if ("REMOVER".equals(accion) || "QUITAR".equals(accion)) {
            List<ConvocatoriaParticipante> coincidencias = actuales.stream()
                    .filter(cp -> cp.getUsuario() != null)
                    .filter(cp -> usuarioQuery.isBlank()
                            || normalizar(cp.getUsuario().getNombreCompleto()).contains(usuarioQuery)
                            || normalizar(cp.getUsuario().getEmail()).contains(usuarioQuery))
                    .toList();

            if (coincidencias.isEmpty()) {
                return "{\"ok\":false,\"error\":\"No hay " + rolAsignar.name().toLowerCase(Locale.ROOT) + "s asignados coincidentes en '" + area.getTitulo() + "'.\"}";
            }

            List<ItemConfirmacion> items = new ArrayList<>();
            for (ConvocatoriaParticipante cp : coincidencias) {
                User u = cp.getUsuario();
                items.add(new ItemConfirmacion(
                        cp.getId(),
                        u.getNombreCompleto() != null ? u.getNombreCompleto() : u.getNombre(),
                        u.getEmail() + " · " + rolAsignar.name(),
                        !usuarioQuery.isBlank() || coincidencias.size() == 1
                ));
            }

            ConfirmacionPendiente conf = new ConfirmacionPendiente();
            conf.setTipoAccion("REMOVER_PARTICIPANTES_CONVOCATORIA");
            conf.setTargetId(area.getId());
            conf.setValorTexto(rolAsignar.name());
            conf.setTitulo("Quitar " + rolAsignar.name().toLowerCase(Locale.ROOT) + "(s) de \"" + area.getTitulo() + "\"");
            conf.setDetalle("Selecciona los participantes que deseas remover del área:");
            conf.setItems(items);

            response.setAccion("CONFIRMAR_ACCION");
            response.setConfirmacionPendiente(conf);
            return objectMapper.writeValueAsString(Map.of("ok", true, "requiereConfirmacion", true, "cantidad", items.size()));
        }

        Set<Long> yaAsignadosIds = new HashSet<>();
        for (ConvocatoriaParticipante cp : actuales) {
            if (cp.getUsuario() != null) yaAsignadosIds.add(cp.getUsuario().getId());
        }

        List<User> candidatos = userRepository.findByRol(rolAsignar).stream()
                .filter(u -> u.getEstado() == null || u.getEstado() == EstadoUsuario.ACTIVO)
                .filter(u -> !yaAsignadosIds.contains(u.getId()))
                .filter(u -> usuarioQuery.isBlank()
                        || normalizar(u.getNombreCompleto()).contains(usuarioQuery)
                        || normalizar(u.getEmail()).contains(usuarioQuery))
                .toList();

        if (candidatos.isEmpty() && !usuarioQuery.isBlank()) {
            // Respaldo: buscar entre usuarios activos generales (ej. docente que también puede ser jurado)
            candidatos = userRepository.searchUsers(args.path("usuarioQuery").asText("").trim()).stream()
                    .filter(u -> u.getEstado() == null || u.getEstado() == EstadoUsuario.ACTIVO)
                    .filter(u -> !yaAsignadosIds.contains(u.getId()))
                    .toList();
        }

        if (candidatos.isEmpty()) {
            return "{\"ok\":false,\"error\":\"No encontré usuarios disponibles con rol " + rolAsignar.name() + " sin asignar en '" + area.getTitulo() + "'.\"}";
        }

        List<ItemConfirmacion> items = new ArrayList<>();
        boolean preseleccionar = !usuarioQuery.isBlank() || candidatos.size() == 1;
        for (User u : candidatos.stream().limit(20).toList()) {
            items.add(new ItemConfirmacion(
                    u.getId(),
                    u.getNombreCompleto() != null ? u.getNombreCompleto() : u.getNombre(),
                    u.getEmail() + " · " + u.getRol().name(),
                    preseleccionar
            ));
        }

        String etiqueta = rolAsignar == Rol.DOCENTE ? "docente(s) a cargo" : "jurado(s) evaluador(es)";
        ConfirmacionPendiente conf = new ConfirmacionPendiente();
        conf.setTipoAccion("DESIGNAR_PARTICIPANTES_CONVOCATORIA");
        conf.setTargetId(area.getId());
        conf.setValorTexto(rolAsignar.name());
        conf.setTitulo("Designar " + etiqueta + " en \"" + area.getTitulo() + "\"");
        conf.setDetalle("Marca quiénes deseas asignar a esta convocatoria:");
        conf.setItems(items);

        response.setAccion("CONFIRMAR_ACCION");
        response.setConfirmacionPendiente(conf);

        return objectMapper.writeValueAsString(Map.of(
                "ok", true,
                "requiereConfirmacion", true,
                "convocatoria", area.getTitulo(),
                "rol", rolAsignar.name(),
                "candidatos", items.size()
        ));
    }

    private String normalizar(String s) {
        if (s == null) return "";
        return Normalizer.normalize(s, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT)
                .trim();
    }
}
