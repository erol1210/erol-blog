---
title: Mein Modell kam auf 0,994 und hat nichts vorhergesagt
description: Ein Klassifikator für Liquiditätsengpässe sah mit k-facher Kreuzvalidierung fast perfekt aus. Die Walk-forward-Auswertung zeigte, dass er nur den heutigen Kontostand mit einer Schwelle verglich. Was ich geändert habe und was ich heute berichte.
date: 2026-12-01
tags: [ff, machine-learning, evaluation]
draft: true
---

FF ist ein Werkzeug, das kleine Unternehmen warnen soll, bevor ihnen das Geld ausgeht. Es liest die eigenen Exporte eines Unternehmens – Zahlungsströme, Forderungen, Verbindlichkeiten, feste Verpflichtungen –, baut daraus den täglichen Kontostand nach und stellt für jeden Tag eine Frage: *Fällt der Saldo in den nächsten 30 Tagen unter einen Sicherheitspuffer?*

Das erste Modell war eine schlichte logistische Regression mit vierzehn Merkmalen. Ich habe es so ausgewertet, wie es die meisten Tutorials zeigen, mit stratifizierter k-facher Kreuzvalidierung, und bekam einen ROC-AUC von **0,994**.

Diese Zahl war der erste echte Fehler im Projekt.

## Warum k-fold bei Zeitreihen lügt

K-fold mischt die Zeilen und nimmt an, dass sie unabhängig sind. Meine waren es nicht. Jede Zeile ist ein Kalendertag, und ihr Label wird aus den *nächsten 30 Tagen* berechnet. Zwei Zeilen im Abstand von einem Tag teilen sich 29 dieser 30 Tage. Mischt man sie in Folds, landet fast dieselbe Zukunft auf beiden Seiten jedes Splits: Das Modell wird an Tagen getestet, deren Antwort es praktisch schon gesehen hat.

Das zweite Problem war leiser. Das Guthaben der Beispielfirma wuchs über das Jahr stetig, also waren „Liquiditätsengpass“ und „früh in der Zeitreihe“ dasselbe. Ich habe geprüft, was ein einzelnes Merkmal schafft:

| Messung | Wert |
|---|---|
| ROC-AUC, gemischtes k-fold, 14 Merkmale | 0,994 |
| ROC-AUC, nur aktueller Kontostand | 0,9926 |

Vierzehn Merkmale, und fast die ganze Punktzahl kam von einem davon. Das Modell hatte gelernt, den heutigen Saldo mit dem Puffer zu vergleichen. Das ist eine Schwelle, keine Prognose. Gemischtes k-fold hat das verdeckt, weil beide Seiten jedes Splits denselben steigenden Trend sahen.

## Walk-forward: nur nutzen, was man damals wissen konnte

Der Ersatz ist die Regel, an die sich ein Live-System ohnehin halten muss. Um Tag `d` zu bewerten, darf das Modell nur mit Zeilen trainieren, deren 30-Tage-Ergebnis an `d` schon feststand:

```text
as_of_date + horizon_days <= d
```

Das Trainingsfenster wächst, während der Lauf durch die Historie voranschreitet. Für jeden bewerteten Tag werden die vorhergesagte Wahrscheinlichkeit, das tatsächliche Ergebnis und der wirklich eingetretene Saldo festgehalten. Tage, die sich nicht bewerten lassen – zu wenig Historie oder bisher nur eine Klasse im Fenster –, werden gezählt und berichtet, nicht still verworfen. Ein Backtest, der nicht laufen konnte, ist auch ein Befund.

Die Engine selbst lässt sich leicht prüfen: Auf einer synthetischen Reihe mit wiederkehrendem, lernbarem Muster bewertet sie 159 Tage mit 100 % Genauigkeit. Wenn sie also sagt, ein Modell sei schwach, dann ist es schwach.

## Eine Baseline zu schlagen reicht auch nicht

Mit Walk-forward habe ich drei weitere Beispielfirmen ergänzt, deren Guthaben wirklich auf und ab geht, Horizont und Puffer je Firma abgestimmt und geschrieben, alle drei schlügen ihre Baseline „deutlich“.

Dieser Satz hat einen zweiten Blick nicht überstanden. Meine Baseline war die Mehrheitsklasse des jeweiligen *Trainings*fensters. Zwei der Firmen hatten ihren Engpass früh, ihre frühen Fenster bestanden also überwiegend aus Engpässen, und die Baseline sagte weiter „Engpass“ voraus, in eine ruhige Zukunft hinein. Sie kam auf 42 % und 4 % – leicht zu schlagen. Die ehrliche Messlatte ist einfach *„nie ein Engpass“*, an denselben Tagen gemessen: 92 %, 96 % und 87 %. Dagegen waren die Abstände des Modells echt, aber klein: +7,4, +2,4 und +7,2 Prozentpunkte. Ich habe den Bericht korrigiert.

Dann kam der Vergleich dazu, mit dem ich hätte anfangen sollen: eine Regel ganz ohne Modell. **Melde einen Engpass, wenn der Saldo heute schon unter dem Puffer liegt.** Ein Modell, das diese Regel nicht schlägt, erkennt Unterschreitungen, statt sie vorherzusagen. Bei einer der drei Firmen gewann die Regel bei der Genauigkeit (96,6 % gegenüber 94,2 %) und beim F1-Wert. Die Oberfläche sagt das auf der Seite dieser Firma.

## Was FF heute berichtet

Jede Zahl in der App stammt aus der Walk-forward-Auswertung; die alten k-fold-Werte bleiben nur als gekennzeichnete, optimistische Referenz. Neben jedem Ergebnis steht:

- die Quote von „nie ein Engpass“ und die Regel „schon unter dem Puffer“, an denselben Tagen gemessen;
- ob das Ergebnis belastbar ist – mindestens zehn bewertete Tage *je* Ausgang, was eine der Firmen nicht erreicht;
- für jede Risikoangabe, ob dieser Bereich sich im Backtest als verlässlich erwiesen hat.

All das läuft auf Beispiel- und Stresstestdaten. Was echte Unternehmensdaten noch bräuchten, steht im Projekt als eigener Bericht.

## Was ich mitgenommen habe

Eine Punktzahl, die zu gut aussieht, ist eine Frage, kein Ergebnis. Die nützliche Arbeit war kein besseres Modell – die logistische Regression schlägt Random Forest und Gradient Boosting, die ich ausprobiert habe, weiterhin –, sondern eine Auswertung, die sich weigert, in die Zukunft zu schauen, und Baselines, die ein Modell wirklich schlagen muss. Die 0,994 war die selbstbewussteste Zahl im Projekt und die am wenigsten wahre.
