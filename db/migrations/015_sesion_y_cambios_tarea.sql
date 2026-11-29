-- Migración aditiva y repetible: revocación de sesiones y cambios de tarea.
-- No borra datos. Puede ejecutarse varias veces.
BEGIN;

-- Cada token guarda la versión vigente. Al desactivar al usuario, cambiar su rol,
-- restablecer su contraseña o cerrar sesión se incrementa y los tokens previos dejan de valer.
ALTER TABLE usuario ADD COLUMN IF NOT EXISTS sesion_version INTEGER NOT NULL DEFAULT 0;

-- Registro de reasignaciones, cambios de fecha y de datos de una tarea.
CREATE TABLE IF NOT EXISTS historial_tarea (
    id_cambio      SERIAL      PRIMARY KEY,
    id_tarea       INTEGER     NOT NULL REFERENCES tarea(id_tarea) ON DELETE CASCADE,
    id_usuario     INTEGER     NOT NULL REFERENCES usuario(id_usuario),
    campo          VARCHAR(20) NOT NULL
                   CHECK (campo IN ('responsable','fecha_entrega','titulo','descripcion','rol_asignado')),
    valor_anterior TEXT,
    valor_nuevo    TEXT,
    fecha_hora     TIMESTAMP   NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')
);
CREATE INDEX IF NOT EXISTS idx_historial_tarea ON historial_tarea(id_tarea, fecha_hora);

COMMIT;
