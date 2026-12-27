---
title: One helicopter crash counted as six teamkills
description: Our game server kicks a player after six teamkills in a round. A pilot who crashed with six friends on board reached that number at once. How the plugin now tells a single accident from six shots, and why it warns before it kicks.
date: 2026-12-26
tags: [squadjs, moderation, testing]
draft: true
---

I write plugins for a Squad game server. They run inside [SquadJS](https://github.com/Team-Silver-Sphere/SquadJS), which follows the server’s log and its remote console. [Last time](/erol-blog/posts/when-discord-was-unreachable/) I wrote about how they all stopped when Discord did. This one is about a single plugin and a single number.

The plugin kicks players who keep killing their own team. Squad has friendly fire, so some teamkills are part of the game. A few in a round are an accident. Many in a round usually aren’t. The rule was simple: six teamkills in one round and the player is kicked. On Jensen’s Range, the training map, the limit is 20.

## Six at once

Every teamkill counted as one. The plugin kept a counter per player and compared it with the limit:

```js
const count = (this.tkCounts.get(attacker.eosID) || 0) + 1;
this.tkCounts.set(attacker.eosID, count);
```

That is fine for a rifle. It isn’t for a helicopter. When a pilot crashes with a full cabin, every friendly passenger can count as the pilot’s teamkill. Six passengers, one mistake, and the pilot was kicked for it. The same goes for a mortar round that lands short, an artillery strike, a grenade in a full room, or a truck that rolls over with a squad in the back.

The kick message was in English, “Rejoin anytime”, on a server whose other messages are in Turkish. And nothing told a player how close they were to the limit.

## One event, one point

The plugin now looks at what did the killing. The log names the weapon for every teamkill, so the plugin sorts them into two kinds: direct fire, and everything that can hit several people at once. The second kind is a long regular expression over weapon and vehicle names. A shortened version:

```js
const AREA_WEAPON_PATTERN =
  'nullptr|Proj|Frag|Grenade|Mortar|Artillery|Rocket|Mine|Explosive|' +
  'Crash|Vehicle|Heli|UH60|Truck|Logi|BTR|BMP|LAV|Stryker|...';
```

A teamkill without a weapon name, which is how some crashes appear, belongs to the second kind too.

Teamkills of the second kind that come within five seconds of the first one are a single event, and an event costs one point:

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

The window is measured from the first teamkill of the event, not from the last, so a steady stream of explosions can’t be stretched into one long event. A mortar team that drops a round on its own side every minute still collects a point every minute and is still kicked at six.

## Telling the admins instead

An accident that kills four or more friends at once is still worth a look. It could be a crash, or it could be someone driving into their own squad on purpose. The plugin can’t tell the difference, so it doesn’t try. It doesn’t kick, and it posts a message to Discord for the admins instead: who it was, which weapon or vehicle, how many friends, and that it was counted as one event. A person decides.

When the plugin does kick, the Discord report now shows how the points came together: how many direct shots, how many explosive or vehicle events and how many teamkills were in them, and how many were apologised for.

## Sorry counts for half

Another plugin on the server already asks a player to apologise after a teamkill. They type `!srytk` in chat, and it tells the victim. A teamkill can also be marked as agreed. Both now reach the kick plugin as an event, and the last teamkill that hasn’t been forgiven yet is worth half a point:

```js
entry.forgiven = true;
entry.points = entry.points * (Number.isFinite(w) ? w : 0.5);
```

Six direct teamkills with two apologies come to five points, which isn’t a kick. The seventh is.

Two more changes keep a long round from turning into a trap. Only the last 20 minutes count, and the counter starts again with every new round. And before the teamkill that would kick, the player gets one warning on screen, in Turkish: they have reached the limit, five of six, and one more teamkill means a kick. The kick message is Turkish now too, and says they can come back.

## Testing without a server

All of this runs on events, so the test doesn’t need a game. It builds a fake server out of Node’s `EventEmitter`, records what the plugin would send over the console and to Discord, and feeds it teamkills with a weapon name and a time. Eight cases:

- six passengers in a `BP_UH60_C` within two seconds: no kick, one message for the admins;
- three teamkills each with a mortar, a grenade, a Hydra rocket, C4, and with no weapon name at all: one point each time;
- six rifle teamkills twenty seconds apart: a warning at five, a kick at six, and no “Rejoin” left in the message;
- six mortar teamkills a minute apart: still a kick;
- five teamkills, then a sixth 25 minutes later: one point, no kick;
- six teamkills with two apologies: no kick, and a kick on the seventh;
- ten teamkills on Jensen’s Range: no kick, and a new round clears the counter;
- an admin with eight teamkills: ignored, as before.

They run on every push in GitHub Actions, against a clean copy of SquadJS at the same version as the server.

## What I took from it

“Six teamkills” sounded like a fair rule because I was picturing six shots. The number was right. What it counted was wrong. One event was being counted as six decisions.

The other change is smaller and probably matters more to the people playing. A rule that kicks without warning feels random, however fair the number is. A warning one step before the limit turns it into a rule someone can follow.
