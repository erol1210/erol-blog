---
title: What Linux was quietly doing for sqreader
description: sqreader records Squad matches by reading the game server’s memory, and it ran on Linux only. Porting it to Windows meant rebuilding everything Linux had been doing for it without anyone writing it down.
date: 2026-12-02
tags: [sqreader, windows, unreal-engine]
---

sqreader is Çağrı Anıl Okumuş’s project. It reads the memory of a running Squad dedicated server about twice a second. In Unreal Engine’s object tables it recognises players, vehicles, capture zones and markers, and it writes each match to a replay file and a statistics database. It never writes to the game. It ran on Linux only.

The server we play on runs Windows, so I ported it. The Windows support isn’t merged into the main project yet, but it has been running on our server without problems. Most of the work wasn’t translating Linux calls into Windows calls. It was finding the things Linux had been doing for the reader that nobody had ever written down.

## Reading memory, and only reading

On Linux the reader opens `/proc/<pid>/mem` and reads from it. `/proc/<pid>/maps` lists which address ranges exist. Windows has no `/proc`. The same job is done by `ReadProcessMemory` on a process handle and `VirtualQueryEx` for the list of regions. I put both behind the existing `ProcessMemory` class and returned the regions in the same shape as before, so nothing above that class knows which system it runs on.

The handle is opened with `PROCESS_VM_READ | PROCESS_QUERY_INFORMATION` and nothing else. Without write access on the handle, Windows refuses any write through it. A promise like that is easy to make in a comment, so a test checks it against the kernel: it opens a child process through the reader, calls `WriteProcessMemory` with the reader’s own handle, and expects error 5, access denied.

## Two processes with the same name

A Squad server on Windows has two executables called `SquadGameServer.exe`: a launcher in the install folder, and the real server it starts under `SquadGame\Binaries\Win64\`. Both show up in the process list, and both can carry the `-Port=` argument. Only the second one holds the game in memory. The reader takes only the process under `Binaries`, picks the one whose command line has the configured port, and if that server isn’t running, it waits. It never falls back to another server on the same machine.

## Where Unreal Engine keeps its tables

To find anything, the reader first needs two of the engine’s global tables: `GUObjectArray`, which holds every object, and `FNamePool`, which holds every name. On Linux both were found by scanning anonymous writable memory. On Windows that found the first block of names but never the table that points to it. The reason: `FNamePool` is a static variable in the `.exe`’s own data section. On Windows that is file-backed memory, not anonymous memory, so the search never looked there.

Once it was found, every field read wrong. The name allocator starts with Unreal’s reader-writer lock, and that lock is whatever the platform provides: `pthread_rwlock_t` on Linux, 56 bytes; `SRWLOCK` on Windows, 8 bytes. Every field after the lock moves by 48 bytes. The offsets are now computed from the lock size instead of written as constants.

Windows also loads the `.exe` at a random address on every start. The reader caches the addresses it found relative to the module’s base, so the cache still holds after a restart.

## Ten minutes to find one table

On a real Windows server, the first discovery of `GUObjectArray` took over ten minutes. Linux had been fast with the same code.

`VirtualQueryEx` splits memory into much finer regions than `/proc/<pid>/maps` does: about 45,000 on a Squad server. Discovery checks thousands of candidate pointers, and for each one it asked “which region is this address in?” by walking the list from the start. With the far fewer regions Linux reports, that didn’t matter. With 45,000, it did. Regions never overlap, so a binary search over their start addresses gives exactly the same answer. With that change, finding `GUObjectArray` took 0.8 seconds.

The same fine split caused a second, quieter problem. The `.exe`’s data section arrived as about 150 separate regions, and a table that crossed a region boundary was missed. Adjacent regions are now merged before the scan.

## The things nobody writes down

- **Log rotation.** The reader follows the server’s log for the kill feed. When the server restarts, it renames the log. On Linux you can rename a file another process has open. On Windows, Python’s `open()` doesn’t allow that, so the server failed with `WinError 32` while the reader held the log. The reader now opens it with `FILE_SHARE_DELETE`, and the existing rotation check follows the new file.
- **A config file with a BOM.** Windows PowerShell 5.1 writes UTF-8 with a byte order mark. Python’s `json` refused the file, and the reader silently ignored it, game port and all. It now reads the file as `utf-8-sig`.
- **No systemd.** On Linux, systemd restarts the reader, collects its logs and limits its CPU. On Windows, a small supervisor does that now. It restarts the reader when it exits, writes size-rotated logs, and runs everything at below-normal priority inside a Windows job object. The job object caps the reader at 50% of one core, the same limit the Linux service has. When the supervisor ends, the job object closes and takes the reader with it, so nothing is left running.
- **Orphans.** On Linux, a child whose parent dies is handed to another process, and the old code noticed that. Windows never does this, so the worker now checks directly whether its parent is still alive.
- **Self-update.** On Windows a running `.exe` can’t be replaced, so self-update is switched off there.

Measured on an empty server with 257,000 game objects, the reader uses about 22% of one core and 141 MB of memory.

## The host’s review

The people who host our server read the package, and they asked good questions. The first was why it enabled `SeDebugPrivilege`, a privilege that lets a process open almost any other process on the machine.

It didn’t need it. The reader runs as the same account as the game server, and reading your own processes needs no special rights. Now the first thing every command does is remove that privilege from its own token with `SE_PRIVILEGE_REMOVED`, which means it can’t be switched back on. Every process it starts inherits the token without it. The log’s first lines say whether it was removed or never held.

The review led to a few more changes. There is now a switch that turns off the health endpoint which shows memory addresses, for when the port can be reached from outside. Ctrl+Break is acted on within half a second, even while the reader is silent. And there is a document that says exactly what the package does and doesn’t do on the machine.

I also added a `diagnose` command early on. It checks the account, the game process, memory access, the game’s build and the log, and with `--deep` it finds the tables and reads one snapshot. It doesn’t stop at the first failure, so one run gives the whole picture. If other servers run on the same machine, it reports them only as a count: no paths, no command lines.

## What I took from it

A port is a list of assumptions you didn’t know you had. `/proc`, renaming open files, systemd, reparenting: the Linux version leaned on all of them, and none of them were in the code. The best part of the work came from someone else’s review. The question “why does this need that privilege?” left the reader with less power than before, and nothing it does stopped working.
