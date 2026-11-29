import { configDBDesdeEntorno } from '../lib/db-config.mjs';
import fs from "node:fs";
import pg from "pg";
if (!process.env.DATABASE_URL) throw new Error("Falta DATABASE_URL en .env.local");
const c = new pg.Client(configDBDesdeEntorno());
try { await c.connect(); await c.query(fs.readFileSync(new URL("../db/migrations/015_sesion_y_cambios_tarea.sql", import.meta.url), "utf8")); console.log("Sesiones revocables e historial de tareas: migración aplicada sin borrar datos."); } finally { await c.end(); }
