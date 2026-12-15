## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Commit rule

- Claude never commits, pushes, opens or merges a pull request in this repo. Erol does it himself.
- No `Co-Authored-By: Claude` line in commit messages and no "Generated with Claude Code" line in pull
  requests. Claude never appears as an author or co-author of a commit.
- When a change is ready, Claude leaves it uncommitted in the working tree and hands over the commit:
  the suggested message and the exact git commands, written for Windows PowerShell 5.1 (no `&&`).
  A session without access to this working tree hands over a patch file instead.

`.claude/settings.json` backs this rule: attribution is empty, and commit, push and PR commands are denied.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)
