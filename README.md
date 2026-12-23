# LA Trainingsplan

Online: https://c9dmgzjrmn-afk.github.io/tvo-la-trainingsplan/

Trainings-App für eine Leichtathletik-Gruppe: Der Trainer stellt Pläne mit Sätzen, Wiederholungen und Gewicht ein (SOLL),
die Athleten tragen beim Training ihr IST ein, der Trainer sieht Ergebnisse und Entwicklung.
Web-App (PWA) für Android und iPhone, Technik: Vite, React, TypeScript, Supabase.

- `npm run dev`: lokal starten. Ohne Supabase-Daten läuft die Demo mit Beispieldaten.
- `npm run build:demo`: Demo als einzelne Datei `dist-demo/kraftraum-demo.html`
- `npm run build`: echte App nach `dist/`

## Datenschutz
Athleten brauchen keine E-Mail, nur einen Code vom Trainer. Jeder sieht nur die eigenen Daten, der Trainer alle.
Das erzwingt die Datenbank (`supabase/schema.sql`), geprüft mit `supabase/test-rls.sql`. Schriften liegen in der App, kein Abruf bei Google.

## Online stellen
1. Eigenes Supabase-Projekt anlegen (Region EU), `supabase/schema.sql` und danach `supabase/02-mehrere-trainer.sql` im SQL Editor ausführen.
2. Unter Authentication die anonyme Anmeldung ("Anonymous sign-ins") einschalten. Das Limit pro Stunde und IP-Adresse prüfen, falls sich alle im selben WLAN anmelden.
3. `.env.production` enthält URL und Publishable key (beide dürfen öffentlich sein). Ein Push auf `main` stellt die App über GitHub Pages online (Settings > Pages > Source: GitHub Actions).
4. Trainer registriert sich zuerst und gründet die Gruppe. Danach kann niemand sonst eine Gruppe gründen. Weitere Trainer lädt er in den Einstellungen per Code ein.
5. Für Trainingsgruppen, Bilder und Erinnerungen: Edge Function `erinnerung` mit dem Inhalt von `supabase/functions/erinnerung/index.ts` anlegen und dort "Verify JWT" ausschalten. Danach `supabase/03-gruppen-bilder-erinnerung.sql` ausführen (bei einem anderen Projekt vorher die Adresse in `push_config` anpassen).

6. Für die Monatswertung `supabase/04-monatssieger.sql` ausführen.

## Erinnerungen
Die Datenbank prüft alle fünf Minuten (pg_cron), wer an einem Trainingstag erinnert werden will, und ruft dann die Edge Function auf. Diese verschickt Web-Push-Nachrichten. Die Schlüssel entstehen beim ersten Aufruf von selbst. Auf dem iPhone klappt das nur, wenn die App auf dem Home-Bildschirm liegt.

## Noch offen
Passwort vergessen für den Trainer, Test mit echtem Supabase-Projekt.
