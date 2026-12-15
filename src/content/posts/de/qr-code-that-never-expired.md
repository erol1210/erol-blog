---
title: Der QR-Code in meinem Abschlussprojekt lief nie ab
description: QR Yoklama steckte schlichtes Base64-JSON in den Anwesenheitscode, ohne Signatur und ohne Ablaufzeit. Die Neufassung signiert den Code, lässt ihn nach einer Minute ablaufen und prüft bei jedem Kurs, wem er gehört.
date: 2026-12-02
tags: [qr-yoklama, security, flask]
---

QR Yoklama erfasst die Anwesenheit im Unterricht per QR-Code. Die Lehrkraft wählt Kurs und Datum und wirft den Code an den Beamer. Studierende scannen ihn mit dem Handy, und die Anwesenheitsliste füllt sich von selbst. Es war mein Abschlussprojekt. Als ich darauf zurückkam, habe ich es unverändert ins Repository übernommen und gelesen, als hätte es jemand anderes geschrieben.

Es funktionierte. Jede Demo lief gleich ab: Die Lehrkraft zeigt den Code, eine Studentin scannt, der Name erscheint. Keiner der Fehler unten war in diesen Demos zu sehen.

## Was im QR-Code steckte

```python
payload = json.dumps({"ogretmen_id": ..., "tarih": tarih, "course_id": course_id})
encoded = base64.urlsafe_b64encode(payload.encode()).decode()
```

Der Code war ein Link auf `/ogrenci/katilim?data=<dieser Text>`: eine Lehrkraft-ID, ein Datum und eine Kurs-ID. Base64 ist eine Kodierung, kein Schloss. Wer den Code einmal gescannt hatte, konnte ihn dekodieren, die drei Felder lesen, das Datum ändern und neu kodieren. Der Server prüfte nur zwei Dinge: Ist die Person in dem Kurs eingeschrieben, und hat sie für dieses Datum schon einen Eintrag? Also:

- Ein einziger Scan reichte, um sich für alle restlichen Stunden des Semesters als anwesend einzutragen.
- Ein Foto des Codes, an jemanden zu Hause geschickt, funktionierte, wann immer diese Person wollte.

Nichts am Code hatte ein Ablaufdatum, und nichts bewies, woher er kam.

## Ein signierter Code, der nach einer Minute abläuft

Die Neufassung signiert den Inhalt mit `itsdangerous.URLSafeTimedSerializer` und dem geheimen Schlüssel der App. Das signierte Token hält außerdem fest, wann es erzeugt wurde. Der Server lehnt Tokens mit falscher Signatur ab und ebenso alle, die älter als 60 Sekunden sind. Alte, unsignierte Codes werden abgewiesen. Ein Test schickt dem Server genau den Inhalt, den die ursprüngliche App erzeugt hat, und prüft, dass er damit nichts erreicht.

Ein Code, der nach einer Minute abläuft, braucht einen Bildschirm, der mithält. Die Seite der Lehrkraft holt alle 20 Sekunden einen neuen Code und zeigt darunter einen Countdown-Balken.

![Die QR-Seite der Lehrkraft: der Code einer Stunde und ein Countdown-Balken bis zum nächsten.](../../../assets/work/qr-1.png)

Ein Code steht höchstens 20 Sekunden auf dem Bildschirm. Die übrigen 40 Sekunden sind Puffer für ein langsames Handy oder ein langsames Netz. Ein Foto, das jemand nach Hause schickt, ist innerhalb einer Minute wertlos.

Einen Haken gab es: die Anmeldung. Wer nicht angemeldet ist, landet nach dem Scannen auf der Login-Seite. Ein Passwort einzutippen kann leicht länger als eine Minute dauern. Deshalb prüft der Server das Token im Moment des Scans und hält das geprüfte Ergebnis bis zu zehn Minuten in der Session. Er hält das Ergebnis, nicht das Token. Entscheidend ist der Moment, in dem im Raum gescannt wurde, nicht wie lange die Anmeldung gedauert hat.

## Wer einen Kurs sehen darf

Die zweite Art von Fehler war leiser: Seiten, die prüften, ob jemand angemeldet war, aber nicht, ob der Kurs ihm gehörte.

- Die beiden Excel-Exporte prüften gar nichts. Wer die URL kannte, konnte die gesamte Anwesenheitshistorie eines Kurses herunterladen, und Kurs-IDs sind fortlaufende Zahlen.
- Die Detailansicht und das Formular für die manuelle Anwesenheit prüften nur, dass *irgendeine* Lehrkraft angemeldet war. Jede Lehrkraft konnte den Kurs einer anderen lesen und darin schreiben.

Die Neufassung hat einen Decorator, `owned_course`. Er lädt den Kurs und lehnt die Anfrage ab, wenn der Kurs nicht der angemeldeten Lehrkraft gehört. Jede Kursseite nutzt ihn. Die Tests rufen jede Route einmal ohne Anmeldung und einmal als Lehrkraft auf, der der Kurs nicht gehört.

## Kleinigkeiten, die sich summieren

- **Anmeldungen** hatten keine Begrenzung der Versuche. Jetzt sperren 5 Fehlversuche bei einem Konto innerhalb von 15 Minuten, oder 20 von einer IP-Adresse, weitere Versuche, bis der älteste Fehlversuch länger als 15 Minuten zurückliegt. Der Zähler liegt im Speicher des Prozesses. Jeder Worker zählt also für sich, und nach einem Neustart beginnt die Zählung von vorn. Der Code sagt das offen.
- **Fehlermeldungen** zeigten den Nutzern rohe Exceptions (`flash(f"Beklenmeyen hata: {e}")`, „Unerwarteter Fehler“). Jetzt sagen sie in Worten, mit denen eine Lehrkraft etwas anfangen kann, was schiefgegangen ist.
- **Doppelte Scans**: Die App prüfte, ob es schon einen Eintrag gab, und fügte dann einen neuen ein. Zwei gleichzeitige Anfragen konnten beide die Prüfung bestehen. Die Tabelle hat jetzt einen Unique-Constraint auf Kurs, Datum und Person. Wenn zwei Anfragen sich überholen, scheitert das zweite Einfügen sauber.
- **Das Datenbankschema** lag gar nicht im Repository. Ich habe es aus den Abfragen im Code rekonstruiert. Row-Level Security ist jetzt aktiv, und die öffentliche Rolle hat keine Rechte. So kann der anonyme Schlüssel, der im Browser landen kann, keine Passwort-Hashes lesen.
- **Der Browser** bekommt eine Content Security Policy ohne `'unsafe-inline'`. Alle Skripte liegen jetzt in Dateien, und die QR-Scanner-Bibliothek kommt von der App selbst. Das Token steht in der URL, deshalb verhindert `Referrer-Policy: same-origin`, dass es an fremde Seiten weitergegeben wird.

## Struktur und Tests

Das Original war eine einzige `routes.py` mit 615 Zeilen. Jetzt ist es in Blueprints für Anmeldung, Lehrkräfte, Studierende und Kurse aufgeteilt. Repositories enthalten alle Datenbankabfragen, Services kümmern sich um QR-Codes, Excel, Passwörter und die Begrenzung der Anmeldeversuche. Die Services importieren Flask nicht, und genau das macht sie leicht testbar.

Die Testsuite umfasst 374 Tests. Sie laufen gegen einen In-Memory-Ersatz für den Supabase-Client. Der verhält sich nah genug an der echten API, um echte Fehler zu finden: Er liefert nur die angefragten Spalten, verknüpft eingebettete Tabellen und vergleicht Werte als Text, wie es Query-Strings tun. Die Oberfläche gibt es über Flask-Babel auf Türkisch und Englisch, und eine fehlende Übersetzung lässt einen Test scheitern.

## Was ich daraus mitnehme

In einer Demo gibt es nur ehrliche Nutzer. Das Original tat, was es versprach, solange niemand etwas ausprobierte. Die nützliche Frage war nicht „Funktioniert es?“, sondern „Was behauptet diese Funktion?“ Der QR-Code behauptet: *Diese Person war im Raum.* Und dann: Was müsste stimmen, damit diese Behauptung stimmt? Diese Frage hat mehr gefunden, als jedes noch so lange Durchklicken des Normalfalls je gefunden hätte.

## Nachtrag, 8. Dezember 2026

Zwei Dinge in diesem Beitrag haben sich seitdem geändert.

- **Die Login-Grenzen** liegen nicht mehr im Speicher jedes einzelnen Workers. Die Zähler stehen jetzt in einer Supabase-Tabelle, die alle Worker teilen. Als Schlüssel dient ein HMAC der Matrikelnummer, des Lehrkraft-Codes oder der IP-Adresse, der Rohwert wird also nie gespeichert. Ist die Tabelle nicht erreichbar, zählt die App wieder im Speicher und schreibt eine Warnung ins Log, statt den Login scheitern zu lassen.
- **Das Foto, das nach Hause geschickt wird,** hat jetzt ein zweites Hindernis. Beim Öffnen des QR-Codes kann die Lehrkraft eine Standortprüfung einschalten. Die Position des Raums wandert in das signierte Token, und ein Scan zählt nur, wenn das Handy der Person höchstens etwa 150 Meter davon entfernt ist, plus die Genauigkeit beider Geräte. Der Standort der Studierenden wird nicht gespeichert.

## Nachtrag, 15. Dezember 2026

Eine zweite Sicherheitsprüfung hat zwei weitere Probleme gefunden. Beide sind behoben.

- **Die Login-Grenze ließ sich gegen Studierende richten.** Fünf falsche Passwörter sperrten das Konto für alle. Wer eine Matrikelnummer kannte, konnte die Person dahinter aussperren, zum Beispiel kurz vor einer Stunde. Fünf Fehlversuche sperren das Konto jetzt nur noch für die IP-Adresse, von der sie kamen. Eine eigene Grenze von 30 zählt die Fehlversuche aller Adressen zusammen, sodass auch Raten von vielen Orten aus gestoppt wird. In der gehosteten Version liegt die Grenze pro IP-Adresse jetzt bei 100 statt 20, weil sich ein ganzer Kursraum eine Adresse teilen kann.
- **Der Excel-Export vertraute den Namen.** Studierende tippen ihren Namen bei der Registrierung selbst ein. Die Bibliothek, die die Datei schreibt, macht aus Text, der mit `=` beginnt, eine Formel. Ein Name wie `=HYPERLINK(...)` wäre in der Tabelle der Lehrkraft also zur aktiven Formel geworden. Text bleibt jetzt Text, und ein Test exportiert solche Namen und prüft, dass die Datei keine Formel enthält.

Das erste Problem ist dieselbe Frage wie zuvor, nur an meine eigene Korrektur gestellt: Was könnte jemand mit dieser Funktion anfangen, der nicht ehrlich ist?
