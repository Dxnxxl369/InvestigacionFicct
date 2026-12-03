package com.ficct.investigacion.service;

import com.ficct.investigacion.dto.EntregaRequest;
import com.ficct.investigacion.model.*;
import com.ficct.investigacion.repository.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class TareaEntregaCapitulo9Test {
    @Mock TareaRepository tareas;
    @Mock EntregaTareaRepository entregas;
    @Mock ConvocatoriaRepository convocatorias;
    @Mock ConvocatoriaParticipanteRepository participantes;
    @Mock DocumentoRepository documentos;
    @Mock UserRepository usuarios;
    @Mock ModuloRepository modulos;
    @Mock ActividadGrupoRepository actividades;
    @Mock RubricaCriterioRepository rubricas;
    @Mock EntregaVersionRepository versiones;
    @Mock EntregaPuntajeCriterioRepository puntajes;
    @Mock NotificacionService notificaciones;
    @Mock ConvocatoriaService servicioConvocatorias;
    @Mock FeriaPostulacionRepository postulaciones;
    @Mock GrupoRepository grupos;
    @Mock JuradoAsignacionService asignaciones;
    @InjectMocks TareaService servicio;

    @Test
    void rechazaEntregaDeUsuarioQueNoEsEstudiante() {
        User usuario = mock(User.class);
        when(usuarios.findByEmail("docente@uagrm.edu.bo")).thenReturn(Optional.of(usuario));
        when(usuario.getRol()).thenReturn(Rol.DOCENTE);

        assertThrows(AccessDeniedException.class,
                () -> servicio.entregarTarea(5L, new EntregaRequest(), "docente@uagrm.edu.bo"));
        verifyNoInteractions(tareas, entregas);
    }

    @Test
    void rechazaEntregaDeEstudianteNoAdmitido() {
        User estudiante = mock(User.class);
        Tarea tarea = mock(Tarea.class);
        Convocatoria convocatoria = mock(Convocatoria.class);
        when(usuarios.findByEmail("estudiante@uagrm.edu.bo")).thenReturn(Optional.of(estudiante));
        when(estudiante.getRol()).thenReturn(Rol.ESTUDIANTE);
        when(estudiante.getId()).thenReturn(9L);
        when(tareas.findById(5L)).thenReturn(Optional.of(tarea));
        when(tarea.getConvocatoria()).thenReturn(convocatoria);
        when(convocatoria.getId()).thenReturn(3L);
        when(participantes.existsByConvocatoriaIdAndUsuarioIdAndRolAndEstadoInscripcion(
                3L, 9L, Rol.ESTUDIANTE, EstadoInscripcion.ACEPTADO)).thenReturn(false);

        assertThrows(AccessDeniedException.class,
                () -> servicio.entregarTarea(5L, new EntregaRequest(), "estudiante@uagrm.edu.bo"));
        verifyNoInteractions(entregas);
    }

    @Test
    void rechazaEntregaCuandoElDocenteDeshabilitoLaTarea() {
        User estudiante = mock(User.class);
        Tarea tarea = mock(Tarea.class);
        Convocatoria convocatoria = mock(Convocatoria.class);
        when(usuarios.findByEmail("estudiante@uagrm.edu.bo")).thenReturn(Optional.of(estudiante));
        when(estudiante.getRol()).thenReturn(Rol.ESTUDIANTE);
        when(estudiante.getId()).thenReturn(9L);
        when(tareas.findById(5L)).thenReturn(Optional.of(tarea));
        when(tarea.getConvocatoria()).thenReturn(convocatoria);
        when(convocatoria.getId()).thenReturn(3L);
        when(participantes.existsByConvocatoriaIdAndUsuarioIdAndRolAndEstadoInscripcion(
                3L, 9L, Rol.ESTUDIANTE, EstadoInscripcion.ACEPTADO)).thenReturn(true);
        when(tarea.isHabilitada()).thenReturn(false);

        assertThrows(IllegalStateException.class,
                () -> servicio.entregarTarea(5L, new EntregaRequest(), "estudiante@uagrm.edu.bo"));
        verifyNoInteractions(entregas);
    }
}
