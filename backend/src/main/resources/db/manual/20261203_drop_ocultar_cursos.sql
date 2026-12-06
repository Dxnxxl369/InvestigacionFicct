-- Elimina la preferencia de ocultar cursos, retirada del modelo de usuarios.
ALTER TABLE IF EXISTS usuarios DROP COLUMN IF EXISTS ocultar_cursos;
