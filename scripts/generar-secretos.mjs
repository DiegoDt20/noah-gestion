// Genera los secretos de producción como líneas para docker/produccion.env. No guarda nada por sí mismo.
// Uso (en el VPS, con la imagen ya construida):
//   docker compose --env-file docker/produccion.env run --rm --no-deps app node scripts/generar-secretos.mjs >> docker/produccion.env
import crypto from 'node:crypto';
import { generateVAPIDKeys } from 'web-push';
const k = generateVAPIDKeys();
console.log(`
# --- Secretos generados el ${new Date().toISOString().slice(0, 10)} (no los compartas ni los subas a Git) ---
POSTGRES_PASSWORD=${crypto.randomBytes(24).toString('hex')}
JWT_SECRET=${crypto.randomBytes(48).toString('base64url')}
CRON_SECRET=${crypto.randomBytes(24).toString('base64url')}
VAPID_PUBLIC_KEY=${k.publicKey}
VAPID_PRIVATE_KEY=${k.privateKey}`);
