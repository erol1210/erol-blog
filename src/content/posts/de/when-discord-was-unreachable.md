---
title: Unser Server verlor Discord, und alle Plugins gleich mit
description: Eine halbe Stunde lang kam der Rechner unseres Gameservers nicht zu Discord durch. Auch Team-Balance und Spawnkill-Schutz fielen aus, obwohl sie mit Discord nichts zu tun haben. Zwei verschiedene Fehler, und einer versteckte sich hinter meinem eigenen Sicherheitsnetz.
date: 2026-12-15
tags: [squadjs, nodejs, reliability]
---

Ich schreibe Plugins für einen Squad-Gameserver. Sie laufen in [SquadJS](https://github.com/Team-Silver-Sphere/SquadJS), einem Open-Source-Framework, das das Log und die Fernkonsole des Servers verfolgt. Sie begrüßen neue Leute, gleichen die Teams aus und greifen bei Spawnkills und Teamkills ein. Ein paar von ihnen schreiben außerdem nach Discord.

Am 13. und 14. Dezember verlor der Rechner die Verbindung zu discord.com, einmal für 25 und einmal für 8 Minuten. Erwartet hätte ich, dass die Discord-Nachrichten fehlen. Stattdessen fiel SquadJS komplett aus. Es wurde 52-mal neu gestartet, und bis Discord wieder da war, lief kein einziges Plugin, auch keines von denen, die nie mit Discord sprechen.

Es gab zwei getrennte Ursachen.

## Der Fehler, dem niemand zuhörte

In Node.js wird ein `error`-Ereignis ohne Listener als Ausnahme geworfen, und eine Ausnahme, die niemand fängt, beendet den Prozess. Bibliotheken wissen das und hängen einen Listener an. Schwierig wird es, wenn sie ihn zu früh wieder entfernen.

discord.js hält einen WebSocket zu Discord offen. Wenn es eine Verbindung aufgibt, passiert in seinem Paket `@discordjs/ws` gekürzt Folgendes:

```js
const shouldClose = this.connection.readyState === WebSocket.OPEN;
if (shouldClose) {
  // close the socket and wait for it
}
this.connection.onerror = null;
```

Ein Socket, der sich noch verbindet, ist nicht offen, also wird er auch nicht geschlossen. Er verliert nur seinen Fehler-Handler. Im Hintergrund versucht er es weiter, und einige Zeit später meldet er `Opening handshake has timed out`. Dann hört niemand mehr zu, und der ganze Prozess endet.

Solange Discord antwortet, fällt das nie auf. Dazu braucht es ein Netz, das die Verbindung verschluckt, ohne sie abzulehnen.

## Der Absturz, der wie ein sauberes Ende aussah

Nach dem Absturz startete die Dienstverwaltung SquadJS neu. Jetzt übernahm das zweite Problem. SquadJS meldet sich beim Start bei Discord an, noch bevor irgendein Plugin läuft. Die Anmeldung schlug fehl, und der Fehler wanderte bis ganz nach oben in `main()`.

Dort hatte ich vor einiger Zeit eine Absicherung eingebaut, damit ein fehlgeschlagenes Promise irgendwo in einem Plugin nicht alles mitreißt:

```js
process.on('unhandledRejection', (reason) => {
  console.error(`Caught, keeping the process alive: ${reason}`);
});
```

Sie fing auch diesen Fehler. Nur war der Start da schon abgebrochen, und es gab nichts mehr, was man am Leben halten konnte. Node hatte nichts mehr zu tun und beendete sich mit Code 0, also „fertig, alles in Ordnung“. Dreißig Sekunden später versuchte es die Dienstverwaltung wieder, und so ging es weiter, bis Discord zurück war.

## Ohne Discord starten

Die erste Korrektur ist klein. Meldet ein WebSocket einen Fehler und hat keinen Listener, wird der Fehler protokolliert, und der Prozess läuft weiter:

```js
const emit = WebSocket.prototype.emit;
WebSocket.prototype.emit = function (event, ...args) {
  if (event === 'error' && this.listenerCount('error') === 0) {
    log(`WebSocket error without a listener: ${args[0]?.message}`);
    return false;
  }
  return emit.call(this, event, ...args);
};
```

Sockets mit Listener verhalten sich wie vorher. Entscheidend ist, *welcher* `WebSocket` gemeint ist: Mehrere Versionen des Pakets `ws` sind nebeneinander installiert, also sucht der Code genau die Kopie, die discord.js selbst benutzt. Eine andere zu ändern hätte keine Wirkung, und nichts würde mich darauf hinweisen.

Die zweite Korrektur ändert die Reihenfolge. SquadJS wartet jetzt 15 Sekunden auf Discord. Reicht das nicht, startet es ohne und versucht es im Hintergrund alle 30 Sekunden weiter. Klappt die Anmeldung, werden nur die Plugins neu vorbereitet, die Discord benutzen, damit sie ihre Kanäle finden. Die anderen bleiben unberührt.

Zwei Details haben länger gedauert als die Idee:

- **Nicht bei jedem Fehler lohnt sich das Warten.** Ein falsches Token oder eine fehlende Berechtigung repariert sich nicht von selbst. Beim Start beendet so etwas SquadJS weiterhin mit einer klaren Meldung, im Hintergrund beendet es die Versuche.
- **Eine fehlgeschlagene Anmeldung hinterlässt eine Spur.** discord.js zerstört seinen Client, wenn die Anmeldung scheitert, und setzt dabei ein Flag, das eine spätere erfolgreiche Anmeldung nicht zurücknimmt. Der Client ist dann verbunden, behauptet aber für immer, nicht bereit zu sein. Der Code setzt das Flag vor jedem Versuch zurück.

## Einen Ausfall testen, ohne Discord

Ich wollte nicht auf den nächsten Ausfall warten, um es herauszufinden. Der Test benutzt das echte discord.js, richtet es aber auf ein kleines falsches Discord auf `127.0.0.1`, das sich aus- und einschalten lässt. Er startet ohne Discord, prüft, dass die Spiel-Plugins trotzdem bereit werden, holt Discord zurück und prüft, dass nur die Discord-Plugins neu vorbereitet werden.

Für den Absturz brauchte es einen anderen Weg, denn ein Test überlebt nicht, was er da testet. Deshalb startet er einen zweiten Node-Prozess, öffnet einen Socket, der nie eine Antwort bekommt, und entfernt dessen Fehler-Handler. Ohne Absicherung muss dieser Prozess mit `Opening handshake has timed out` sterben. Mit ihr muss er am Leben bleiben. Die erste Hälfte ist so wichtig wie die zweite: Würde der Prozess auch ohne Absicherung überleben, bewiese der Test nichts.

Seit dem 15. Dezember ist die Korrektur live.

## Was ich mitgenommen habe

Ich hatte Discord für einen Ausgang gehalten, einen Ort, an den Nachrichten gehen. Im Code war es eine Voraussetzung: Nichts startete, bevor es antwortete. Entschieden hatte das niemand. Es war einfach die Reihenfolge, in der die Dinge geschrieben worden waren.

Die andere Lehre betrifft meine eigene Absicherung. Sie sollte den Prozess am Leben halten, und hier machte sie aus einem gescheiterten Start ein Ende, das nach Erfolg aussah. Einen Fehler zu fangen heißt nicht, ihn zu behandeln.
