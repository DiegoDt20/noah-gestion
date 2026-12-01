-- Migración aditiva y repetible: suscripciones a notificaciones push y registro de envíos (evita repetir avisos).
BEGIN;
CREATE TABLE IF NOT EXISTS suscripcion_push (
    id_suscripcion SERIAL       PRIMARY KEY,
    id_usuario     INTEGER      NOT NULL REFERENCES usuario(id_usuario) ON DELETE CASCADE,
    endpoint       VARCHAR(1000) NOT NULL UNIQUE,
    p256dh         VARCHAR(200) NOT NULL,
    auth           VARCHAR(50)  NOT NULL,
    creado_en      TIMESTAMP    NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')
);
CREATE INDEX IF NOT EXISTS idx_suscripcion_push_usuario ON suscripcion_push(id_usuario);
CREATE TABLE IF NOT EXISTS notificacion_envio (
    id_usuario INTEGER     NOT NULL REFERENCES usuario(id_usuario) ON DELETE CASCADE,
    clave      VARCHAR(80) NOT NULL,
    enviado_en TIMESTAMP   NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima'),
    PRIMARY KEY (id_usuario, clave)
);
ALTER TABLE suscripcion_push ENABLE ROW LEVEL SECURITY;
ALTER TABLE notificacion_envio ENABLE ROW LEVEL SECURITY;
COMMIT;
