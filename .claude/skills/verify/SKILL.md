---
name: verify
description: Try a change on the built site before you commit it. Use before committing a change to content, overrides or config.
---

# Verify

`npm test` builds the site but never serves it or loads a page. This skill does.

Never deploy. `npm run deploy`, `npm run deploy:dry` and `npm run deploy:force` are off limits.

## Steps

1. Build clean: `npm run build`. A broken internal link fails here.
2. Start the server in its own process group, and keep its id:

   ```bash
   setsid npm run serve -- -l 4173 >/dev/null 2>&1 &
   PID=$!
   sleep 3
   ```

3. Find the page that changed. A post at `content/posts/…/x.md` is served at `/posts/<slug>/`. The slug is the `slug` in its front matter, else the title in lower case with dashes. Other files in `content/` map to the same path in `_site/`. Check with `ls _site`.
4. Fetch it and check the status and the new text. Expect `200` and `found`:

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' localhost:4173/posts/<slug>/
   curl -s localhost:4173/posts/<slug>/ | grep -qF '<new text>' && echo found
   ```

   For a change in `overrides/` or `theme.config.mjs`, fetch `/` and one post, and check the markup or style the change should alter.

5. Check one thing that must fail. Add `content/posts/scratch/draft.md` with `draft: true` and a title. Stop the server, rebuild, start it again. `curl -s -o /dev/null -w '%{http_code}' localhost:4173/posts/<slug>/` must print `404`, and `ls _site/posts` must not list it.
6. Clean up. Stop only the server you started, then delete the scratch file:

   ```bash
   kill -- -$PID
   rm -r content/posts/scratch
   ```

   `git status` must show only your change.
