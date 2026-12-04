# Architecture

## Components

| Component | Cloudflare product | Responsibility |
|---|---|---|
| Static app | Workers static assets | React UI served from `./dist` |
| Router | Workers | Request validation, Access gate, chat endpoint |
| `MyWorkflow` | Workflows | Six durable steps, prompt construction, response validation, deterministic assessment |
| `WorkflowStatusDO` | Durable Objects | Step progress, published draft, recorded review decision, WebSocket fan-out |
| `ChatSessionDO` | Durable Objects | Bounded conversation history per browser session |
| Draft generation | Workers AI | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` with JSON Mode |
| Access | Cloudflare Access | Identity gate in front of every `/api/*` and `/ws` route |

## Request flow

```
Browser ──POST /api/workflow/start──▶ Worker ──create──▶ MyWorkflow
                                          │
                                          ├──▶ WorkflowStatusDO (progress)
                                          └──▶ ChatSessionDO (chat, separate)

MyWorkflow ──step.do──▶ Workers AI ──▶ validate ──▶ WorkflowStatusDO.setDraft
                                                          │
Browser ◀──────────── WebSocket /ws ◀─────────────────────┘

Browser ──POST /api/workflow/event/:id──▶ Worker ──sendEvent──▶ MyWorkflow
                                                                    │
                                              WorkflowStatusDO.setApproval
```

## The six steps

| Step | What it does | Retries |
|---|---|---|
| `process data` | Normalizes and validates the payload into the tri-state model | default |
| `wait 2 seconds` | Demonstrates `step.sleep` | n/a |
| `generate draft` | One Workers AI call, structural validation | 1 retry, 90 s per attempt |
| `publish draft` | Writes the draft to the Durable Object | 2 retries, 30 s per attempt |
| `wait for approval` | `step.waitForEvent("user-approval")`, 60 minute timeout | n/a |
| `final` | Records the decision and completes | default |

`timeout` in a Workflow step is **per attempt**, not an overall bound. The
generation step's worst case is roughly 90 s + 5 s delay + 90 s.

## Mapping to the four assignment requirements

### 1. LLM

Workers AI, model `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, called through the
`AI` binding. JSON Mode is requested with
`response_format: { type: "json_schema", json_schema: <schema> }`. The response is
accepted as an already-parsed object or parsed from a string, then validated
structurally before it is used. No external model provider is involved.

### 2. Coordination

Cloudflare Workflows. Each step is durable and its result is persisted, so a
retry or a restart does not repeat completed work. The approval gate is a
`waitForEvent`, and the event is delivered by the Worker calling
`instance.sendEvent`. The Workflow is the only component that calls the model, so
a browser refresh cannot trigger extra inference.

### 3. Chat / voice input

A text chat panel posts to `POST /api/chat`. The Worker loads bounded history from
`ChatSessionDO`, calls Workers AI with a JSON schema that permits a reply plus up
to five proposed field updates, and returns them. **The chat never writes to the
planning snapshot.** The user must press *Apply to form* for any proposal to take
effect. Voice input is not implemented; the assignment's "chat or voice" wording
is satisfied by chat.

### 4. Memory / state

Two Durable Objects:

- `WorkflowStatusDO` — keyed by Workflow instance id. Holds step statuses, the
  published draft, and the recorded review decision. Every mutation is written to
  `ctx.storage` and broadcast over the hibernatable WebSocket, so a reconnecting
  browser receives the full state immediately.
- `ChatSessionDO` — keyed by a browser-generated session id. Holds the last 40
  chat messages.

The browser also keeps the instance id and chat session id in `sessionStorage`, so
a refresh reconnects to the same objects rather than starting over.

## Deterministic assessment

Two catalogues are authored in `worker/workflow.ts`, never by the model:

- **Shared facts** — nine facts read from the shared pilot context, plus
  `production_authorization`, which is never user-supplied.
- **Application facts** — eight facts per application, read from that
  application's profile.

Each fact is classified as `unknown`, `unconfirmed`, or `reported`. Only the
shared facts that are unknown or unconfirmed are sent to the model as required
gap ids, so the model's output stays bounded no matter how many applications are
supplied. Application gaps are computed by the workflow and rendered directly.

## Expansion eligibility

Eligibility is derived from reported data, not from an application's name:

| Reported compatibility | Status | Basis |
|---|---|---|
| not reported | `unresolved` | Compatibility with the proposed access method is not reported |
| reported but unconfirmed | `unresolved` | Compatibility is reported but not confirmed |
| `incompatible` | `deferred` | Reported incompatibility; verification required |
| `requires_remediation` | `deferred` | Remediation required before production expansion |
| `compatible`, reported | `unresolved` | User-reported compatibility is not independently verified |

No reported value ever produces "ready". SSO support and compatibility are
separate fields: an application with no SSO can still be compatible through a
proxy or an agent.

## Draft identity

`draftId` is the first 16 hex characters of SHA-256 over a canonical
serialisation of the entire reviewable draft: supplied facts, both gap
assessments, application status, decisions, constraints, summary, phases, gaps,
and deferrals. An approval must carry that id. A missing or mismatched id is
recorded as `invalid`, never as `approved`.

## Deliberate omissions

- No export endpoint. Exports are generated in the browser from data already on
  screen.
- No voice input.
- No streaming from Workers AI; the draft is produced in one bounded call.
- No external model provider, and no new npm dependencies.
