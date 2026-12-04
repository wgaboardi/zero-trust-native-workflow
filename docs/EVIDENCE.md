# Experiment log and prompt history

## How to read this document

This log records what can be evidenced. Anything that cannot be evidenced from
this repository or the recorded conversation is marked **MISSING — must be
supplied by the owner**. Nothing here is reconstructed from memory or inferred.

## Provenance categories

| Category | Meaning |
|---|---|
| **Vendor template** | Code shipped in the Cloudflare Workflows Starter Template, unmodified |
| **Cloudflare Ask AI** | Code produced by Cloudflare's own assistant inside the dashboard |
| **Manual edit** | Written or edited by hand |
| **ChatGPT review** | Reviewed or corrected with ChatGPT, then applied by hand |

## Experiment log

| # | Change | Provenance | Evidence | Status |
|---|---|---|---|---|
| 1 | Deploy the official Workflows Starter Template, run all four steps including the approval event | Vendor template | Owner report | Reported, not independently verified |
| 2 | Read the planning context from `event.payload`; return a structured result from `run()` | Manual edit | Conversation record | Evidenced |
| 3 | Add the planning form (`orgName`, `teamSize`, `apps`, `riskTolerance`) and server-side validation | Manual edit | Conversation record | Evidenced |
| 4 | Add the Workers AI draft step with JSON Mode and structural validation | Manual edit | Conversation record | Evidenced |
| 5 | Publish the draft to the Durable Object; add refresh recovery | Manual edit | Conversation record | Evidenced |
| 6 | Bind approval to `draftId` (SHA-256 over the reviewable draft) | Manual edit | Conversation record | Evidenced |
| 7 | Add the shared pilot context with the three information states | Manual edit | Conversation record | Evidenced |
| 8 | Replace generic validation errors with field-path diagnostics | Manual edit | Conversation record | Evidenced |
| 9 | Fix the unconfirmed-field presentation (`User-reported, confirmation pending`) | Manual edit | Conversation record | Evidenced |
| 10 | Add application profiles, deterministic assessment, chat, report, exports, Access gate | Manual edit | This release | Written, not yet executed |
| 11 | Review of the Access JWT verification and the chat schema | ChatGPT review | This release | Reviewed, not executed |
| 12 | Any use of Cloudflare Ask AI in the dashboard | Cloudflare Ask AI | **MISSING — must be supplied by the owner** | Unknown |
| 13 | Timings for any step, including draft generation latency | — | **MISSING — must be supplied by the owner** | Not measured |
| 14 | Screenshots of any run | — | **MISSING — must be supplied by the owner** | Not captured |

### Notes on the missing entries

- **Entry 12.** If Cloudflare Ask AI generated any code in this project, record
  the prompt, the date, and the file it produced. If it was not used, record
  "not used" explicitly rather than leaving the row blank.
- **Entry 13.** No latency, token count, or cost figures are recorded anywhere in
  this repository. Do not estimate them; measure them and paste the numbers.
- **Entry 14.** No screenshots are stored in the repository.

## Prompt history

### Structure

Each entry records:

```
### <n>. <short title>
- Date:
- Surface: Workers AI draft generation | Chat assistant | Cloudflare Ask AI | ChatGPT
- Model:
- System prompt: (verbatim)
- User prompt: (verbatim)
- Response: (verbatim, or the field-path diagnostic if validation failed)
- Outcome: accepted | rejected | retried
```

### Recorded entries

#### 1. Draft generation system prompt (current)

- Surface: Workers AI draft generation
- Model: `@cf/meta/llama-3.3-70b-instruct-fp8-fast`
- System prompt: the `content` array in `buildDraftRequest` in
  `worker/workflow.ts`. It is the authoritative copy; do not duplicate it here,
  because a duplicate will drift.
- User prompt: the `CONTENT` block built in the same function, containing the
  JSON-encoded planning context and the required gap ids.
- Response: not recorded. **MISSING — must be supplied by the owner** if a
  verbatim sample is required.
- Outcome: not recorded.

#### 2. Chat assistant system prompt (current)

- Surface: Chat assistant
- Model: `@cf/meta/llama-3.3-70b-instruct-fp8-fast`
- System prompt: the `content` array in `buildChatRequest` in `worker/index.ts`.
- Response: not recorded. **MISSING — must be supplied by the owner.**

#### 3. Earlier prompt iterations

The draft prompt was revised several times: phase structure, acceptance-criteria
wording, gap-id handling, and word limits. The verbatim text of the superseded
versions is **MISSING — must be supplied by the owner** if the history is
required. Only the current version exists in the repository.

### What must not be done

Do not reconstruct a prompt from memory and present it as the original. If the
verbatim text is unavailable, record the entry as missing.
