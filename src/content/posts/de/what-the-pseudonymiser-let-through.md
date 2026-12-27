---
title: Mein Pseudonymisierer meldete Erfolg, und die Ausweisnummern waren noch da
description: Ein Skript, das Namen aus den Dateien einer Firma entfernen soll, bevor sie die Firma verlassen, behielt jede Spalte, die es nicht kannte. Ausweisnummern und Gehälter kamen mit Exit-Code 0 durch. Warum eine Liste dessen, was weg muss, die falsche Liste war, und was das Werkzeug jetzt behält.
date: 2026-12-26
tags: [ff, privacy, python]
draft: true
---

FF ist das [Werkzeug für Liquiditätsprognosen](/erol-blog/de/posts/walk-forward-not-k-fold/), über das ich hier schon geschrieben habe. Bisher hat es nur Beispieldaten gesehen. Der nächste Schritt sind echte Exporte kleiner Unternehmen: Zahlungsströme, Forderungen, Verbindlichkeiten und Löhne. In diesen Dateien stehen die Namen von Kunden, Lieferanten und Beschäftigten, und FF braucht keinen davon. Es muss nur wissen, dass zwei Zeilen zur selben Partei gehören.

Deshalb werden die Dateien bereinigt, bevor sie die Firma verlassen. `pseudonymise.py` ist eine einzelne Python-Datei, die auf dem Rechner der Firma läuft, ohne Installation und ohne Netz. Sie ersetzt jeden Namen durch einen festen Code (`C0001` für Kunden, `S0001` für Lieferanten, `E0001` für Beschäftigte), lässt die Tabelle mit Namen und Codes in der Firma, fasst Löhne zu einer Summe pro Tag zusammen und durchsucht am Ende jede verbleibende Zelle nach jedem ursprünglichen Namen. Der Exit-Code sagt, wie es lief: 0 fertig, 1 fertig, aber bitte prüfen, 2 nichts geschrieben.

Im Dezember hat ein agentenbasierter Sicherheitsscan das Repository durchgesehen. Er nannte 47 mögliche Schwachstellen und stieß dann an sein Nutzungslimit, bevor er auch nur eine davon prüfen konnte. Also bin ich sie von Hand durchgegangen. Viele liefen auf dieselben wenigen Ursachen hinaus. Eine lag in diesem Skript, und sie war die ernste. Das Werkzeug hatte noch niemand bekommen.

## Eine Liste dessen, was weg muss

Das Skript kannte mehrere Arten von Spalten. Namen wurden codiert. Beschreibungen wurden gelöscht, weil freier Text Menschen nennt, die das Skript nicht erkennen kann. Kontakt- und Identitätsspalten wurden ebenfalls gelöscht, anhand der Überschrift: `email`, `iban`, `tc_kimlik_no`, `vergi_no` und gut dreißig weitere. Überschriften werden verglichen, nachdem türkische Buchstaben vereinfacht und alle übrigen Zeichen zu Unterstrichen geworden sind. Aus `T.C. Kimlik No` wird so `t_c_kimlik_no`.

Das steht nicht auf der Liste. `tc_kimlik_no` schon.

Und eine Spalte, die das Skript nicht kannte, blieb, wie sie war. Gemeldet wurde sie nur, wenn sie aussah, als könnte sie Namen enthalten:

```python
if role is None:
    texts = {r[i].strip() for r in rows if r[i].strip()
             and not _DATE_LIKE.match(r[i].strip())
             and parse_amount(r[i], False) is None and parse_amount(r[i], True) is None}
    if len(texts) >= REVIEW_DISTINCT_TEXT:
        res.unrecognised_text[h] = len(texts)
```

Zehn oder mehr verschiedene Texte hießen „bitte prüfen“. Was sich als Zahl lesen ließ, zählte nicht als Text, und eine Ausweisnummer lässt sich als Zahl lesen. Eine Spalte voller Ausweisnummern wurde also nicht einmal gemeldet.

Ich habe die alte Version auf vier erfundene Zeilen losgelassen:

```
Tarih,Kategori,Tutar,Personel,T.C. Kimlik No,Sicil No
2025-01-31,Maaş,30001,E0001,10000000146,1001
2025-01-31,Maaş,30002,E0002,10000000146,1002
2025-01-31,Kira,20000,,,
2025-02-28,Maaş,30001,E0001,10000000146,1001
```

Die Namen sind weg. Die Ausweisnummer, die Personalnummer und das Gehalt jeder Person sind noch da, und der Exit-Code war 0.

## Warum die Gehälter blieben

Löhne sollten zu einer Summe pro Tag werden. Der alte Code gruppierte Lohnzeilen, die sich nur in Betrag, Name, Referenz oder Beschreibung unterschieden, und summierte jede Gruppe. `Sicil No`, die Personalnummer, ist nichts davon. Jede Zeile eines Beschäftigten war also eine eigene Gruppe, es gab nichts zu summieren, und im Bericht stand „payroll already one row per day“.

Es gab weitere Wege daran vorbei. Eine Lohnzeile wurde an ihrer Kategorie erkannt, und nur an genauen Wörtern wie `Maaş` oder `Ücret`. `Net Maaş` war also kein Lohn. Eine Datei ohne Kategoriespalte wurde gar nicht zusammengefasst.

Bei den Namen gab es kleinere Lücken. Ein Name mit weniger als vier Buchstaben wurde nie gesucht, ein Lieferant namens BİM blieb also in einer Kategorie stehen. Ein Name in arabischer oder kyrillischer Schrift schrumpfte zu einer leeren Zeichenkette, und alle solchen Namen bekamen denselben Code. Eine Arbeitsmappe mit einem Blatt pro Kunde schrieb die Namen der Kunden in die Dateinamen der Ausgabe.

Jeder dieser Fälle war einer, an den die Listen nicht gedacht hatten. Man hätte die Listen verlängern können, aber die Buchhaltungssoftware eines anderen hätte trotzdem eine Überschrift, die ich noch nie gesehen habe.

## Eine Liste dessen, was bleiben darf

Die Korrektur dreht die Regel um. Das Skript behält jetzt nur, was die Studie verwenden kann: Datumsangaben, Beträge, Salden, Kategorien, Status, Referenzen und die codierten Namen. Jede andere Spalte fällt weg:

```python
if role is None:
    if h.strip() or any(r[i].strip() for r in rows):
        res.unknown_columns.append(h)
    continue
```

Die gelöschten Überschriften stehen auf dem Bildschirm der Firma, nicht im Bericht, der mitgeschickt wird, denn auch eine Überschrift kann ein Name sein. Braucht die Studie eine davon, holt `--keep-column "Header"` sie zurück, und `--party-column "Header"` codiert sie als Namen. Ein Test prüft, dass jede Überschrift, die der Import von FF versteht, weiterhin eine Rolle hat. So fällt nichts, was der Import braucht, aus Versehen weg.

Die Spalten, die bleiben, werden Zelle für Zelle geprüft. Eine Referenz, die nicht wie eine Belegnummer aussieht, wird geleert. Ebenso jede Zelle mit einer IBAN, einer Telefonnummer, einer E-Mail-Adresse oder einer elfstelligen Zahl, die die Prüfziffer einer türkischen Ausweisnummer besteht:

```python
def _is_tckn(digits: str) -> bool:
    d = [int(c) for c in digits]
    return ((sum(d[0:9:2]) * 7 - sum(d[1:8:2])) % 10 == d[9]) and sum(d[:10]) % 10 == d[10]
```

Geleert werden nur Zahlen, die die Prüfung bestehen. Andere elfstellige Zahlen bleiben.

Löhne werden nach Datum, Status und Kategorie gruppiert, nach nichts sonst. Jede Zeile, die Lohn ist oder einen Beschäftigten nennt, geht in die Summe des Tages und trägt keinen Beschäftigtencode. Ein Wort, das wie `maaş`, `bordro` oder `personel` beginnt, genügt, um eine Zeile als Lohn zu erkennen. Dieselben vier Zeilen sehen jetzt so aus:

```
Tarih,Kategori,Tutar,Personel
2025-01-31,Maaş,60003,
2025-01-31,Kira,20000,
2025-02-28,Maaş,30001,
```

Im Februar gab es nur eine Lohnzeile, die Summe ist also immer noch das Gehalt einer Person. Das kann das Skript nicht beheben, aber es sagt es im Bericht: „1 of them had only one row, so if that row was one person’s pay, the amount is still visible.“

Kurze Namen werden als ganze Wörter gesucht, Namen in anderen Schriften behalten ihre Buchstaben und bekommen eigene Codes, Blätter werden nummeriert statt benannt, und ausgeblendete Blätter werden übersprungen, außer `--include-hidden-sheets` sagt etwas anderes. Jede gelöschte Spalte, jede geleerte Zelle und jedes übersprungene Blatt macht den Exit-Code zu 1. „Fertig“ heißt jetzt also, dass nichts mehr anzusehen war.

## Was es immer noch nicht kann

Es kann keinen Namen in einer Kategorie erkennen, von dem ihm niemand erzählt hat. Steht in einer Kategorie „Miete, Herr Aksoy“, hat das Skript keine Möglichkeit zu wissen, dass Aksoy ein Mensch ist. Deshalb zeigt es jeden Kategoriewert, den es behalten hat, und jemand in der Firma liest diese Liste, bevor die Dateien irgendwohin gehen. Das sage ich lieber offen, als so zu tun, als würde das Werkzeug es abdecken.

## Was ich daraus mitnehme

Eine Liste dessen, was weg muss, beschreibt die Dateien, die ich mir vorgestellt hatte. Eine Liste dessen, was bleiben darf, beschreibt, was die Studie braucht, und diese Liste kann ich tatsächlich kennen. Sie ist auch kürzer.

Die andere Lehre betrifft den Exit-Code 0. Das alte Skript stürzte nicht ab und warnte nicht. Es tat genau das, wofür es geschrieben war, und meldete Erfolg bei einer Datei voller Ausweisnummern. Ein solches Werkzeug muss man nach dem beurteilen, was herauskommt, nicht danach, ob es fertig geworden ist.
