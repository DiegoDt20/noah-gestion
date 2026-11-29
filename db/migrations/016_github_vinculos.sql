-- Migración aditiva y repetible: vínculo de usuarios y tareas con GitHub.
-- No borra datos. Puede ejecutarse varias veces.
BEGIN;

-- Usuario de GitHub de cada persona (opcional). Sirve para sugerir responsables al importar issues.
ALTER TABLE usuario ADD COLUMN IF NOT EXISTS github_login VARCHAR(39);
CREATE UNIQUE INDEX IF NOT EXISTS idx_usuario_github_login ON usuario (lower(github_login)) WHERE github_login IS NOT NULL;

-- Número del issue del repositorio del proyecto al que corresponde la tarea (opcional).
ALTER TABLE tarea ADD COLUMN IF NOT EXISTS github_issue INTEGER;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tarea_github_issue_check') THEN
    ALTER TABLE tarea ADD CONSTRAINT tarea_github_issue_check CHECK (github_issue IS NULL OR github_issue > 0);
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS idx_tarea_github_issue ON tarea (id_proyecto, github_issue) WHERE github_issue IS NOT NULL;

-- El historial de la tarea registra también los cambios de vínculo con GitHub.
ALTER TABLE historial_tarea DROP CONSTRAINT IF EXISTS historial_tarea_campo_check;
ALTER TABLE historial_tarea ADD CONSTRAINT historial_tarea_campo_check
  CHECK (campo IN ('responsable','fecha_entrega','titulo','descripcion','rol_asignado','github_issue'));

COMMIT;
