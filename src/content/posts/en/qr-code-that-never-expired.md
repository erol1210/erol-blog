---
title: The QR code in my graduation project never expired
description: QR Yoklama put plain base64 JSON in its attendance code, with no signature and no expiry. The rewrite signs the code, lets it expire after a minute, and checks who owns every course.
date: 2026-12-02
tags: [qr-yoklama, security, flask]
---

QR Yoklama takes classroom attendance with a QR code. The teacher picks a course and a date and puts a code on the projector. Students scan it with their phone, and the attendance list fills itself in. It was my graduation project. When I came back to it, I imported it unchanged and read it as if someone else had written it.

It worked. Every demo had gone the same way: the teacher shows the code, a student scans it, the name appears. Every bug below was invisible in those demos.

## What was inside the QR code

```python
payload = json.dumps({"ogretmen_id": ..., "tarih": tarih, "course_id": course_id})
encoded = base64.urlsafe_b64encode(payload.encode()).decode()
```

The code was a link to `/ogrenci/katilim?data=<that string>`: a teacher id, a date and a course id. Base64 is an encoding, not a lock. A student who scanned the code once could decode it, read the three fields, change the date and encode it again. The server only checked two things: was the student enrolled in that course, and did they already have a record for that date. So:

- one scan was enough to mark yourself present for every remaining lesson of the term;
- a photo of the code sent to a friend at home kept working for as long as the friend liked.

Nothing in the code had an age, and nothing proved where it came from.

## A signed code that expires after a minute

The rewrite signs the payload with `itsdangerous.URLSafeTimedSerializer` and the app’s secret key. The signed token also records when it was made. The server rejects a token with a wrong signature, and it rejects one more than 60 seconds old. Old unsigned codes are refused. One of the tests feeds the server exactly the payload the original app produced and checks that it gets nothing.

A code that expires after a minute needs a screen that keeps up. The teacher’s page fetches a new code every 20 seconds and shows a countdown bar under it.

![The teacher’s QR page: the code for one lesson and a countdown bar until the next one.](../../../assets/work/qr-1.png)

A code is on the screen for at most 20 seconds. The other 40 seconds leave room for a slow phone or a slow network. A photo forwarded to someone at home is useless within a minute.

There was one catch: logging in. A student who isn’t logged in gets sent to the login page after scanning. Typing a password can easily take longer than a minute. So the server checks the token at the moment of the scan and keeps the checked result in the session for up to ten minutes. It keeps the result, not the token. What counts is the time the student scanned the code in the room, not how long the login took.

## Who is allowed to see a course

The second kind of bug was quieter: routes that checked whether someone was logged in, but not whether the course was theirs.

- The two Excel export routes had no check at all. Anyone with the URL could download a course’s whole attendance history, and course ids are consecutive numbers.
- The attendance detail view and the manual attendance form only checked that *a* teacher was logged in. Any teacher could read another teacher’s course, and write to it.

The rewrite has one decorator, `owned_course`. It loads the course and refuses the request unless the course belongs to the logged-in teacher. Every course route uses it. The tests call each route as a visitor who isn’t logged in and as a teacher who doesn’t own the course.

## Smaller things that add up

- **Logins** had no limit on attempts. Now 5 failed attempts on one account within 15 minutes, or 20 from one IP address, block further tries until the oldest failure is more than 15 minutes old. The counter lives in the process’s memory. That means each worker counts on its own and the count resets on restart. The code says so.
- **Error messages** showed raw exceptions to users (`flash(f"Unexpected error: {e}")`). Now they say what went wrong in words a teacher can act on.
- **Double scans**: the app checked for an existing record, then inserted a new one. Two requests at the same moment could both pass the check. The table now has a unique constraint on course, date and student. If two requests race, the second insert fails cleanly.
- **The database schema** wasn’t in the repository at all. I rebuilt it from the queries in the code. Row-level security is now on and the public role has no rights, so the anonymous key, the one that can end up in a browser, can’t read password hashes.
- **The browser** gets a Content Security Policy without `'unsafe-inline'`. Every script moved into a file, and the QR scanner library is served from the app itself. The token travels in the URL, so `Referrer-Policy: same-origin` keeps it from leaking to other sites.

## Structure and tests

The original was one 615-line `routes.py`. Now it is split into blueprints for login, teachers, students and courses. Repositories hold every database query, and services handle QR codes, Excel, passwords and rate limiting. The services don’t import Flask, and that is what makes them easy to test.

The suite has 374 tests. They run against an in-memory stand-in for the Supabase client. It behaves enough like the real API to catch real bugs: it returns only the columns asked for, joins embedded tables, and compares values as strings the way query strings do. The interface is in Turkish and English through Flask-Babel, and a missing translation fails a test.

## What I took from it

A demo only has honest users. The original did what it promised as long as nobody tried anything. The useful question wasn’t “does it work?” but “what does this feature claim?” The QR code claims *this student was in the room*. Then: what would have to be true for that claim to hold? Asking that found more than any amount of clicking through the happy path.

## Update, 8 December 2026

Two things in this post have changed since.

- **Login limits** no longer live in each worker’s memory. The counters are now in a Supabase table that every worker shares. They are keyed by an HMAC of the school number, teacher code or IP address, so the raw value is never stored. If the table can’t be reached, the app falls back to counting in memory and logs a warning instead of failing the login.
- **The photo sent home** now has a second obstacle. When opening the QR code, a teacher can turn on a location check. The classroom’s position goes into the signed token, and a scan counts only if the student’s phone is within about 150 metres of it, plus the accuracy of both devices. The student’s location isn’t stored.

## Update, 15 December 2026

A second security review found two more problems. Both are fixed.

- **The login limit could be turned against a student.** Five wrong passwords locked the account for everyone. Anyone who knew a school number could lock its owner out, for example just before a lesson. Five failures now block the account only for the IP address they came from. A separate limit of 30 counts the failures from all addresses together, so guessing from many places still gets stopped. On the hosted version the limit per IP address is now 100 instead of 20, because a whole classroom can share one address.
- **The Excel export trusted names.** Students type their own name when they register. The library that writes the file turns text starting with `=` into a formula, so a name like `=HYPERLINK(...)` would have become a live formula in the teacher’s spreadsheet. Text now stays text, and a test exports names like that and checks that the file contains no formula.

The first one is the same question as before, asked of my own fix: what could someone do with this feature if they weren’t honest?
