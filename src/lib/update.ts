/** So lange nach dem Öffnen darf die Seite von selbst neu laden, danach könnte jemand schon etwas eingeben */
const FRESH = 10_000

/**
 * Beim Öffnen kommt die App aus dem Zwischenspeicher, eine neue Version lädt im Hintergrund.
 * Ist sie gleich nach dem Öffnen fertig, wird sie sofort gezeigt, sonst meldet onLate, dass Neuladen lohnt.
 * Gesucht wird auch, wenn die offene App wieder nach vorn kommt.
 */
export function watchUpdates(onLate: () => void): () => void {
  // Ohne controller ist es der erste Besuch, dann ist die Seite schon neu
  if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return () => {}
  const sw = navigator.serviceWorker
  const changed = () => { if (performance.now() < FRESH) location.reload(); else onLate() }
  const look = () => { if (document.visibilityState === 'visible') void sw.getRegistration().then((r) => r?.update()).catch(() => {}) }
  sw.addEventListener('controllerchange', changed)
  document.addEventListener('visibilitychange', look)
  return () => { sw.removeEventListener('controllerchange', changed); document.removeEventListener('visibilitychange', look) }
}
