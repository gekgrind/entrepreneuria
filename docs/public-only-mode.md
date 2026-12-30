# Public-only mode

A build serves only the public website unless it is explicitly told otherwise.

| `NEXT_PUBLIC_SITE_MODE` at build time | Result |
|---|---|
| unset, or anything except `full` | Public-only (default). Needs no Supabase settings or other secrets. |
| `full` | The whole app, with its existing sign-in checks. |

Next inlines the value at build time, so changing a running server's
environment cannot open the app. That takes a new build.

## What a public-only build does

| Request | Answer |
|---|---|
| Pages listed in `PUBLIC_PAGES` (`lib/site-mode.ts`) | Served |
| Sign-in, account, app and AI tool pages | 307 to `/coming-soon` |
| `/api/*` and `/auth/*` | 503 |
| `/api/services/websites/inquiry` | Decided by its own release gate: 404 in `showcase` mode |
| Any write to a page, which includes server actions | 405 |
| Anything else | 404 |

Enforced twice: in `proxy.ts`, before any auth route or session handling, and
again inside each private layout, route handler and server action
(`lib/site-mode-guard.ts`). The seven AI endpoints keep their own kill switch,
`PUBLIC_AI_TOOLS_ENABLED`, as the second check.

**Adding a page:** list it in `PUBLIC_PAGES`, or it answers 404.
`lib/site-mode.test.ts` fails until every page is accounted for.

## Settings for the public website

- `build.env`: leave `NEXT_PUBLIC_SITE_MODE` unset.
- `runtime.env`: `WEBSITES_SERVICES_MODE=showcase` and
  `WEBSITES_CONTACT_EMAIL=<confirmed inbox>`. Neither is a secret. Without
  them, `/services` and the template galleries answer 404.
- nginx must forward the visitor's `Host` header and redirect `www` to the
  bare domain. The Websites pages answer only on `entrepreneuria.io`.

## Returning to the full app

Finish the credential rotation first. Then build with
`NEXT_PUBLIC_SITE_MODE=full` and the Supabase settings.
