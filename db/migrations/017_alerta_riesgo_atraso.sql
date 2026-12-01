-- Migración aditiva y repetible: tipo de alerta «riesgo_atraso» del semáforo predictivo.
-- Avisa antes del vencimiento cuando, al ritmo de los reportes, la tarea terminaría después de su fecha.
BEGIN;
ALTER TABLE alerta DROP CONSTRAINT IF EXISTS alerta_tipo_check;
ALTER TABLE alerta ADD CONSTRAINT alerta_tipo_check CHECK (tipo IN ('tarea_vencida','sin_actualizar','sin_reporte','riesgo_atraso'));
COMMIT;
