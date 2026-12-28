/** So lange nach dem Öffnen darf die Seite neu laden, danach könnte jemand schon etwas eingeben */
const FRESH = 10_000

/**
 * Beim Öffnen kommt die App aus dem Zwischenspeicher, eine neue Version lädt im Hintergrund.
 * Ist sie gleich nach dem Öffnen fertig, wird sie sofort gezeigt, sonst beim nächsten Öffnen.
 */
export function showUpdates() {
  // Ohne controller ist es der erste Besuch, dann ist die Seite schon neu
  if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (performance.now() < FRESH) location.reload() }, { once: true })
}
