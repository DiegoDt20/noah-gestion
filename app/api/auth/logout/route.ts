import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { revocarSesiones, sesionDesdeToken } from "@/lib/auth";

// Cierra la sesión y revoca el token en el servidor: una copia del token deja de ser válida.
export async function POST() {
  const token = (await cookies()).get("token")?.value;
  if (token) {
    try {
      const s = await sesionDesdeToken(token);
      if (s) await revocarSesiones(s.id);
    } catch { /* La cookie se elimina igualmente. */ }
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set("token", "", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 0 });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
