# Zero Trust Rollout Planner

A Cloudflare-native application that turns a small set of planning inputs into a
reviewable, five-phase Zero Trust pilot draft. It runs entirely on Cloudflare:
Workers, Workflows, Durable Objects, Workers AI, and static assets.

**Demonstration only.** Nothing this application produces authorizes a
production change. Every draft and every review decision carries
`authorizesProductionChanges: false`.

---

## What it does

1. You supply a planning context: organization, team size, risk tolerance,
   applications, shared pilot facts, and a per-application profile.
2. A Workflow runs six durable steps: process data, wait, generate a draft,
   publish the draft, wait for your review, finalize.
3. Workers AI drafts five phases — Discovery, Pilot, Validation, Conditional
   Expansion, Handover — with activities, dependencies, risks, and observable
   acceptance criteria.
4. The draft is persisted in a Durable Object and streamed to the browser over a
   WebSocket, so it survives a refresh.
5. You approve or reject the exact draft you saw. The decision is bound to the
   draft's SHA-256 identity.
6. The completed report stays on screen and can be exported as Markdown or JSON,
   or printed to PDF by the browser.

## Requirements

- Node.js 20 or later
- A Cloudflare account with Workers, Workflows, Durable Objects, and Workers AI
- `wrangler` (installed as a dev dependency)

## Setup

```cmd
npm install
npm run cf-typegen
```

`npm run cf-typegen` runs `wrangler types` and regenerates
`worker-configuration.d.ts`, which supplies the `Env` type including `AI`,
`MY_WORKFLOW`, `WORKFLOW_STATUS`, `CHAT_SESSION`, and the `ACCESS_*` vars.

## Local development

Access enforcement is **on** by default and fails closed. For local development
create a `.dev.vars` file in the repository root:

```
ACCESS_ENFORCEMENT=off
```

Then:

```cmd
npm run dev
```

Vite serves the React app and the Worker together through
`@cloudflare/vite-plugin`. The Workflow, Durable Objects, and Workers AI bindings
are emulated locally by the Cloudflare Vite plugin.

## Build

```cmd
npm run build
```

This runs `tsc -b && vite build`. A type error fails the build, so run
`npm run check` before committing if you want the type check and a deploy dry run
in one step.

## Deploy

```cmd
npm run deploy
```

This builds and then runs `wrangler deploy`. The first deploy applies Durable
Object migration `v2`, which creates `ChatSessionDO`.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `503 Access is not configured` | `ACCESS_TEAM_DOMAIN` or `ACCESS_AUD` is empty | Complete `docs/ACCESS.md`, then redeploy |
| `401 Missing Access assertion` | The request did not pass through Cloudflare Access | Confirm the Access application covers the hostname and `/ws` |
| `draft generation failed validation at phases[1].acceptanceCriteria[0]: exceeds 160 characters` | The model exceeded a runtime character cap | Re-run; if it repeats, shorten the prompt guidance in `worker/workflow.ts` |
| `draft generation truncated (finish reason: length)` | Output budget exhausted | Raise `DRAFT_MAX_TOKENS` in `worker/workflow.ts` |
| Diagram shows a red step | A step failed after its retries | Open the instance in the dashboard to read the step error, then start a new analysis |
| WebSocket never connects | Access is blocking `/ws`, or the instance id is stale | Check `docs/ACCESS.md`; use **Start new analysis** |
| `applicationProfiles contains a profile for "X", which is not in apps` | A profile was sent for an application that is not in `apps` | Rename or remove the card so the profile and the application name match |
| `apps contains a duplicate name: X` | Two application cards share a name | Give each card a unique name |

## Documentation

- `docs/ARCHITECTURE.md` — how the pieces fit, and how they map to the four
  assignment requirements
- `docs/ACCESS.md` — Cloudflare Access setup, revocation, and the WebSocket
  consideration
- `docs/ACCEPTANCE.md` — limitations and the acceptance-test template
- `docs/EVIDENCE.md` — experiment log and prompt history, including the entries
  you must supply

## Repository layout

```
worker/
  index.ts           Router, request validation, chat endpoint, Access gate
  access.ts          Cloudflare Access JWT verification
  workflow.ts        MyWorkflow: six steps, prompt, validation, assessment
  durable-object.ts  WorkflowStatusDO and ChatSessionDO
src/
  App.tsx            Form, application cards, chat, report
  types.ts           Shared types and step definitions
  lib/export.ts      Markdown and JSON export, print
  components/        WorkflowDiagram, ChatPanel, ReportView, CodeDisplay, BackgroundDots
  hooks/             useWorkflowWebSocket
docs/                Architecture, access, acceptance, evidence
```
