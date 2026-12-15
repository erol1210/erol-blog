---
title: Jeder Text hier hat einen Fingerabdruck
description: Die Zeichnung neben jedem Titel ist ein Hash des Dateinamens, von einem betrunkenen Läufer über ein 17×9-Brett getragen. So funktioniert es.
date: 2026-11-16
tags: [diese-seite, hashing]
---

Neben jedem Text auf dieser Seite steht eine kleine magentafarbene Strichzeichnung. Es ist keine Illustration, und niemand hat sie gezeichnet. Es ist der Dateiname des Textes, durch SHA-256 geschickt und von einem Algorithmus aus OpenSSH in ein Bild verwandelt.

## Woher die Idee kommt

Wer `ssh-keygen -lv` ausführt, bekommt unter dem Fingerabdruck des Schlüssels so etwas zu sehen:

```text
+-----[erol]------+
|       .o ..o.=. |
|      .+ .oo.. + |
|      o.E.oo  o .|
|       o.o.. . o.|
|      . S..   + +|
|       = .  ..++.|
|      . o  . =o=.|
|       . .. ..O++|
|      ....  .+oBo|
+----[SHA256]-----+
```

Diese Box heißt *Randomart*. Menschen vergleichen 64 Hex-Zeichen schlecht, merken aber schnell, wenn ein Bild anders aussieht. So fällt ein geänderter Server-Schlüssel eher auf. Der Algorithmus dahinter hat einen schönen Namen: der **betrunkene Läufer** (im Original *drunken bishop*).

## Der Weg

Ein Läufer startet in der Mitte eines 17×9-Bretts. Der Hash wird Byte für Byte gelesen, und jedes Byte ergibt vier Züge zu je zwei Bits, beginnend mit dem niederwertigsten Paar:

- das erste Bit wählt links (0) oder rechts (1),
- das zweite Bit wählt oben (0) oder unten (1).

Jeder Zug ist also diagonal, wie beim Läufer im Schach. Würde ein Zug das Brett verlassen, rutscht der Läufer stattdessen an der Wand entlang. Jedes Feld zählt, wie oft es besucht wurde; ssh druckt vielbesuchte Felder mit dichteren Zeichen (`.`, `o`, `+`, `=`, `*`, `B`, `O`, `X` usw.), markiert den Start mit `S` und das Ende mit `E`.

Ein SHA-256-Digest hat 32 Bytes, der Läufer macht also 128 Züge. Der Kern in TypeScript:

```ts
for (const byte of digest) {
  for (let step = 0; step < 4; step++) {
    const bits = (byte >> (step * 2)) & 0b11;
    x = clamp(x + (bits & 1 ? 1 : -1), 0, 16);
    y = clamp(y + (bits & 2 ? 1 : -1), 0, 8);
    visits[y * 17 + x]++;
  }
}
```

## Zeichnen statt drucken

Diese Seite behält den Weg und lässt die Zeichen weg. Die Route des Läufers wird zu einer durchgehenden Linie, mehrfach besuchte Felder werden zu Tintenpunkten, die mit der Anzahl wachsen, der Start ist ein offenes Quadrat und das Ende ein gefüllter Magenta-Punkt. Weil jeder Schritt diagonal ist, sieht die Linie immer aus wie von einem Stiftplotter.

Der Seed ist der Dateiname des Textes, nicht sein Titel. Deshalb teilen sich die englische, deutsche und türkische Fassung dieselbe Zeichnung: Der Fingerabdruck gehört zur Idee, nicht zur Sprache. Ein korrigierter Tippfehler im Titel ändert ihn auch nicht.

Alles passiert beim Build. Für die Zeichnungen läuft kein JavaScript im Browser, nur SVG, das beim Bauen der Seite erzeugt wird.

## Warum der Aufwand

Eine Blog-Übersicht ist eine Liste von Titeln, die alle gleich aussehen. Ein Fingerabdruck gibt jedem Text ein Gesicht, ohne dass ich ein Stockfoto suchen muss, und dieses Gesicht ist ehrlich: berechnet, einzigartig und in zehn Jahren noch genauso.

## Nachtrag, 15. Dezember 2026

„Eine durchgehende Linie“ stimmte im ersten Monat nicht. Auf der Startseite und am Anfang jedes Textes fehlte etwa die Hälfte der Linie. Die Punkte waren alle da, aber durch manche lief keine Linie. Vollständig waren nur die kleinen Zeichnungen in den Listen.

Die Linie zeichnet sich beim Öffnen der Seite selbst. Der übliche Trick dafür: Man gibt dem Pfad mit `pathLength="1"` die Länge 1, macht ihn zu einem einzigen Strich dieser Länge und schiebt den Strich ins Bild:

```css
.fp-line {
  vector-effect: non-scaling-stroke; /* same thin line at every size */
  stroke-dasharray: 1;               /* one dash, as long as the whole path */
}
```

Die beiden Regeln vertragen sich nicht. Mit `non-scaling-stroke` berechnet Chrome die Länge des Strichs, bevor die Zeichnung vergrößert wird, und legt ihn danach auf die vergrößerte Linie. Auf der Startseite ist die Zeichnung fast viermal so groß wie im Original, also deckte der Strich nur etwa ein Viertel des Weges ab. Dann kam eine gleich lange Lücke, noch ein Strich und noch eine Lücke. Bei den kleinen, verkleinerten Zeichnungen war der Strich länger als die Linie, dort fehlte nichts.

Die Korrektur ist eine einzige Zahl: Der Strich ist jetzt 6 statt 1 lang, mehr als jede Zeichnung hier braucht. Aufgefallen ist es mir erst, als ich für jeden Text ein Vorschaubild gemacht und eines davon genau genug angesehen habe, um mich über einen einzelnen freischwebenden Punkt zu wundern. Der Weg selbst war immer richtig, der Fingerabdruck auch. Nur der Stift hob zwischendurch vom Papier ab.
