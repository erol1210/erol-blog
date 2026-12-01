---
title: Was Linux still und leise für sqreader erledigt hat
description: sqreader zeichnet Squad-Matches auf, indem es den Speicher des Gameservers liest, und lief nur unter Linux. Die Portierung auf Windows hieß, alles nachzubauen, was Linux für das Programm erledigt hatte, ohne dass es je jemand aufgeschrieben hätte.
date: 2026-12-02
tags: [sqreader, windows, unreal-engine]
---

sqreader ist das Projekt von Çağrı Anıl Okumuş. Es liest etwa zweimal pro Sekunde den Speicher eines laufenden Squad-Servers. In den Objekttabellen der Unreal Engine erkennt es Spieler, Fahrzeuge, Eroberungszonen und Markierungen und schreibt jedes Match in eine Replay-Datei und eine Statistikdatenbank. In das Spiel schreibt es nie. Es lief nur unter Linux.

Der Server, auf dem wir spielen, läuft unter Windows, also habe ich es portiert. Die Windows-Unterstützung ist noch nicht ins Hauptprojekt übernommen, läuft aber ohne Probleme auf unserem Server. Der größte Teil der Arbeit war nicht, Linux-Aufrufe in Windows-Aufrufe zu übersetzen. Es ging darum, die Dinge zu finden, die Linux für das Programm erledigt hatte und die nie jemand aufgeschrieben hatte.

## Speicher lesen, und nur lesen

Unter Linux öffnet das Programm `/proc/<pid>/mem` und liest daraus. Welche Adressbereiche es gibt, steht in `/proc/<pid>/maps`. Windows hat kein `/proc`. Dieselbe Arbeit erledigen `ReadProcessMemory` über ein Prozess-Handle und `VirtualQueryEx` für die Liste der Regionen. Beides habe ich hinter die bestehende Klasse `ProcessMemory` gelegt und die Regionen in derselben Form wie vorher zurückgegeben. So weiß kein Code oberhalb dieser Klasse, auf welchem System er läuft.

Das Handle wird nur mit `PROCESS_VM_READ | PROCESS_QUERY_INFORMATION` geöffnet. Ohne Schreibrecht auf dem Handle verweigert Windows jeden Schreibzugriff darüber. So ein Versprechen gibt man leicht in einem Kommentar, deshalb fragt ein Test den Kernel selbst: Er öffnet einen Kindprozess über das Programm, ruft `WriteProcessMemory` mit dessen eigenem Handle auf und erwartet Fehler 5, Zugriff verweigert.

## Zwei Prozesse mit demselben Namen

Ein Squad-Server unter Windows hat zwei Programme namens `SquadGameServer.exe`: einen Launcher im Installationsordner und den eigentlichen Server, den er unter `SquadGame\Binaries\Win64\` startet. Beide stehen in der Prozessliste, und beide können das Argument `-Port=` tragen. Nur der zweite hat das Spiel im Speicher. Das Programm nimmt nur den Prozess unter `Binaries`, wählt den mit dem konfigurierten Port in der Kommandozeile, und wenn dieser Server nicht läuft, wartet es. Auf einen anderen Server auf derselben Maschine weicht es nie aus.

## Wo die Unreal Engine ihre Tabellen ablegt

Um überhaupt etwas zu finden, braucht das Programm zuerst zwei globale Tabellen der Engine: `GUObjectArray`, die jedes Objekt enthält, und `FNamePool`, die jeden Namen enthält. Unter Linux wurden beide gefunden, indem anonymer, beschreibbarer Speicher durchsucht wurde. Unter Windows fand diese Suche zwar den ersten Block mit Namen, aber nie die Tabelle, die darauf zeigt. Der Grund: `FNamePool` ist eine statische Variable im Datenbereich der `.exe`. Unter Windows ist dieser Speicher an eine Datei gebunden, nicht anonym, also hat die Suche dort nie nachgesehen.

Als sie gefunden war, wurde jedes Feld falsch gelesen. Der Namens-Allokator beginnt mit dem Reader-Writer-Lock der Unreal Engine, und dieses Lock ist das, was die Plattform bietet: unter Linux `pthread_rwlock_t` mit 56 Bytes, unter Windows `SRWLOCK` mit 8 Bytes. Jedes Feld nach dem Lock verschiebt sich um 48 Bytes. Die Offsets stehen jetzt nicht mehr als Konstanten im Code, sondern werden aus der Größe des Locks berechnet.

Außerdem lädt Windows die `.exe` bei jedem Start an eine zufällige Adresse. Das Programm speichert gefundene Adressen relativ zur Basisadresse des Moduls, damit der Cache auch nach einem Neustart stimmt.

## Zehn Minuten für eine einzige Tabelle

Auf einem echten Windows-Server dauerte das erste Finden von `GUObjectArray` über zehn Minuten. Unter Linux war derselbe Code schnell gewesen.

`VirtualQueryEx` teilt den Speicher viel feiner auf als `/proc/<pid>/maps`: auf einem Squad-Server in etwa 45.000 Regionen. Die Suche prüft Tausende Kandidaten-Zeiger und fragte für jeden „In welcher Region liegt diese Adresse?“, indem sie die Liste von vorn durchging. Bei den viel weniger Regionen, die Linux meldet, war das egal. Bei 45.000 nicht. Regionen überlappen sich nie, deshalb liefert eine binäre Suche über ihre Startadressen genau dieselbe Antwort. Mit dieser Änderung war `GUObjectArray` in 0,8 Sekunden gefunden.

Dieselbe feine Aufteilung verursachte ein zweites, leiseres Problem. Der Datenbereich der `.exe` kam als etwa 150 einzelne Regionen an, und eine Tabelle, die über eine Regionsgrenze reichte, wurde übersehen. Benachbarte Regionen werden jetzt vor der Suche zusammengeführt.

## Was niemand aufschreibt

- **Log-Rotation.** Das Programm verfolgt das Log des Servers für den Kill-Feed. Beim Neustart benennt der Server das Log um. Unter Linux kann man eine Datei umbenennen, die ein anderer Prozess offen hat. Unter Windows erlaubt Pythons `open()` das nicht, also scheiterte der Server mit `WinError 32`, solange das Programm das Log offen hielt. Jetzt öffnet es das Log mit `FILE_SHARE_DELETE`, und die vorhandene Rotationsprüfung folgt der neuen Datei.
- **Eine Konfigurationsdatei mit BOM.** Windows PowerShell 5.1 schreibt UTF-8 mit Byte Order Mark. Pythons `json` lehnte die Datei ab, und das Programm ignorierte sie stillschweigend, samt Spielport. Jetzt liest es die Datei als `utf-8-sig`.
- **Kein systemd.** Unter Linux startet systemd das Programm neu, sammelt seine Logs und begrenzt seine CPU-Last. Unter Windows macht das jetzt ein kleiner Supervisor. Er startet das Programm neu, wenn es endet, schreibt Logs mit Größenrotation und lässt alles mit niedrigerer Priorität in einem Windows-Job-Object laufen. Das Job-Object begrenzt das Programm auf 50 % eines Kerns, dieselbe Grenze wie beim Linux-Dienst. Endet der Supervisor, schließt sich das Job-Object und nimmt das Programm mit, es bleibt also nichts zurück.
- **Verwaiste Prozesse.** Unter Linux wird ein Kindprozess, dessen Elternprozess stirbt, einem anderen Prozess zugeordnet, und der alte Code hat das bemerkt. Windows macht das nie, deshalb prüft der Worker jetzt direkt, ob sein Elternprozess noch lebt.
- **Selbst-Update.** Unter Windows lässt sich eine laufende `.exe` nicht ersetzen, also ist das Selbst-Update dort abgeschaltet.

Gemessen auf einem leeren Server mit 257.000 Spielobjekten braucht das Programm etwa 22 % eines Kerns und 141 MB Arbeitsspeicher.

## Das Review des Hosters

Die Leute, die unseren Server hosten, haben das Paket gelesen und gute Fragen gestellt. Die erste: Warum schaltet es `SeDebugPrivilege` ein, ein Recht, mit dem ein Prozess fast jeden anderen Prozess auf der Maschine öffnen kann?

Es brauchte das nicht. Das Programm läuft unter demselben Konto wie der Gameserver, und die eigenen Prozesse zu lesen erfordert keine besonderen Rechte. Jetzt entfernt jeder Befehl als Erstes dieses Recht aus dem eigenen Token, mit `SE_PRIVILEGE_REMOVED`, sodass es sich nicht wieder einschalten lässt. Jeder Prozess, den es startet, erbt das Token ohne dieses Recht. Die ersten Zeilen des Logs sagen, ob es entfernt wurde oder gar nicht vorhanden war.

Das Review führte zu ein paar weiteren Änderungen. Es gibt jetzt einen Schalter, der den Health-Endpunkt mit den Speicheradressen abschaltet, falls der Port von außen erreichbar ist. Strg+Pause wird innerhalb einer halben Sekunde verarbeitet, auch wenn das Programm gerade nichts ausgibt. Und es gibt ein Dokument, das genau beschreibt, was das Paket auf der Maschine tut und was nicht.

Schon vorher hatte ich einen Befehl `diagnose` hinzugefügt. Er prüft das Konto, den Spielprozess, den Speicherzugriff, den Build des Spiels und das Log, und mit `--deep` findet er die Tabellen und liest einen Snapshot. Er bricht nicht beim ersten Fehler ab, also liefert ein Lauf das ganze Bild. Laufen auf derselben Maschine weitere Server, meldet er sie nur als Anzahl: keine Pfade, keine Kommandozeilen.

## Was ich daraus mitnehme

Eine Portierung ist eine Liste von Annahmen, von denen man nicht wusste, dass man sie hat. `/proc`, das Umbenennen offener Dateien, systemd, das Umhängen verwaister Prozesse: Die Linux-Version hat sich auf all das gestützt, und nichts davon stand im Code. Der beste Teil der Arbeit kam aus dem Review von jemand anderem. Die Frage „Warum braucht das dieses Recht?“ hat dem Programm weniger Macht gelassen als vorher, und nichts, was es tut, hat aufgehört zu funktionieren.
