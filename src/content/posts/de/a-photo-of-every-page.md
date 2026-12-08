---
title: Mein PDF-Übersetzer druckte ein Foto jeder Seite
description: Die erste Version meines PDF-Übersetzers machte aus jeder Seite ein Bild in niedriger Auflösung, deckte den Text mit weißen Kästen ab und schrieb die Übersetzung darüber, in 6 Punkt. Wie die neue Version den Text stattdessen auf der Vektorseite ersetzt.
date: 2026-12-02
tags: [pdf-translator, pdf, testing]
---

PDF Translator übersetzt PDFs auf dem eigenen Rechner und versucht, das Layout zu erhalten. Es liest die Textblöcke mit PyMuPDF, übersetzt sie mit den offenen MarianMT-Modellen von Helsinki-NLP und schreibt ein übersetztes PDF sowie eine bearbeitbare Word-Datei. Gescannte Seiten laufen durch OCR. Die erste Version habe ich Ende 2025 geschrieben.

Auf den ersten Blick sah das Ergebnis gut aus. Als ich ein Jahr später zu dem Projekt zurückkam, habe ich Tests geschrieben, bevor ich irgendetwas änderte. Sie zeigten, dass es ganz und gar nicht gut war.

## Wie die erste Version eine Seite zeichnete

Für jede Seite machte der alte Code drei Dinge:

1. Er wandelte die Originalseite in ein Bild um und legte es als Hintergrund auf eine neue Seite.
2. Er zeichnete über jeden Textblock ein weißes Rechteck.
3. Er schrieb die Übersetzung in dieses Rechteck.

Das Bild entstand mit `get_pixmap()`, ohne Angabe einer Auflösung. Der Standard von PyMuPDF ist 72 dpi. Alles, was nicht übersetzt wurde, war also ein Bild mit 72 dpi: Logos, Stempel, Tabellenlinien, Zahlen, Unterschriften. Nichts davon ließ sich markieren oder durchsuchen, und beim Hineinzoomen wurde es sofort unscharf. Die weißen Rechtecke löschten außerdem alles, was unter dem Text lag: farbige Hintergründe, die Linien einer Tabellenzelle.

## Alles war 6 Punkt groß

Die Schriftgröße hatte ihren eigenen Fehler. Der Code suchte die größte Größe, bei der die Übersetzung noch in ihren Kasten passte:

```python
leftover = tp.insert_textbox(r, tx, fontsize=mid, ...)
if leftover == 0:
    best = mid
```

`insert_textbox` gibt die übrige Höhe zurück, wenn der Text passt, und eine negative Zahl, wenn nicht. Genau null ist der Wert fast nie. Die Suche hatte also nie Erfolg, und jeder Block wurde in der kleinsten getesteten Größe gezeichnet: 6 Punkt. Passte eine Übersetzung selbst in 6 Punkt nicht, hatte der Code den weißen Kasten schon gezeichnet und ließ ein leeres weißes Loch zurück, wo der Text gewesen war.

Gefunden habe ich das, weil ich die Tests zuerst geschrieben habe. Zehn davon waren als *strikt erwartete Fehlschläge* (strict xfail) markiert: Jeder beschrieb einen bestätigten Fehler und schlug fehl, solange es den Fehler gab. Die Schriftgröße war einer davon. Andere: URLs und E-Mail-Adressen wurden vor der Übersetzung durch Platzhalter ersetzt und nie zurückgesetzt, PDF-Zeilen wurden ohne Leerzeichen aneinandergehängt, und der Word-Export stürzte bei jedem PDF mit Bild ab. Die Korrekturen kamen im nächsten Commit, und jeder Test wechselte vom erwarteten Fehlschlag zu einem normalen Erfolg.

## Den Text auf der Vektorseite ersetzen

Die neue Version macht kein Foto. Sie kopiert die Originalseite so, wie sie ist, samt Vektoren, entfernt den Originaltext mit *Redactions* und schreibt die Übersetzung in denselben Kasten. Eine Redaction ist der PDF-Weg, den Inhalt eines Bereichs wirklich zu löschen statt ihn nur abzudecken. Bilder und Linien werden ausdrücklich behalten, sodass Tabellen, Hintergründe und Logos bleiben, wie sie waren, und die Seite scharf und durchsuchbar bleibt.

Der erste Versuch löschte zu viel. PyMuPDF liefert für jede Textzeile einen Kasten, und diese Kästen überlappen die Zeilen darüber und darunter ein wenig. MuPDF entfernt jedes Zeichen, das einen Redaction-Bereich berührt. Eine Zeile zu löschen, löschte also auch die Zeile darunter. Die Lösung: nur das mittlere Band jedes Zeilenkastens löschen und das obere und untere Viertel in Ruhe lassen. Dieses Band schneidet immer noch jedes Zeichen der Zeile, was MuPDF zum Entfernen reicht, und es erreicht die Nachbarzeilen nicht mehr.

![Ein erfundener türkischer Tätigkeitsbericht neben dem englischen PDF, das das Tool daraus macht: Kopfzeile, Farben, Tabelle und Unterschrift bleiben, wo sie waren.](../../../assets/work/pdf-1.png)

Ein paar weitere Details lassen das Ergebnis wie das Original aussehen:

- **Farbe und Größe.** Die Übersetzung behält die Farbe des Originaltexts und wird nie größer als das Original gezeichnet.
- **Tabellenzellen.** PyMuPDF liefert manchmal eine ganze Tabellenzeile als einen Block. Blöcke, deren Zeilen nebeneinander stehen oder große Lücken haben, werden jetzt geteilt, sodass jede Zelle einzeln übersetzt und platziert wird.
- **Nichts verschwindet.** Passt eine Übersetzung nicht, schrumpft die Schrift auf 6, dann auf 4 Punkt. Passt sie immer noch nicht, wächst der Kasten nach rechts, dann nach unten. Erst wenn auch das scheitert, gibt das Tool eine Warnung aus.
- **Kleinere Dateien.** Eingebettet werden nur die Glyphen, die wirklich vorkommen. Das Beispieldokument schrumpfte von 227 KB auf 25 KB.

Zwei Fälle nutzen noch das alte Verfahren. OCR-Text steckt in einem Bild, da gibt es nichts zu löschen, also bekommt er einen weißen Kasten. Gedrehte Seiten fallen auf ein Hintergrundbild zurück, jetzt mit 150 dpi.

## Was die Tests nicht finden konnten

Die Testsuite ersetzt das Übersetzungsmodell durch eine Attrappe, damit sie in Sekunden läuft, ohne etwas herunterzuladen. Der erste echte Durchlauf von Anfang bis Ende fand eine andere Art von Fehlern:

- Englisch nach Türkisch hatte nie funktioniert. Ein Modell `Helsinki-NLP/opus-mt-en-tr` gibt es nicht; das richtige heißt `opus-mt-tc-big-en-tr`.
- Netzwerk- und Festplattenfehler wurden als „Modell nicht gefunden“ gemeldet.
- Ein PDF zu übersetzen, das das Tool selbst erzeugt hatte, ergab leere Zeichen. Beide Dateien nutzten denselben Schriftnamen, also verwendete PyMuPDF die alte, beschnittene Schrift weiter, der die neuen Glyphen fehlten. Jede Seite bekommt jetzt einen Schriftnamen, der noch nicht vergeben ist.
- Eine Seite mit fast keinem Text wurde zur OCR geschickt, und wenn Tesseract nicht installiert war, stürzte die ganze Datei ab. Jetzt gibt das Tool eine Warnung aus und überspringt die Seite.

Manches stimmt noch nicht. Der gesamte Text wird mit einer einzigen Schriftdatei geschrieben, deshalb verlieren Überschriften ihren Fettdruck und werden kleiner als im Original. Vor einer E-Mail-Adresse kann noch ein überzähliges `_____.` stehen. Das kommt als Nächstes.

## Was ich daraus mitnehme

Ein Foto einer Seite ist keine Seite. Die alte Ausgabe sah im Viewer richtig aus, und das war der einzige Test, den sie je bestehen musste. Die Tests mit dem Attrappen-Modell fanden die Fehler in meinem Code. Der echte Durchlauf fand die Fehler in meinen Annahmen über die Welt: Modellnamen, Schriften, fehlende Werkzeuge. Ich brauchte beides.

## Nachtrag, 8. Dezember 2026

Das meiste, was noch nicht stimmte, ist behoben. Der Text wird jetzt Absatz für Absatz übersetzt und je Stilabschnitt zurückgeschrieben, sodass Fett, Kursiv und Farbe auf den richtigen Wörtern bleiben. Überschriften nutzen die Schriftfamilie des Dokuments oder eine Systemschrift mit denselben Maßen. Bei einem Testdokument derselben Art wie oben kommen Überschriften jetzt fett und in Originalgröße heraus, und die E-Mail-Adresse bleibt unversehrt. Gedrehte Seiten bleiben Vektorgrafik, statt zum Hintergrundbild zu werden, und OCR-Text wird mit der Hintergrundfarbe der Seite abgedeckt statt mit einem weißen Kasten.

Dazu kamen ein Prüfbericht mit Quelle und Übersetzung nebeneinander, der unübersetzte oder geschrumpfte Zeilen markiert, ein Glossar für Begriffe, die bleiben oder sich ändern sollen, und eine lokale Drag-and-drop-Seite.
