# Review instructions

This is a live site. A page that breaks, a draft that goes out or a deploy that removes pages is always Important.

- A value that reaches a template by hand must go through an escape filter, as the templates do not escape on their own.
- A class added by a script needs a place in the safelist, or the live build strips its CSS.
- A change to `scripts/deploy.mjs` must never delete or send more than the dry run says it will.
- Check colour changes in light and dark on first paint, as the dark palette has been lost there before.
- A new package needs its place: `dependencies` where the build needs it, `devDependencies` where a person does.
- Code here must not reach into the inner modules of the plugin.
- A secret or a key must not reach the repo or the built site.
- A claim about behaviour needs a file and a line as proof.
- Skip `package-lock.json` and anything CI checks.
- Style and naming are a Nit. Report five of those at most.
