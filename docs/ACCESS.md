# Access control

## Current state before this release

The deployed Worker had **no authentication**. Every route — `/api/workflow/start`,
`/api/workflow/status/:id`, `/api/workflow/event/:id`, and `/ws` — was callable by
anyone who knew the hostname. That is the baseline this document changes.

## What this release adds

1. **Edge gate.** Cloudflare Access protects the whole hostname, so an
   unauthenticated request never reaches the Worker.
2. **Application check.** `worker/access.ts` verifies the
   `Cf-Access-Jwt-Assertion` header on every `/api/*` and `/ws` request: RS256
   signature against the team's JWKS, `aud` match, `exp` in the future, and `iss`
   match. A failure returns `401`; a missing configuration returns `503`.

Both are needed. The edge gate is the primary control; the in-Worker check means a
misconfigured Access policy does not silently expose the API.

**Not verified:** the JWT verification has not been exercised against a live
Access application in this repository. Treat the first deployment as its test.

## Manual setup (required, cannot be automated from here)

These steps are performed in the Cloudflare dashboard and are **not** part of the
code change.

### 1. Create the Access application

1. Go to **Zero Trust → Access → Applications → Add an application → Self-hosted**.
2. Application name: `Zero Trust Rollout Planner`.
3. Session duration: **15 minutes**. This is the absolute session lifetime; a
   shorter value is safer for a private study.
4. Application domain: the Worker's hostname, for example
   `zero-trust-native-workflow.<subdomain>.workers.dev`.
   Add the bare hostname only — do **not** add a path.
5. Add a policy: action **Allow**, include **Emails** and list the owner's
   address. Add no other rule.

### 2. Copy the two values

- **Team domain** — Zero Trust → Settings → Custom Pages / Overview, of the form
  `<team-name>.cloudflareaccess.com`.
- **Application Audience (AUD) tag** — on the application's Overview tab.

### 3. Set them on the Worker

```cmd
npx wrangler secret put ACCESS_TEAM_DOMAIN
npx wrangler secret put ACCESS_AUD
```

Enter the values when prompted. Secrets are preferable to `vars` for these two
because they are not visible in the dashboard to every account member. If you set
them as secrets, remove the empty `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` entries
from `wrangler.jsonc` so the secret wins.

`ACCESS_ENFORCEMENT` stays `"on"` in `wrangler.jsonc`. Do not turn it off in
production.

### 4. WebSocket consideration

Access must cover the WebSocket route. Two things matter:

- The Access application is hostname-scoped, so `/ws` is covered by the same
  application as `/api/*`. No separate application is needed.
- Access sets a session cookie on the hostname. The browser's `WebSocket`
  constructor sends cookies for the same origin, so the upgrade request carries
  the Access session and is authorised at the edge. The Worker then verifies the
  assertion header as usual.

If you later move the app behind a custom domain, re-point the Access application
at that hostname; a stale domain means `/ws` fails to upgrade and the diagram
never updates.

### 5. Verify

```cmd
curl -i https://<hostname>/api/workflow/status/test
```

Expected without a session: an Access redirect or `401`. Expected with a valid
session in a browser: `200` or a workflow error, never `503`.

## Revoking access and stopping new use

| Goal | Action |
|---|---|
| Remove one person | Zero Trust → Access → Applications → your app → Policies → remove their email |
| Stop all access immediately | Delete the Access policy, or delete the application |
| Stop the application entirely | `npx wrangler delete` (removes the Worker, its Durable Objects, and its Workflow instances) |
| Stop new runs but keep the report readable | Set `ACCESS_ENFORCEMENT` to `"on"` and remove all policy rules; existing drafts stay in Durable Object storage until the object is deleted |
| Rotate the audience | Create a new Access application, update `ACCESS_AUD`, redeploy |

Deleting the Worker deletes its Durable Object storage and Workflow instances.
Export any report you want to keep first.

## Guest sessions

This application has **no** application-managed guest session system, so there is
no 15-minute server-side guest lifetime to preserve. The 15-minute figure in this
document refers to the Access session duration, which is enforced by Cloudflare
Access, not by this code. Do not add a bespoke guest auth system to match another
project.
