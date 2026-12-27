---
title: Ein Hubschrauberabsturz zählte als sechs Teamkills
description: Unser Gameserver wirft Spieler nach sechs Teamkills in einer Runde hinaus. Ein Pilot, der mit sechs Leuten an Bord abstürzte, erreichte diese Zahl auf einen Schlag. Wie das Plugin jetzt einen einzelnen Unfall von sechs Schüssen unterscheidet und warum es vor dem Rauswurf warnt.
date: 2026-12-26
tags: [squadjs, moderation, testing]
draft: true
---

Ich schreibe Plugins für einen Squad-Gameserver. Sie laufen in [SquadJS](https://github.com/Team-Silver-Sphere/SquadJS), das dem Log und der Fernkonsole des Servers folgt. [Letztes Mal](/erol-blog/de/posts/when-discord-was-unreachable/) habe ich darüber geschrieben, wie sie alle stehen blieben, als Discord ausfiel. Hier geht es um ein einzelnes Plugin und eine einzelne Zahl.

Das Plugin wirft Spieler hinaus, die immer wieder das eigene Team töten. Squad hat Friendly Fire, ein paar Teamkills gehören also zum Spiel. Ein paar in einer Runde sind ein Unfall. Viele in einer Runde meistens nicht. Die Regel war einfach: sechs Teamkills in einer Runde, und der Spieler fliegt. Auf Jensen’s Range, der Trainingskarte, liegt die Grenze bei 20.

## Sechs auf einmal

Jeder Teamkill zählte eins. Das Plugin führte einen Zähler pro Spieler und verglich ihn mit der Grenze:

```js
const count = (this.tkCounts.get(attacker.eosID) || 0) + 1;
this.tkCounts.set(attacker.eosID, count);
```

Für ein Gewehr ist das in Ordnung. Für einen Hubschrauber nicht. Stürzt ein Pilot mit voller Kabine ab, kann jeder befreundete Passagier als Teamkill des Piloten zählen. Sechs Passagiere, ein Fehler, und der Pilot flog dafür vom Server. Dasselbe gilt für eine Mörsergranate, die zu kurz fällt, einen Artillerieschlag, eine Handgranate in einem vollen Raum oder einen Lastwagen, der sich mit einem Trupp auf der Ladefläche überschlägt.

Die Meldung beim Rauswurf war englisch, „Rejoin anytime“, auf einem Server, dessen übrige Meldungen türkisch sind. Und nichts sagte einem Spieler, wie nah er der Grenze schon war.

## Ein Ereignis, ein Punkt

Das Plugin schaut jetzt, womit getötet wurde. Das Log nennt bei jedem Teamkill die Waffe, und das Plugin teilt sie in zwei Arten ein: direkter Beschuss und alles, was mehrere Leute auf einmal treffen kann. Die zweite Art ist ein langer regulärer Ausdruck über Waffen- und Fahrzeugnamen. Gekürzt:

```js
const AREA_WEAPON_PATTERN =
  'nullptr|Proj|Frag|Grenade|Mortar|Artillery|Rocket|Mine|Explosive|' +
  'Crash|Vehicle|Heli|UH60|Truck|Logi|BTR|BMP|LAV|Stryker|...';
```

Ein Teamkill ohne Waffennamen, so erscheinen manche Abstürze, gehört ebenfalls zur zweiten Art.

Teamkills der zweiten Art, die innerhalb von fünf Sekunden nach dem ersten kommen, sind ein einziges Ereignis, und ein Ereignis kostet einen Punkt:

```js
if (area && burstMs > 0 && last && last.area && now - last.start <= burstMs) {
  entry = last;
  entry.tks += 1;
  entry.last = now;
} else {
  entry = { start: now, last: now, tks: 1, points: 1, area, ... };
  rec.entries.push(entry);
}
```

Das Fenster wird ab dem ersten Teamkill des Ereignisses gemessen, nicht ab dem letzten. Eine stetige Folge von Explosionen lässt sich also nicht zu einem langen Ereignis dehnen. Ein Mörsertrupp, der jede Minute eine Granate auf die eigene Seite wirft, sammelt weiterhin jede Minute einen Punkt und fliegt weiterhin bei sechs.

## Die Admins fragen statt rauswerfen

Ein Unfall, der vier oder mehr Mitspieler auf einmal tötet, verdient trotzdem einen Blick. Es kann ein Absturz sein oder jemand, der absichtlich in den eigenen Trupp fährt. Das Plugin kann das nicht unterscheiden, also versucht es das gar nicht. Es wirft niemanden hinaus und schickt stattdessen eine Nachricht an Discord für die Admins: wer es war, welche Waffe oder welches Fahrzeug, wie viele Mitspieler und dass es als ein Ereignis gezählt wurde. Ein Mensch entscheidet.

Wirft das Plugin doch jemanden hinaus, zeigt der Discord-Bericht jetzt, wie die Punkte zustande kamen: wie viele direkte Schüsse, wie viele Explosions- oder Fahrzeugereignisse mit wie vielen Teamkills darin und für wie viele sich der Spieler entschuldigt hat.

## Eine Entschuldigung zählt halb

Ein anderes Plugin auf dem Server bittet einen Spieler nach einem Teamkill schon um eine Entschuldigung. Er tippt `!srytk` in den Chat, und das Opfer erfährt davon. Ein Teamkill kann auch als abgesprochen markiert werden. Beides erreicht das Rauswurf-Plugin jetzt als Ereignis, und der letzte Teamkill, der noch nicht vergeben ist, zählt nur noch einen halben Punkt:

```js
entry.forgiven = true;
entry.points = entry.points * (Number.isFinite(w) ? w : 0.5);
```

Sechs direkte Teamkills mit zwei Entschuldigungen ergeben fünf Punkte, also keinen Rauswurf. Der siebte schon.

Zwei weitere Änderungen verhindern, dass eine lange Runde zur Falle wird. Es zählen nur die letzten 20 Minuten, und mit jeder neuen Runde beginnt der Zähler von vorn. Und vor dem Teamkill, der zum Rauswurf führen würde, bekommt der Spieler einmal eine Warnung auf den Bildschirm, auf Türkisch: Er hat die Grenze erreicht, fünf von sechs, und noch ein Teamkill bedeutet den Rauswurf. Auch die Meldung beim Rauswurf ist jetzt türkisch und sagt, dass er zurückkommen kann.

## Testen ohne Server

All das läuft über Ereignisse, also braucht der Test kein Spiel. Er baut aus Nodes `EventEmitter` einen falschen Server, zeichnet auf, was das Plugin über die Konsole und an Discord schicken würde, und füttert es mit Teamkills samt Waffennamen und Zeit. Acht Fälle:

- sechs Passagiere in einem `BP_UH60_C` innerhalb von zwei Sekunden: kein Rauswurf, eine Nachricht an die Admins;
- je drei Teamkills mit einem Mörser, einer Handgranate, einer Hydra-Rakete, C4 und ganz ohne Waffennamen: jedes Mal ein Punkt;
- sechs Gewehr-Teamkills im Abstand von zwanzig Sekunden: eine Warnung bei fünf, ein Rauswurf bei sechs und kein „Rejoin“ mehr in der Meldung;
- sechs Mörser-Teamkills im Abstand von einer Minute: trotzdem ein Rauswurf;
- fünf Teamkills, dann ein sechster 25 Minuten später: ein Punkt, kein Rauswurf;
- sechs Teamkills mit zwei Entschuldigungen: kein Rauswurf, und ein Rauswurf beim siebten;
- zehn Teamkills auf Jensen’s Range: kein Rauswurf, und eine neue Runde leert den Zähler;
- ein Admin mit acht Teamkills: wird ignoriert, wie bisher.

Sie laufen bei jedem Push in GitHub Actions, gegen eine saubere Kopie von SquadJS in derselben Version wie auf dem Server.

## Was ich daraus mitnehme

„Sechs Teamkills“ klang nach einer fairen Regel, weil ich mir sechs Schüsse vorgestellt hatte. Die Zahl stimmte. Was gezählt wurde, stimmte nicht. Ein Ereignis wurde als sechs Entscheidungen gezählt.

Die andere Änderung ist kleiner und für die Leute, die spielen, wahrscheinlich wichtiger. Eine Regel, die ohne Warnung hinauswirft, wirkt willkürlich, so fair die Zahl auch ist. Eine Warnung einen Schritt vor der Grenze macht daraus eine Regel, an die man sich halten kann.
