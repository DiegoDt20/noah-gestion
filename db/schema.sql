-- =====================================================================
-- Sistema web de seguimiento de proyectos y tareas con asistente de IA
-- NOAH TECH SOLUTIONS S.A.C.  |  Motor: PostgreSQL 14 o superior
-- =====================================================================

DROP TABLE IF EXISTS notificacion_envio, suscripcion_push, historial_tarea, login_intento, consulta_asistente, observacion_ia, fragmento_documento, documento,
                     recordatorio_lectura, alerta, reporte_avance, historial_estado, tarea,
                     proyecto_miembro, proyecto, usuario, area, rol CASCADE;

-- ---------- Seguridad y organización ----------
CREATE TABLE rol (
    id_rol        SMALLINT     PRIMARY KEY,
    nombre        VARCHAR(30)  NOT NULL UNIQUE,
    descripcion   VARCHAR(150)
);

CREATE TABLE area (
    id_area       SMALLINT     PRIMARY KEY,
    nombre        VARCHAR(60)  NOT NULL UNIQUE
);

CREATE TABLE usuario (
    id_usuario    SERIAL       PRIMARY KEY,
    id_rol        SMALLINT     NOT NULL REFERENCES rol(id_rol),
    id_area       SMALLINT     REFERENCES area(id_area),
    nombres       VARCHAR(80)  NOT NULL,
    apellidos     VARCHAR(80)  NOT NULL,
    correo        VARCHAR(120) NOT NULL UNIQUE,
    clave_hash    VARCHAR(255) NOT NULL,
    activo        BOOLEAN      NOT NULL DEFAULT TRUE,
    sesion_version INTEGER     NOT NULL DEFAULT 0,
    creado_en     TIMESTAMP    NOT NULL DEFAULT NOW()
);

-- ---------- Proyectos y tareas ----------
CREATE TABLE proyecto (
    id_proyecto    SERIAL       PRIMARY KEY,
    id_area        SMALLINT     NOT NULL REFERENCES area(id_area),
    id_jefe        INTEGER      NOT NULL REFERENCES usuario(id_usuario),
    nombre         VARCHAR(120) NOT NULL,
    descripcion    TEXT,
    repositorio_github VARCHAR(500),
    fecha_inicio   DATE         NOT NULL,
    fecha_entrega  DATE         NOT NULL,
    estado         VARCHAR(12)  NOT NULL DEFAULT 'pendiente'
                   CHECK (estado IN ('pendiente','en_curso','entregada')),
    CHECK (fecha_entrega >= fecha_inicio)
);

CREATE TABLE proyecto_miembro (
    id_proyecto    INTEGER      NOT NULL REFERENCES proyecto(id_proyecto) ON DELETE CASCADE,
    id_usuario     INTEGER      NOT NULL REFERENCES usuario(id_usuario),
    rol_en_proyecto VARCHAR(60) NOT NULL,
    PRIMARY KEY (id_proyecto, id_usuario)
);

CREATE TABLE tarea (
    id_tarea        SERIAL       PRIMARY KEY,
    id_proyecto     INTEGER      NOT NULL REFERENCES proyecto(id_proyecto) ON DELETE CASCADE,
    id_responsable  INTEGER      NOT NULL REFERENCES usuario(id_usuario),
    titulo          VARCHAR(150) NOT NULL,
    descripcion     TEXT,
    rol_asignado    VARCHAR(60)  NOT NULL,
    fecha_entrega   DATE         NOT NULL,
    estado          VARCHAR(12)  NOT NULL DEFAULT 'pendiente'
                    CHECK (estado IN ('pendiente','en_curso','entregada')),
    creado_en       TIMESTAMP    NOT NULL DEFAULT NOW(),
    actualizado_en  TIMESTAMP    NOT NULL DEFAULT NOW()
);

CREATE TABLE historial_estado (
    id_historial     SERIAL      PRIMARY KEY,
    id_tarea         INTEGER     NOT NULL REFERENCES tarea(id_tarea) ON DELETE CASCADE,
    id_usuario       INTEGER     NOT NULL REFERENCES usuario(id_usuario),
    estado_anterior  VARCHAR(12) NOT NULL,
    estado_nuevo     VARCHAR(12) NOT NULL,
    fecha_hora       TIMESTAMP   NOT NULL DEFAULT NOW()
);

CREATE TABLE reporte_avance (
    id_reporte       SERIAL      PRIMARY KEY,
    id_tarea         INTEGER     NOT NULL REFERENCES tarea(id_tarea) ON DELETE CASCADE,
    id_usuario       INTEGER     NOT NULL REFERENCES usuario(id_usuario),
    momento          VARCHAR(12) NOT NULL
                     CHECK (momento IN ('inicio_dia','fin_dia','cada_3_dias')),
    contenido        TEXT        NOT NULL,
    porcentaje_avance SMALLINT   NOT NULL CHECK (porcentaje_avance BETWEEN 0 AND 100),
    fecha_hora       TIMESTAMP   NOT NULL DEFAULT NOW(),
    fecha_reporte    DATE        NOT NULL DEFAULT ((CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::date)
);

CREATE TABLE alerta (
    id_alerta        SERIAL      PRIMARY KEY,
    id_tarea         INTEGER     NOT NULL REFERENCES tarea(id_tarea) ON DELETE CASCADE,
    id_atendido_por  INTEGER     REFERENCES usuario(id_usuario),
    tipo             VARCHAR(20) NOT NULL
                     CHECK (tipo IN ('tarea_vencida','sin_actualizar','sin_reporte','riesgo_atraso')),
    mensaje          VARCHAR(250) NOT NULL,
    estado           VARCHAR(10) NOT NULL DEFAULT 'abierta'
                     CHECK (estado IN ('abierta','atendida','resuelta')),
    accion_tomada    VARCHAR(250),
    generada_en      TIMESTAMP   NOT NULL DEFAULT NOW(),
    atendida_en      TIMESTAMP,
    referencia       TEXT,
    id_responsable_generacion INTEGER REFERENCES usuario(id_usuario),
    vigente          BOOLEAN NOT NULL DEFAULT TRUE,
    resuelta_en      TIMESTAMP,
    motivo_resolucion VARCHAR(250)
);

-- ---------- Documentación y asistente de IA ----------
CREATE TABLE documento (
    id_documento     SERIAL      PRIMARY KEY,
    id_proyecto      INTEGER     NOT NULL REFERENCES proyecto(id_proyecto) ON DELETE CASCADE,
    subido_por       INTEGER     NOT NULL REFERENCES usuario(id_usuario),
    nombre           VARCHAR(150) NOT NULL,
    ruta_archivo     VARCHAR(255) NOT NULL,
    contenido_original BYTEA,
    sha256 VARCHAR(64),
    tipo_archivo VARCHAR(80),
    caracteres INTEGER,
    fecha_subida     TIMESTAMP   NOT NULL DEFAULT NOW()
);

CREATE TABLE fragmento_documento (
    id_fragmento     SERIAL      PRIMARY KEY,
    id_documento     INTEGER     NOT NULL REFERENCES documento(id_documento) ON DELETE CASCADE,
    orden            INTEGER     NOT NULL,
    texto            TEXT        NOT NULL,
    UNIQUE (id_documento, orden)
    -- Para búsqueda semántica se puede añadir una columna "embedding vector(384)" con la extensión pgvector.
);

CREATE TABLE observacion_ia (
    id_observacion   SERIAL      PRIMARY KEY,
    id_reporte       INTEGER     NOT NULL REFERENCES reporte_avance(id_reporte) ON DELETE CASCADE,
    id_documento     INTEGER     REFERENCES documento(id_documento) ON DELETE SET NULL,
    diferencia       TEXT        NOT NULL,
    fecha_hora       TIMESTAMP   NOT NULL DEFAULT NOW()
);

CREATE TABLE consulta_asistente (
    id_consulta      SERIAL      PRIMARY KEY,
    id_usuario       INTEGER     NOT NULL REFERENCES usuario(id_usuario),
    id_proyecto      INTEGER     REFERENCES proyecto(id_proyecto) ON DELETE SET NULL,
    id_documento     INTEGER     REFERENCES documento(id_documento) ON DELETE SET NULL,
    pregunta         TEXT        NOT NULL,
    respuesta        TEXT        NOT NULL,
    fecha_hora       TIMESTAMP   NOT NULL DEFAULT NOW()
);

-- ---------- Índices para las consultas más frecuentes ----------
CREATE INDEX idx_tarea_proyecto      ON tarea(id_proyecto);
CREATE INDEX idx_tarea_responsable   ON tarea(id_responsable, estado);
CREATE INDEX idx_tarea_entrega       ON tarea(fecha_entrega) WHERE estado <> 'entregada';
CREATE INDEX idx_reporte_tarea       ON reporte_avance(id_tarea, fecha_hora);
CREATE UNIQUE INDEX idx_reporte_momento_dia ON reporte_avance(id_tarea,id_usuario,fecha_reporte,momento);
CREATE UNIQUE INDEX idx_alerta_rf11_vigente ON alerta(id_tarea,tipo) WHERE vigente AND referencia IS NOT NULL;
CREATE INDEX idx_alerta_abiertas     ON alerta(id_tarea) WHERE estado = 'abierta';
CREATE INDEX idx_documento_proyecto  ON documento(id_proyecto);

-- RF-08: la condición pendiente se calcula con los reportes actuales.
-- Solo se persiste la lectura, por persona y ocurrencia; no se borra información.
CREATE TABLE IF NOT EXISTS recordatorio_lectura (
    id_usuario INTEGER NOT NULL REFERENCES usuario(id_usuario) ON DELETE CASCADE,
    id_tarea INTEGER NOT NULL REFERENCES tarea(id_tarea) ON DELETE CASCADE,
    id_responsable INTEGER NOT NULL REFERENCES usuario(id_usuario) ON DELETE CASCADE,
    momento VARCHAR(12) NOT NULL CHECK (momento IN ('inicio_dia','fin_dia','cada_3_dias')),
    fecha DATE NOT NULL,
    leido_en TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id_usuario,id_tarea,id_responsable,momento,fecha)
);

-- ---------- Datos iniciales ----------
INSERT INTO rol (id_rol, nombre, descripcion) VALUES
 (1,'gerencia','Consulta el avance general de todos los proyectos'),
 (2,'jefe_area','Asigna roles y tareas y atiende las alertas de su área'),
 (3,'colaborador','Actualiza el estado de sus tareas y registra reportes de avance'),
 (4,'administrador','Gestiona usuarios, roles y parámetros del sistema');

CREATE UNIQUE INDEX idx_documento_contenido ON documento(id_proyecto,sha256) WHERE sha256 IS NOT NULL;

CREATE TABLE IF NOT EXISTS login_intento (
    clave CHAR(64) PRIMARY KEY,
    ventana UUID NOT NULL,
    intentos SMALLINT NOT NULL CHECK (intentos BETWEEN 1 AND 5),
    vence_en TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_intento_expira ON login_intento(vence_en);
ALTER TABLE login_intento ENABLE ROW LEVEL SECURITY;

-- Cambios de responsable, fecha y datos de una tarea (migración 015).
CREATE TABLE IF NOT EXISTS historial_tarea (
    id_cambio      SERIAL      PRIMARY KEY,
    id_tarea       INTEGER     NOT NULL REFERENCES tarea(id_tarea) ON DELETE CASCADE,
    id_usuario     INTEGER     NOT NULL REFERENCES usuario(id_usuario),
    campo          VARCHAR(20) NOT NULL
                   CHECK (campo IN ('responsable','fecha_entrega','titulo','descripcion','rol_asignado','github_issue')),
    valor_anterior TEXT,
    valor_nuevo    TEXT,
    fecha_hora     TIMESTAMP   NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')
);
CREATE INDEX IF NOT EXISTS idx_historial_tarea ON historial_tarea(id_tarea, fecha_hora);

-- Vínculo de usuarios y tareas con GitHub (migración 016).
ALTER TABLE usuario ADD COLUMN IF NOT EXISTS github_login VARCHAR(39);
CREATE UNIQUE INDEX IF NOT EXISTS idx_usuario_github_login ON usuario (lower(github_login)) WHERE github_login IS NOT NULL;
ALTER TABLE tarea ADD COLUMN IF NOT EXISTS github_issue INTEGER CONSTRAINT tarea_github_issue_check CHECK (github_issue IS NULL OR github_issue > 0);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tarea_github_issue ON tarea (id_proyecto, github_issue) WHERE github_issue IS NOT NULL;

-- Notificaciones push (migración 018).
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
