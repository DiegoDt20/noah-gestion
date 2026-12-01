#!/bin/sh
# Punto de entrada: carga el certificado de la base y arranca el servicio pedido.
set -e
if [ -n "$DATABASE_CA_CERT_FILE" ] && [ -f "$DATABASE_CA_CERT_FILE" ]; then
  DATABASE_CA_CERT="$(cat "$DATABASE_CA_CERT_FILE")"; export DATABASE_CA_CERT
fi
case "$1" in
  app)
    node scripts/preparar-base.mjs
    exec node node_modules/next/dist/bin/next start -H 0.0.0.0 -p "${PORT:-3000}" ;;
  programador)
    exec node scripts/programador.mjs ;;
  *)
    exec "$@" ;;
esac
