package com.ficct.investigacion.service;

import com.ficct.investigacion.model.*;
import com.ficct.investigacion.repository.*;
import org.springframework.context.event.EventListener;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;

@Service
public class PlantillaService {
    private final PlantillaDefinicionRepository plantillas;
    private final PlantillaInicializacionRepository inicializacion;
    private final ModuloRepository modulos;
    private final TareaRepository tareas;

    public PlantillaService(PlantillaDefinicionRepository plantillas,
                           PlantillaInicializacionRepository inicializacion,
                           ModuloRepository modulos, TareaRepository tareas) {
        this.plantillas = plantillas;
        this.inicializacion = inicializacion;
        this.modulos = modulos;
        this.tareas = tareas;
    }

    public record AdjuntoDatos(String nombre, String ruta, Long tamanoBytes) {}
    public record ActividadDatos(Long id, String titulo, String descripcion,
                                 String tiposArchivosPermitidos, Integer tamanoMaximoMb,
                                 Double puntajeMaximo, boolean visibleJurados, boolean entregaGrupal,
                                 LocalDateTime fechaHabilitacion, LocalDateTime fechaEntrega,
                                 LocalDateTime fechaLimite, Boolean habilitada,
                                 List<AdjuntoDatos> adjuntos) {}
    public record PlantillaDatos(Long id, String titulo, String descripcion,
                                 List<ActividadDatos> actividades) {}

    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void inicializar() {
        if (!inicializacion.existsById(1)) {
        for (PlantillaModulo base : PlantillaModulo.values()) {
            PlantillaDefinicion definicion = new PlantillaDefinicion();
            definicion.setTitulo(base.titulo());
            definicion.setDescripcion(base.descripcion());
            int orden = 0;
            for (PlantillaModulo.Actividad actividad : base.actividades()) {
                PlantillaActividad nueva = new PlantillaActividad();
                nueva.setPlantilla(definicion);
                nueva.setOrden(++orden);
                nueva.setTitulo(actividad.titulo());
                nueva.setDescripcion("Fecha de inicio y fecha de entrega por definir.");
                nueva.setTiposArchivosPermitidos(actividad.extensiones());
                nueva.setTamanoMaximoMb(15);
                nueva.setPuntajeMaximo(100.0);
                nueva.setVisibleJurados(actividad.visibleJurados());
                nueva.setEntregaGrupal(base != PlantillaModulo.ACTIVIDADES);
                definicion.getActividades().add(nueva);
            }
            plantillas.save(definicion);
        }
        inicializacion.save(new PlantillaInicializacion(1));
        }
        // Las actividades antiguas sin modalidad explícita quedan como individuales.
        if (!inicializacion.existsById(2)) {
            for (PlantillaDefinicion plantilla : plantillas.findAll()) {
                for (PlantillaActividad actividad : plantilla.getActividades()) {
                    if (actividad.getEntregaGrupal() == null) actividad.setEntregaGrupal(false);
                }
            }
            inicializacion.save(new PlantillaInicializacion(2));
        }
    }

    @Transactional(readOnly = true)
    public List<PlantillaDatos> listar() {
        return plantillas.findAll().stream().sorted(Comparator.comparing(PlantillaDefinicion::getId))
                .map(this::toDatos).toList();
    }

    @Transactional
    public PlantillaDatos crear(PlantillaDatos datos) {
        PlantillaDefinicion plantilla = new PlantillaDefinicion();
        aplicar(plantilla, datos);
        return toDatos(plantillas.save(plantilla));
    }

    @Transactional
    public PlantillaDatos actualizar(Long id, PlantillaDatos datos) {
        PlantillaDefinicion plantilla = obtener(id);
        aplicar(plantilla, datos);
        return toDatos(plantillas.save(plantilla));
    }

    @Transactional
    public void eliminar(Long id) {
        PlantillaDefinicion plantilla = obtener(id);
        plantillas.delete(plantilla);
    }

    @Transactional
    public void crearModulosSeleccionados(Convocatoria convocatoria, User creador, List<Long> plantillaIds) {
        if (plantillaIds == null || plantillaIds.isEmpty())
            throw new IllegalArgumentException("Debe seleccionar al menos una plantilla.");
        if (plantillaIds.stream().anyMatch(Objects::isNull))
            throw new IllegalArgumentException("La selección contiene una plantilla inválida.");
        if (new HashSet<>(plantillaIds).size() != plantillaIds.size())
            throw new IllegalArgumentException("No se puede seleccionar una plantilla más de una vez.");
        List<PlantillaDefinicion> seleccionadas = plantillaIds.stream().map(this::obtener).toList();
        for (int i = 0; i < seleccionadas.size(); i++) crearModulo(convocatoria, creador, seleccionadas.get(i), i + 1);
    }

    @Transactional
    public Modulo crearModuloSeleccionado(Convocatoria convocatoria, User creador, Long plantillaId, int orden) {
        if (plantillaId == null) throw new IllegalArgumentException("Debe seleccionar una plantilla.");
        return crearModulo(convocatoria, creador, obtener(plantillaId), orden);
    }

    private Modulo crearModulo(Convocatoria convocatoria, User creador,
                              PlantillaDefinicion plantilla, int orden) {
        Modulo modulo = modulos.save(new Modulo(convocatoria, plantilla.getTitulo(),
                plantilla.getDescripcion(), null, orden, false));
        for (PlantillaActividad actividad : plantilla.getActividades()) {
            crearTareaDeActividad(convocatoria, modulo, creador, actividad);
        }
        return modulo;
    }

    private void crearTareaDeActividad(Convocatoria convocatoria, Modulo modulo, User creador, PlantillaActividad actividad) {
        Tarea tarea = new Tarea(convocatoria, actividad.getTitulo(), actividad.getDescripcion(),
                actividad.getFechaHabilitacion(), actividad.getFechaEntrega(), actividad.getFechaLimite(),
                Boolean.TRUE.equals(actividad.getHabilitada()), actividad.getTiposArchivosPermitidos(),
                actividad.getTamanoMaximoMb(), actividad.getPuntajeMaximo(), creador);
        tarea.setModulo(modulo);
        tarea.setPlantillaModulo(true);
        tarea.setFechasPersonalizadas(false);
        tarea.setVisibleJurados(actividad.isVisibleJurados());
        for (AdjuntoTarea adjunto : actividad.getAdjuntos()) {
            tarea.getAdjuntos().add(new AdjuntoTarea(adjunto.getNombre(), adjunto.getRuta(), adjunto.getTamanoBytes()));
        }
        if (Boolean.TRUE.equals(actividad.getEntregaGrupal())) {
            tarea.setPlantillaFeria(convocatoria.getTipo() == TipoConvocatoria.FERIA);
            tarea.setEsGrupal(true);
        }
        tareas.save(tarea);
    }

    private PlantillaDefinicion obtener(Long id) {
        if (id == null) throw new IllegalArgumentException("Debe seleccionar una plantilla.");
        return plantillas.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Plantilla no encontrada: " + id));
    }

    private void aplicar(PlantillaDefinicion plantilla, PlantillaDatos datos) {
        if (datos == null || datos.titulo() == null || datos.titulo().isBlank())
            throw new IllegalArgumentException("El nombre de la plantilla es obligatorio.");
        if (datos.titulo().trim().length() > 180)
            throw new IllegalArgumentException("El nombre de la plantilla es demasiado largo.");
        if (datos.actividades() == null || datos.actividades().isEmpty())
            throw new IllegalArgumentException("La plantilla debe incluir al menos una tarea.");
        plantilla.setTitulo(datos.titulo().trim());
        plantilla.setDescripcion(datos.descripcion() == null ? "" : datos.descripcion().trim());
        plantilla.getActividades().clear();
        int orden = 0;
        for (ActividadDatos datosActividad : datos.actividades()) {
            if (datosActividad == null || datosActividad.titulo() == null || datosActividad.titulo().isBlank())
                throw new IllegalArgumentException("Todas las tareas deben tener un nombre.");
            if (datosActividad.titulo().trim().length() > 180)
                throw new IllegalArgumentException("El nombre de una tarea es demasiado largo.");
            if (datosActividad.tiposArchivosPermitidos() != null
                    && datosActividad.tiposArchivosPermitidos().length() > 150)
                throw new IllegalArgumentException("La lista de formatos permitidos es demasiado larga.");
            if (datosActividad.tamanoMaximoMb() != null && datosActividad.tamanoMaximoMb() < 1)
                throw new IllegalArgumentException("El tamaÃ±o mÃ¡ximo debe ser mayor que cero.");
            if (datosActividad.puntajeMaximo() != null && datosActividad.puntajeMaximo() < 0)
                throw new IllegalArgumentException("El puntaje mÃ¡ximo no puede ser negativo.");
            PlantillaActividad actividad = new PlantillaActividad();
            actividad.setPlantilla(plantilla);
            actividad.setOrden(++orden);
            actividad.setTitulo(datosActividad.titulo().trim());
            actividad.setDescripcion(datosActividad.descripcion() == null ? "" : datosActividad.descripcion().trim());
            actividad.setTiposArchivosPermitidos(datosActividad.tiposArchivosPermitidos() == null
                    ? ".pdf, .docx" : datosActividad.tiposArchivosPermitidos().trim());
            actividad.setTamanoMaximoMb(datosActividad.tamanoMaximoMb() == null ? 15 : datosActividad.tamanoMaximoMb());
            actividad.setPuntajeMaximo(datosActividad.puntajeMaximo() == null ? 100.0 : datosActividad.puntajeMaximo());
            actividad.setVisibleJurados(datosActividad.visibleJurados());
            actividad.setEntregaGrupal(datosActividad.entregaGrupal());
            actividad.setFechaHabilitacion(datosActividad.fechaHabilitacion());
            actividad.setFechaEntrega(datosActividad.fechaEntrega());
            actividad.setFechaLimite(datosActividad.fechaLimite());
            actividad.setHabilitada(datosActividad.habilitada());
            for (AdjuntoDatos adjunto : datosActividad.adjuntos() == null
                    ? List.<AdjuntoDatos>of() : datosActividad.adjuntos()) {
                if (adjunto == null || adjunto.nombre() == null || adjunto.nombre().isBlank()
                        || adjunto.ruta() == null || adjunto.ruta().isBlank())
                    throw new IllegalArgumentException("Los adjuntos deben tener nombre y archivo.");
                actividad.getAdjuntos().add(new AdjuntoTarea(adjunto.nombre(), adjunto.ruta(), adjunto.tamanoBytes()));
            }
            plantilla.getActividades().add(actividad);
        }
    }

    private PlantillaDatos toDatos(PlantillaDefinicion plantilla) {
        return new PlantillaDatos(plantilla.getId(), plantilla.getTitulo(), plantilla.getDescripcion(),
                plantilla.getActividades().stream().map(a -> new ActividadDatos(a.getId(), a.getTitulo(),
                        a.getDescripcion(), a.getTiposArchivosPermitidos(), a.getTamanoMaximoMb(),
                        a.getPuntajeMaximo(), a.isVisibleJurados(), Boolean.TRUE.equals(a.getEntregaGrupal()),
                        a.getFechaHabilitacion(), a.getFechaEntrega(), a.getFechaLimite(), a.getHabilitada(),
                        a.getAdjuntos().stream().map(ad -> new AdjuntoDatos(ad.getNombre(), ad.getRuta(), ad.getTamanoBytes())).toList())).toList());
    }
}
