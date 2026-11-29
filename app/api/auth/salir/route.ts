import { NextResponse } from "next/server";

// Destino de las páginas cuando el token ya no es válido (usuario desactivado, rol cambiado o
// sesión revocada): elimina la cookie y lleva al inicio de sesión sin bucles de redirección.
export async function GET(req: Request) {
  const res = NextResponse.redirect(new URL("/login?sesion=expirada", req.url));
  res.cookies.set("token", "", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 0 });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
