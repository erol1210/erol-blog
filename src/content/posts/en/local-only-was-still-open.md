---
title: Only on my computer, and still open to other websites
description: FF runs on my own machine, and nothing on the network can reach it. I had forgotten the browser, which runs code from every page I open. Two old tricks, the two checks that stop them, and why each needs the other.
date: 2026-12-15
tags: [ff, security, browser]
---

FF is the [cash forecasting tool](/erol-blog/posts/walk-forward-not-k-fold/) I have written about before. It runs on my own computer and has no login yet: every request counts as the local admin. I was comfortable with that, because the server only listens on `127.0.0.1`. No other machine on the network can connect to it.

In December I reviewed the code that decides who may see which company, and that code was fine. The two problems I found were in front of it. Other machines can’t reach `127.0.0.1`, but my browser can, and my browser runs code from every page I open.

FF has only ever held sample data, so nothing was lost. With a real company’s accounts in it, this would have been a different post.

## Sending without being able to read

The first trick needs a few lines on any website:

```js
const form = new FormData();
form.append('file', new Blob(['date,amount\n2026-12-01,1']), 'x.csv');
fetch('http://127.0.0.1:8000/companies/<id>/uploads', { method: 'POST', body: form });
```

I used to think CORS prevents this. It doesn’t. CORS decides whether the page may *read* the answer. For some requests, such as one that sends JSON, the browser asks the server for permission first. A file upload isn’t one of them: web pages could already send forms to other sites long before CORS existed, so it goes out without asking.

I tried it against a small test server. The page sees `Failed to fetch`, which looks like a refusal. The file was stored anyway.

In FF the page would also have had to know the company’s id, and that is a long random value. That sounds reassuring until the second trick.

## Becoming the same site

Browsers keep websites apart by their origin: the protocol, the name and the port. The name is looked up in DNS, and whoever owns a domain decides what DNS answers.

So a hostile page can be loaded from `evil.example`, and its owner can then change the address of `evil.example` to `127.0.0.1`. The next request from that page goes to my computer. For the browser nothing has changed. It is still the same site talking to itself, so CORS doesn’t come into it and the page may read everything: the list of companies, their ids and their balances. This is called DNS rebinding.

## Two checks

The request gives itself away. The browser still believes it is talking to `evil.example`, and it says so in the `Host` header. FF now answers only to names it knows. Starlette, which FastAPI is built on, already has that check:

```python
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=["127.0.0.1", "localhost"],
)
```

For the upload there is a second header. When a page sends a request like this to another site, the browser adds an `Origin` with the page’s own address, and the page can’t change it. FF refuses every request that would change something if its `Origin` is neither FF itself nor an address on a short list:

```python
own = urlsplit(origin).netloc == host
if own or origin in allowed_origins:
    return await self.app(scope, receive, send)
```

Each check needs the other. After a rebinding, `Origin` and `Host` both say `evil.example`, so the second check would be satisfied. Only the list of known names stops it. The list, in turn, doesn’t help against the upload, because that one really is addressed to `127.0.0.1`.

Requests without an `Origin` still pass. They come from scripts and command-line tools, and those aren’t a web page in my browser.

A test sends the awkward cases: `127.0.0.1.evil.example`, an address from the local network, the right name with the wrong port, and an `Origin` of `null`.

## What the browser does now

Browsers are starting to close this gap themselves. [Since version 142, Chrome asks](https://developer.chrome.com/blog/local-network-access) before a public website may connect to the local network or to the computer itself. That is a good change, and I’m still glad the checks are in FF. The prompt depends on which browser is in use and on what someone clicks. The server can simply say no.

## The fix had a trap of its own

The list of names can be changed for a real server, with a setting called `FF_ALLOWED_HOSTS`. My first instructions said to put the server’s name in it. That setting *replaces* the default list, so a server that followed them would have refused `127.0.0.1`. And that is the address its own health check, monitoring and backup script use. The server would have been running and reported itself as broken.

Nobody had followed the instructions yet. They now say to keep `127.0.0.1` and `localhost` in the list, with an example to copy.

## What I took from it

“It only runs locally” describes the network. It says nothing about the programs on the same computer, and one of them exists to run other people’s code. FF still needs a login before it goes anywhere else, and these two checks will stay when it has one.

If you have a tool on `localhost` without a password, the question is a simple one: what does it answer when the `Host` header carries a name it has never heard of?
