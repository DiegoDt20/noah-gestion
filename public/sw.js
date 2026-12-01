// Service worker de NOAH TECH: muestra las notificaciones push aunque la aplicación esté cerrada.
// No guarda páginas en caché: los datos siempre se consultan en línea.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { cuerpo: e.data ? e.data.text() : '' }; }
  const url = typeof d.url === 'string' && d.url.startsWith('/') ? d.url : '/';
  e.waitUntil(self.registration.showNotification(d.titulo || 'NOAH TECH', {
    body: d.cuerpo || '', icon: '/iconos/icono-192.png', badge: '/iconos/insignia-96.png', lang: 'es', data: { url }, tag: url,
  }));
});

// Al tocar la notificación se enfoca una ventana abierta o se abre la sección indicada.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const destino = new URL(e.notification.data?.url || '/', self.location.origin).href;
  e.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const v of ventanas) if (new URL(v.url).origin === self.location.origin) { await v.focus(); return v.navigate(destino); }
    return self.clients.openWindow(destino);
  })());
});
