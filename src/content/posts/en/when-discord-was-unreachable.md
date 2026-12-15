---
title: Our server lost Discord, and every plugin went with it
description: For half an hour our game server’s machine couldn’t reach Discord. Team balancing and spawnkill protection, which have nothing to do with Discord, stopped as well. Two different bugs, and one of them was hiding behind my own safety net.
date: 2026-12-15
tags: [squadjs, nodejs, reliability]
---

I write plugins for a Squad game server. They run inside [SquadJS](https://github.com/Team-Silver-Sphere/SquadJS), an open-source framework that follows the server’s log and its remote console. They greet new players, balance the teams, and step in on spawnkills and teamkills. A few of them also post to Discord.

On 13 and 14 December the machine lost its connection to discord.com, once for 25 minutes and once for 8. I would have expected the Discord messages to be missing. Instead SquadJS went down completely. It was restarted 52 times, and until Discord came back no plugin worked, including the ones that never talk to it.

There were two separate causes.

## The error nobody was listening for

In Node.js, an `error` event that has no listener is thrown as an exception, and an exception nobody catches ends the process. Libraries know this and attach a listener. The trouble starts when they remove it too early.

discord.js keeps a WebSocket open to Discord. When it gives up on a connection, this happens in its `@discordjs/ws` package, shortened:

```js
const shouldClose = this.connection.readyState === WebSocket.OPEN;
if (shouldClose) {
  // close the socket and wait for it
}
this.connection.onerror = null;
```

A socket that is still connecting isn’t open, so it isn’t closed. It only loses its error handler. It keeps trying in the background, and some time later it reports `Opening handshake has timed out`. By then nobody is listening, and the whole process ends.

When Discord answers, this never shows. It takes a network that swallows the connection without refusing it.

## The crash that looked like a clean exit

After the crash, the service manager started SquadJS again. Now the second problem took over. SquadJS logs in to Discord while it is starting, before any plugin is running. The login failed, and the error travelled all the way up to `main()`.

Some time ago I had added a guard there, so that a failed promise somewhere in a plugin doesn’t take everything down:

```js
process.on('unhandledRejection', (reason) => {
  console.error(`Caught, keeping the process alive: ${reason}`);
});
```

It caught this error too. But startup had already been abandoned and there was nothing left to keep alive. Node ran out of work and exited with code 0, which means “finished, everything fine”. Thirty seconds later the service manager tried again, and it went on like that until Discord was back.

## Starting without Discord

The first fix is small. If a WebSocket reports an error and has no listener, the error is logged and the process carries on:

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

Sockets that do have a listener behave as before. The detail that matters is *which* `WebSocket`: several versions of the `ws` package are installed side by side, so the code looks up the copy that discord.js itself uses. Patching another one would change nothing, and nothing would tell me.

The second fix changes the order of things. SquadJS now waits 15 seconds for Discord. If that isn’t enough, it starts without it and keeps trying in the background every 30 seconds. When the login works, only the plugins that use Discord are prepared again, so that they can find their channels. The others aren’t touched.

Two details took longer than the idea:

- **Not every error is worth waiting for.** A wrong token or a missing permission won’t fix itself. At startup those still stop SquadJS with a clear error, and in the background they end the retries.
- **A failed login leaves a mark.** discord.js destroys its client when a login fails and sets a flag that a later successful login doesn’t clear. The client is then connected but says it isn’t ready, forever. The code resets the flag before every attempt.

## Testing an outage without Discord

I didn’t want to wait for the next outage to find out. The test uses the real discord.js, but points it at a small fake Discord on `127.0.0.1` that can be switched off and on. It starts with Discord gone, checks that the game plugins get ready anyway, brings Discord back, and checks that only the Discord plugins are prepared again.

The crash needed a different approach, because a test can’t survive the thing it is testing. So it starts a second Node process, opens a socket that never gets an answer and removes its error handler. Without the guard that process has to die with `Opening handshake has timed out`. With it, the process has to stay alive. The first half matters as much as the second: if the process survived without the guard too, the test would prove nothing.

The fix went live on 15 December.

## What I took from it

I had thought of Discord as an output, a place where messages go. In the code it was a requirement: nothing started until it answered. Nobody had decided that. It was simply the order in which things were written.

The other lesson is about my own guard. It was there to keep the process alive, and here it turned a failed start into an exit that looked like success. Catching an error isn’t the same as handling it.
