import type { ApprovalRecord, WorkflowDraft } from "../types";

/**
 * Exports are generated in the browser from data already on screen. No export
 * endpoint exists, so there is nothing extra to authenticate.
 *
 * The exports contain only planning data the user supplied or the model
 * proposed. They contain no credentials, tokens, or account identifiers.
 */

const formatReportedField = (field: unknown): string => {
	if (!field || typeof field !== "object") {
		return "not supplied";
	}
	const record = field as { status?: string; value?: unknown };
	if (record.status === "unknown" || !record.status) {
		return "not supplied";
	}
	const value = typeof record.value === "string" ? record.value : "";
	if (record.status === "unconfirmed") {
		return `${value} (user-reported, confirmation pending)`;
	}
	return `${value} (user-reported, unverified)`;
};

export const buildMarkdown = (
	draft: WorkflowDraft,
	approval: ApprovalRecord | null,
): string => {
	const lines: string[] = [];

	lines.push("# Zero Trust Rollout Planner — Draft Report");
	lines.push("");
	lines.push(
		"> Demonstration only. This report does not authorize any production change.",
	);
	lines.push("");

	lines.push("## Identity");
	lines.push("");
	lines.push(`- Draft identity: \`${draft.draftId}\``);
	lines.push(`- Model: \`${draft.model}\``);
	lines.push(`- Scope: ${draft.scope}`);
	lines.push(
		`- Authorizes production changes: ${draft.authorizesProductionChanges ? "yes" : "no"}`,
	);
	if (approval) {
		lines.push(`- Review decision: ${approval.decision}`);
		lines.push(`- Decision recorded: ${new Date(approval.recordedAt).toISOString()}`);
		if (approval.comment) {
			lines.push(`- Reviewer comment: ${approval.comment}`);
		}
		if (approval.reason) {
			lines.push(`- Decision note: ${approval.reason}`);
		}
	} else {
		lines.push("- Review decision: not recorded");
	}
	lines.push("");

	lines.push("## Supplied context");
	lines.push("");
	lines.push(`- Organization: ${draft.suppliedFacts.orgName ?? "not supplied"}`);
	lines.push(`- Team size: ${draft.suppliedFacts.teamSize ?? "not supplied"}`);
	lines.push(
		`- Applications: ${draft.suppliedFacts.apps?.join(", ") ?? "not supplied"}`,
	);
	lines.push(
		`- Risk tolerance: ${draft.suppliedFacts.riskTolerance ?? "not supplied"}`,
	);
	lines.push("");

	const shared = draft.suppliedFacts.shared;
	if (shared) {
		lines.push("### Shared pilot context");
		lines.push("");
		for (const [key, value] of Object.entries(shared)) {
			lines.push(`- ${key}: ${formatReportedField(value)}`);
		}
		lines.push("");
	}

	const profiles = draft.suppliedFacts.applicationProfiles ?? [];
	if (profiles.length > 0) {
		lines.push("### Application profiles");
		lines.push("");
		for (const profile of profiles) {
			lines.push(`#### ${profile.name}`);
			lines.push("");
			for (const [key, value] of Object.entries(profile)) {
				if (key === "name") {
					continue;
				}
				lines.push(`- ${key}: ${formatReportedField(value)}`);
			}
			lines.push("");
		}
	}

	lines.push("## Summary");
	lines.push("");
	lines.push(draft.summary);
	lines.push("");

	lines.push("## Proposed phases");
	lines.push("");
	draft.phases.forEach((phase, index) => {
		lines.push(`### ${index + 1}. ${phase.title}`);
		lines.push("");
		lines.push(phase.goal);
		lines.push("");
		lines.push("**Activities**");
		phase.activities.forEach((item) => lines.push(`- ${item}`));
		lines.push("");
		lines.push("**Dependencies**");
		phase.dependencies.forEach((item) => lines.push(`- ${item}`));
		lines.push("");
		lines.push("**Risks**");
		phase.risks.forEach((item) => lines.push(`- ${item}`));
		lines.push("");
		lines.push("**Acceptance criteria**");
		phase.acceptanceCriteria.forEach((item) => lines.push(`- ${item}`));
		lines.push("");
	});

	lines.push("## Not established");
	lines.push("");
	if (draft.gaps.length === 0) {
		lines.push("- None recorded.");
	} else {
		for (const gap of draft.gaps) {
			if (gap.status === "unconfirmed") {
				lines.push(
					`- ${gap.label}: ${gap.value ?? ""} — user-reported, confirmation pending`,
				);
			} else {
				lines.push(`- ${gap.label}: no value supplied. ${gap.note}`);
			}
		}
	}
	lines.push("");

	const applicationGaps = draft.applicationGaps ?? [];
	if (applicationGaps.length > 0) {
		lines.push("## Application gaps");
		lines.push("");
		for (const gap of applicationGaps) {
			lines.push(`### ${gap.app}`);
			lines.push("");
			if (
				gap.unknown.length === 0 &&
				gap.unconfirmed.length === 0 &&
				gap.reported.length === 0
			) {
				lines.push("- No application facts recorded.");
			}
			for (const entry of gap.unknown) {
				lines.push(`- ${entry.label}: no value supplied`);
			}
			for (const entry of gap.unconfirmed) {
				lines.push(
					`- ${entry.label}: ${entry.value ?? ""} — user-reported, confirmation pending`,
				);
			}
			for (const entry of gap.reported) {
				lines.push(`- ${entry.label}: ${entry.value} — user-reported, unverified`);
			}
			lines.push("");
		}
	}

	lines.push("## Production expansion status");
	lines.push("");
	if (draft.appStatus.length === 0) {
		lines.push("- No applications supplied.");
	} else {
		for (const entry of draft.appStatus) {
			lines.push(`- ${entry.app}: ${entry.productionExpansion} — ${entry.basis}`);
		}
	}
	lines.push("");

	if (draft.deferred.length > 0) {
		lines.push("## Deferred from production expansion");
		lines.push("");
		for (const entry of draft.deferred) {
			lines.push(`- ${entry.app}: ${entry.reason}`);
		}
		lines.push("");
	}

	lines.push("## Decisions");
	lines.push("");
	for (const decision of draft.decisions) {
		lines.push(
			`- ${decision.rule} (${decision.applies ? "applies" : "does not apply"}): ${decision.outcome}. ${decision.basis}`,
		);
	}
	lines.push("");

	lines.push("## Constraints");
	lines.push("");
	for (const constraint of draft.constraints) {
		lines.push(`- ${constraint}`);
	}
	lines.push("");

	return lines.join("\n");
};

export const buildJson = (
	draft: WorkflowDraft,
	approval: ApprovalRecord | null,
): string =>
	JSON.stringify(
		{
			exportedAt: new Date().toISOString(),
			draftId: draft.draftId,
			model: draft.model,
			scope: draft.scope,
			authorizesProductionChanges: draft.authorizesProductionChanges,
			approval,
			suppliedFacts: draft.suppliedFacts,
			summary: draft.summary,
			phases: draft.phases,
			gaps: draft.gaps,
			applicationGaps: draft.applicationGaps ?? [],
			appStatus: draft.appStatus,
			deferred: draft.deferred,
			decisions: draft.decisions,
			constraints: draft.constraints,
		},
		null,
		2,
	);

export const downloadText = (
	filename: string,
	content: string,
	mimeType: string,
): void => {
	const blob = new Blob([content], { type: mimeType });
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = filename;
	document.body.appendChild(anchor);
	anchor.click();
	document.body.removeChild(anchor);
	URL.revokeObjectURL(url);
};

export const printReport = (): void => {
	window.print();
};
