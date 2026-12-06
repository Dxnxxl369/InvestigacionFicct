-- Elimina las tablas de criterios de calificacion de tareas y plantillas.
-- La nota final de cada entrega permanece en tarea_entregas.calificacion.
-- Los criterios del formulario de evaluacion del jurado no se modifican.

DROP TABLE IF EXISTS entrega_puntajes_criterio;
DROP TABLE IF EXISTS tarea_rubrica_criterios;
DROP TABLE IF EXISTS plantilla_actividad_criterios;
