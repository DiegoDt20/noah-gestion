# Despliegue con Docker en un VPS

Todo el sistema corre con `docker compose`:

| Servicio | Qué hace |
|---|---|
| `app` | La aplicación (Next.js en producción, usuario sin privilegios). Al arrancar espera a la base, la inicializa la primera vez (base real, sin cuentas demo) y aplica las migraciones. |
| `db` | PostgreSQL 17. Sin puertos publicados; la conexión con la app va **cifrada y verificada** (TLS con certificado propio). |
| `certificados` | Se ejecuta una sola vez: crea la CA y el certificado TLS de la base en un volumen. |
| `programador` | Notificaciones de lunes a viernes a las 08:30 y 16:30, y respaldo diario a las 02:00 (hora de Lima). |
| `caddy` | HTTPS automático con Let's Encrypt para tu dominio (perfil `https`). |

## Requisitos del VPS

- Docker Engine con el plugin `docker compose` ([instalación oficial](https://docs.docker.com/engine/install/)).
- 2 GB de RAM como mínimo (la compilación de la imagen es lo que más consume).
- Un dominio o subdominio con registro **A** apuntando a la IP del VPS.
- Puertos **80 y 443** abiertos (por ejemplo, `sudo ufw allow 80,443/tcp`). Si otro programa ya los usa (otro Caddy o Nginx), mira «Si el VPS ya tiene Nginx».

## Primera instalación

```bash
git clone https://github.com/DiegoDt20/noah-gestion.git
cd noah-gestion

# 1. Variables: copia el ejemplo y completa DOMINIO, ADMIN_* y, si la usas, ANTHROPIC_API_KEY.
cp docker/produccion.env.example docker/produccion.env
nano docker/produccion.env

# 2. Construye la imagen y agrega los secretos generados (base, sesión, notificaciones y envío programado).
docker build -t noah-gestion:latest .
docker run --rm noah-gestion:latest node scripts/generar-secretos.mjs >> docker/produccion.env
chmod 600 docker/produccion.env

# 3. Arranca todo.
docker compose --env-file docker/produccion.env up -d

# 4. Contraseña temporal del primer administrador (aparece una sola vez).
docker compose --env-file docker/produccion.env logs app | grep "Contraseña temporal"
```

Abre `https://tu-dominio`, entra con `ADMIN_CORREO` y esa contraseña, y cámbiala en **Usuarios → Restablecer contraseña** (al guardarla se cierra la sesión y vuelves a entrar con la nueva). Después crea las cuentas de tu equipo.

`docker/produccion.env` contiene secretos: no lo subas a Git (está en `.gitignore`), no lo copies por chat y guarda una copia segura fuera del servidor.

## Operación diaria

```bash
alias noah='docker compose --env-file docker/produccion.env'
noah ps                      # estado de los servicios
noah logs -f app             # registros de la aplicación (errores como JSON «error_servidor»)
noah logs programador        # notificaciones y respaldos ejecutados
```

**Actualizar a una versión nueva** (las migraciones se aplican solas al arrancar, sin borrar datos):

```bash
git pull
noah up -d --build
```

Antes de actualizar conviene un respaldo manual (`noah exec programador node scripts/respaldo.mjs`).

**Cambiar una variable** (por ejemplo, la clave de Claude): edita `docker/produccion.env` y ejecuta `noah up -d` (recrea los contenedores con la configuración nueva).

## Respaldos

- Diarios a las 02:00, en el volumen `noah_respaldos`; se conservan `RESPALDOS_CONSERVAR` copias (14 por defecto).
- Manual: `noah exec programador node scripts/respaldo.mjs`.
- **Copiar fuera del servidor** (recomendado; un respaldo que solo vive en el VPS se pierde con el VPS):

  ```bash
  noah cp programador:/app/respaldos ./respaldos-copia
  ```

- **Restaurar** en una base vacía: `scripts/restaurar.mjs` (ver `npm run db:restore` en el README); con Docker se ejecuta dentro del contenedor `programador` con `RESTAURAR_EN` apuntando a la base de destino.

## Si el VPS ya tiene Nginx (u otro proxy en 80/443)

1. Quita la línea `COMPOSE_PROFILES=https` de `docker/produccion.env` (Caddy no se inicia).
2. La aplicación queda en `127.0.0.1:3000` (cámbialo con `APP_PUERTO`). Configura tu proxy hacia ahí, con HTTPS (por ejemplo, `certbot --nginx`):

   ```nginx
   server {
     server_name noah.tudominio.com;
     location / {
       proxy_pass http://127.0.0.1:3000;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
     }
   }
   ```

HTTPS es obligatorio: sin él no funcionan las cookies seguras de sesión, la instalación como app ni las notificaciones.

## Seguridad incluida

- La base no publica puertos y solo acepta conexiones TLS (≥ 1.2) verificadas contra su propia CA; la clave privada de la CA se borra después de firmar.
- La aplicación corre con el usuario `node`, sin privilegios; la imagen no contiene `.env`, la base local ni el historial de Git.
- El arranque se niega si `JWT_SECRET` es débil o falta (`NODE_ENV=production`).
- Caddy añade HSTS y cabeceras básicas de seguridad.

## Comprobado en local (01/12/2026)

Imagen construida y sistema levantado sin Caddy: arranque limpio con base vacía (creación del administrador y 10 migraciones), inicio de sesión con cookie `Secure` y `HttpOnly`, conexiones app↔base cifradas (TLS 1.3), subida y extracción de un Word, respaldo manual con `pg_dump` sobre TLS verificado, envío programado de notificaciones y salud `200`. La configuración de Caddy se validó (`caddy validate`); el certificado real solo puede emitirse en el VPS con el dominio apuntando a él.
