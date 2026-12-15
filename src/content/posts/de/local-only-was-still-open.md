---
title: Nur auf meinem Rechner und trotzdem offen für andere Websites
description: FF läuft auf meinem eigenen Rechner, und aus dem Netz kommt niemand heran. Vergessen hatte ich den Browser, der Code von jeder Seite ausführt, die ich öffne. Zwei alte Tricks, die zwei Prüfungen dagegen und warum jede die andere braucht.
date: 2026-12-15
tags: [ff, security, browser]
---

FF ist das [Werkzeug für Liquiditätsprognosen](/erol-blog/de/posts/walk-forward-not-k-fold/), über das ich hier schon geschrieben habe. Es läuft auf meinem eigenen Rechner und hat noch keine Anmeldung: Jede Anfrage gilt als lokaler Admin. Damit fühlte ich mich wohl, denn der Server lauscht nur auf `127.0.0.1`. Kein anderer Rechner im Netz kann sich mit ihm verbinden.

Im Dezember habe ich den Code geprüft, der entscheidet, wer welche Firma sehen darf, und der war in Ordnung. Die zwei Probleme, die ich fand, lagen davor. Andere Rechner erreichen `127.0.0.1` nicht, mein Browser aber schon, und mein Browser führt Code von jeder Seite aus, die ich öffne.

In FF lagen bisher nur Beispieldaten, es ging also nichts verloren. Mit den Konten einer echten Firma wäre das hier ein anderer Text geworden.

## Senden, ohne lesen zu dürfen

Der erste Trick braucht ein paar Zeilen auf einer beliebigen Website:

```js
const form = new FormData();
form.append('file', new Blob(['date,amount\n2026-12-01,1']), 'x.csv');
fetch('http://127.0.0.1:8000/companies/<id>/uploads', { method: 'POST', body: form });
```

Ich dachte früher, CORS verhindere das. Tut es nicht. CORS entscheidet, ob die Seite die Antwort *lesen* darf. Bei manchen Anfragen, etwa einer mit JSON, fragt der Browser den Server vorher um Erlaubnis. Ein Datei-Upload gehört nicht dazu: Formulare konnten Webseiten schon lange vor CORS an andere Websites schicken, also geht er ohne Nachfrage hinaus.

Ich habe es an einem kleinen Testserver ausprobiert. Die Seite sieht `Failed to fetch`, was nach einer Ablehnung aussieht. Die Datei war trotzdem gespeichert.

Bei FF hätte die Seite außerdem die ID der Firma kennen müssen, und das ist ein langer Zufallswert. Das klingt beruhigend, bis zum zweiten Trick.

## Zur selben Website werden

Browser trennen Websites nach ihrer Herkunft: Protokoll, Name und Port. Der Name wird im DNS nachgeschlagen, und was das DNS antwortet, bestimmt, wem die Domain gehört.

Eine bösartige Seite kann also von `evil.example` geladen werden, und danach wird die Adresse von `evil.example` auf `127.0.0.1` geändert. Die nächste Anfrage dieser Seite geht an meinen Rechner. Für den Browser hat sich nichts geändert. Es ist immer noch dieselbe Website, die mit sich selbst spricht, also spielt CORS keine Rolle, und die Seite darf alles lesen: die Liste der Firmen, ihre IDs und ihre Kontostände. Das nennt sich DNS-Rebinding.

## Zwei Prüfungen

Die Anfrage verrät sich selbst. Der Browser glaubt weiterhin, mit `evil.example` zu sprechen, und schreibt das in den `Host`-Header. FF antwortet jetzt nur noch auf Namen, die es kennt. Starlette, auf dem FastAPI aufbaut, bringt diese Prüfung schon mit:

```python
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=["127.0.0.1", "localhost"],
)
```

Für den Upload gibt es einen zweiten Header. Schickt eine Seite so eine Anfrage an eine andere Website, fügt der Browser einen `Origin` mit der Adresse der Seite hinzu, und die Seite kann ihn nicht ändern. FF lehnt jede Anfrage ab, die etwas verändern würde, wenn ihr `Origin` weder FF selbst ist noch auf einer kurzen Liste steht:

```python
own = urlsplit(origin).netloc == host
if own or origin in allowed_origins:
    return await self.app(scope, receive, send)
```

Jede Prüfung braucht die andere. Nach einem Rebinding steht in `Origin` und `Host` gleichermaßen `evil.example`, die zweite Prüfung wäre also zufrieden. Nur die Liste bekannter Namen hält das auf. Die Liste wiederum hilft nicht gegen den Upload, denn der ist wirklich an `127.0.0.1` gerichtet.

Anfragen ohne `Origin` kommen weiterhin durch. Sie stammen von Skripten und Kommandozeilenwerkzeugen, und die sind keine Webseite in meinem Browser.

Ein Test schickt die unbequemen Fälle: `127.0.0.1.evil.example`, eine Adresse aus dem lokalen Netz, den richtigen Namen mit falschem Port und den `Origin` `null`.

## Was der Browser inzwischen tut

Browser fangen an, diese Lücke selbst zu schließen. [Chrome fragt seit Version 142 nach](https://developer.chrome.com/blog/local-network-access), bevor sich eine öffentliche Website mit dem lokalen Netz oder dem Rechner selbst verbinden darf. Das ist eine gute Änderung, und ich bin trotzdem froh, dass die Prüfungen in FF stecken. Die Nachfrage hängt davon ab, welcher Browser läuft und was jemand anklickt. Der Server kann einfach Nein sagen.

## Die Korrektur hatte ihre eigene Falle

Für einen echten Server lässt sich die Namensliste ändern, mit einer Einstellung namens `FF_ALLOWED_HOSTS`. In meiner ersten Anleitung stand, man solle dort den Namen des Servers eintragen. Die Einstellung *ersetzt* aber die Standardliste, ein Server nach dieser Anleitung hätte also `127.0.0.1` abgelehnt. Und genau diese Adresse benutzen sein eigener Health-Check, die Überwachung und das Backup-Skript. Der Server wäre gelaufen und hätte sich selbst als kaputt gemeldet.

Noch war niemand der Anleitung gefolgt. Jetzt steht darin, dass `127.0.0.1` und `localhost` in der Liste bleiben müssen, mit einem Beispiel zum Kopieren.

## Was ich mitgenommen habe

„Läuft nur lokal“ beschreibt das Netz. Es sagt nichts über die Programme auf demselben Rechner, und eines davon ist dazu da, fremden Code auszuführen. Bevor FF woanders läuft, braucht es immer noch eine Anmeldung, und die beiden Prüfungen bleiben auch dann.

Wer ein Werkzeug ohne Passwort auf `localhost` hat, kann sich eine einfache Frage stellen: Was antwortet es, wenn im `Host`-Header ein Name steht, den es noch nie gehört hat?
