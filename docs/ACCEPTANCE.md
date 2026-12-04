# Limitations and acceptance testing

## Limitations

### Verified in this repository

Nothing in this release has been executed end to end. The statements below
describe what the code is written to do, not what has been observed.

### Known limitations

1. **Demonstration only.** No draft, decision, or export authorizes a production
   change. `authorizesProductionChanges` is `false` on every draft and every
   approval record.
2. **No voice input.** The assignment's "chat or voice" wording is satisfied by
   text chat only.
3. **Chat proposes scalar fields only.** The assistant can propose
   `orgName`, `teamSize`, `riskTolerance`, and the ten shared-context fields.
   Applications and profiles are excluded because their structure cannot be
   merged safely from free text.
4. **Chat history is capped at 40 messages** and the model sees at most the last
   8 turns. Older context is dropped, not summarised.
5. **No streaming.** Draft generation is one bounded Workers AI call.
6. **Access JWT verification is untested** against a live Access application.
7. **The approval gate does not branch.** Approve and Reject both record a
   decision and both proceed to the final step. Rejection is recorded, not
   enforced as a stop.
8. **Workflow instance retention** follows the account's Workflow retention
   policy. The Durable Object keeps the draft and decision, but the instance
   output is not permanent.
9. **No pagination or listing.** One browser session tracks one instance id.
10. **Model output is not fact-checked.** The schema removes the slots for
    unestablished facts, but prose inside `summary`, `goal`, `activities`,
    `risks`, and `acceptanceCriteria` is not verified.

## Acceptance test template

Run each case against the deployed URL through Cloudflare Access. Record the
actual result; do not mark a case passed without observing it.

| # | Case | Steps | Expected | Actual | Pass |
|---|---|---|---|---|---|
| 1 | Access gate | `curl -i https://<host>/api/workflow/status/x` with no session | Redirect or `401`, never `200` | | |
| 2 | Empty payload | Start with every field blank | Workflow runs; draft lists all shared gaps as `No value supplied.` | | |
| 3 | Reported value | Supply `identityProvider` only | `identity_provider` leaves the gap list and appears under Reported as user-reported, unverified | | |
| 4 | Unconfirmed value | Supply `mfaCoverage = partial` with Unconfirmed ticked | Row reads `partial — User-reported, confirmation pending`; no `No value supplied` text on that row | | |
| 5 | Application profile | Add one application with a compatibility value | Profile appears in the review panel; application gap list shrinks accordingly | | |
| 6 | Duplicate application | Add two cards with the same name, start | Form error naming the duplicate; no instance created | | |
| 7 | Orphan profile | POST a profile whose name is not in `apps` | `400` with `applicationProfiles contains a profile for "X", which is not in apps` | | |
| 8 | Incompatible application | Set compatibility to `incompatible` | Application appears under Deferred from production expansion, scoped to production expansion | | |
| 9 | Compatible application | Set compatibility to `compatible` | Status is `unresolved`, basis says user-reported and not independently verified; never `ready` | | |
| 10 | Approve | Approve the displayed draft | Decision `approved`; report shows the same `draftId` | | |
| 11 | Reject | Reject the displayed draft | Decision `rejected`; report still available | | |
| 12 | Stale draft id | Send an approval with a different `draftId` | Decision recorded as `invalid`, reason `approval did not reference the displayed draft` | | |
| 13 | Refresh after decision | Reload the page | Report still visible with the same decision and `draftId` | | |
| 14 | Exports | Download Markdown and JSON | Both contain `draftId`, model, supplied facts, gaps, application status, decision, and the demo-only limitation | | |
| 15 | Print | Print / Save as PDF | Report prints without the form, chat, or diagram | | |
| 16 | Chat proposal | Ask the assistant to set the objective | Reply plus a proposal card; the form is unchanged until *Apply to form* | | |
| 17 | Chat persistence | Send a message, reload | Prior messages are restored from `ChatSessionDO` | | |
| 18 | Chat does not overwrite | Ask for a change, then start the workflow without applying | Submitted payload matches the form, not the proposal | | |
| 19 | Generation failure | Force a validation failure (temporarily shorten a cap) | Step turns red; message names the field path and rule; no approval panel appears | | |
| 20 | New analysis | Press *Start new analysis* | Instance id cleared, report hidden, form retained | | |

## Recording results

For each case record: date, deployed commit, browser, the exact observed text,
and a screenshot reference. Cases that were not run must be marked **not run**,
not left blank and not inferred.
