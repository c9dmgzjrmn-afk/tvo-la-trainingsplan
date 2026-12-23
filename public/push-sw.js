// Teil des Service Workers: zeigt Erinnerungen an und öffnet beim Antippen die App
self.addEventListener('push', (event) => {
  let d = {}
  try { d = event.data.json() } catch { /* ohne Inhalt: Standardtext */ }
  event.waitUntil(self.registration.showNotification(d.title || 'Heute ist Krafttraining', { body: d.body || '', icon: 'icon-192.png', tag: d.title || 'erinnerung', lang: 'de' }))
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    return open ? open.focus() : self.clients.openWindow(self.registration.scope)
  })())
})
