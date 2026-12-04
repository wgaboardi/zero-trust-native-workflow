import { WorkflowEntrypoint, WorkflowStep } from "cloudflare:workers";
import type { WorkflowEvent } from "cloudflare:workers";

/**
 * This workflow showcases:
 * - Durable step execution with step.do
 * - Time-based delays with step.sleep
 * - Interactive pausing with step.waitForEvent
 * - Data flow between steps
 *
 * @see https://developers.cloudflare.com/workflows
 */

/**
 * Fictional Zero Trust planning context accepted from `event.payload`.
 * Every field is optional: the template's Start button sends only `{ timestamp }`,
 * so absence is normal and is reported, never defaulted.
 */
type PlanningFieldName = "orgName" | "teamSize" | "apps" | "riskTolerance";

type RiskTolerance = "low" | "medium" | "high";

type FieldResult<T> =
	| { status: "provided"; value: T }
	| { status: "missing"; reason: string }
	| { status: "invalid"; reason: string };

type PlanningFields = {
	orgName: FieldResult<string>;
	teamSize: FieldResult<number>;
	apps: FieldResult<string[]>;
	riskTolerance: FieldResult<RiskTolerance>;
};

/**
 * `input_fields_valid` only means the four supplied fields passed validation.
 * It does not mean the context is sufficient to plan a Zero Trust rollout.
 */
type PlanningContext = {
	status: "missing_context" | "partial_context" | "input_fields_valid";
	fields: PlanningFields;
	unknowns: Array<{ field: PlanningFieldName; reason: string }>;
};

/**
 * An approval is "approved" or "rejected" only when the payload carries an
 * explicit boolean. Anything else is "invalid" and is never read as a rejection.
 */
type ApprovalRecord = {
	decision: "approved" | "rejected" | "invalid";
	approved: boolean | null;
	comment: string | null;
	reason: string | null;
	scope: "demo-only";
	authorizesProductionChanges: false;
	note: string;
};

const PLANNING_FIELDS: PlanningFieldName[] = [
	"orgName",
	"teamSize",
	"apps",
	"riskTolerance",
];
const RISK_LEVELS: RiskTolerance[] = ["low", "medium", "high"];
const MAX_ORG_NAME_LENGTH = 120;
const MAX_APP_NAME_LENGTH = 120;
const MAX_APPS = 50;

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const readString = (
	input: Record<string, unknown>,
	key: PlanningFieldName,
	maxLength: number,
): FieldResult<string> => {
	const raw = input[key];
	if (raw === undefined || raw === null) {
		return { status: "missing", reason: `${key} was not supplied` };
	}
	if (typeof raw !== "string") {
		return { status: "invalid", reason: `${key} must be a string` };
	}
	const value = raw.trim();
	if (value.length === 0) {
		return { status: "invalid", reason: `${key} must not be empty` };
	}
	if (value.length > maxLength) {
		return {
			status: "invalid",
			reason: `${key} must be ${maxLength} characters or fewer`,
		};
	}
	return { status: "provided", value };
};

const readTeamSize = (
	input: Record<string, unknown>,
): FieldResult<number> => {
	const raw = input.teamSize;
	if (raw === undefined || raw === null) {
		return { status: "missing", reason: "teamSize was not supplied" };
	}
	if (typeof raw !== "number" || !Number.isInteger(raw)) {
		return { status: "invalid", reason: "teamSize must be an integer" };
	}
	if (raw < 1 || raw > 1_000_000) {
		return {
			status: "invalid",
			reason: "teamSize must be between 1 and 1000000",
		};
	}
	return { status: "provided", value: raw };
};

const readApps = (input: Record<string, unknown>): FieldResult<string[]> => {
	const raw = input.apps;
	if (raw === undefined || raw === null) {
		return { status: "missing", reason: "apps was not supplied" };
	}
	if (!Array.isArray(raw)) {
		return { status: "invalid", reason: "apps must be an array of strings" };
	}
	if (raw.length === 0) {
		return {
			status: "invalid",
			reason: "apps must contain at least one entry",
		};
	}
	if (raw.length > MAX_APPS) {
		return {
			status: "invalid",
			reason: `apps must contain ${MAX_APPS} entries or fewer`,
		};
	}
	const values: string[] = [];
	for (const entry of raw) {
		if (typeof entry !== "string") {
			return { status: "invalid", reason: "apps must contain only strings" };
		}
		const name = entry.trim();
		if (name.length === 0) {
			return {
				status: "invalid",
				reason: "apps must not contain empty names",
			};
		}
		if (name.length > MAX_APP_NAME_LENGTH) {
			return {
				status: "invalid",
				reason: `each app name must be ${MAX_APP_NAME_LENGTH} characters or fewer`,
			};
		}
		values.push(name);
	}
	return { status: "provided", value: values };
};

const readRiskTolerance = (
	input: Record<string, unknown>,
): FieldResult<RiskTolerance> => {
	const raw = input.riskTolerance;
	if (raw === undefined || raw === null) {
		return { status: "missing", reason: "riskTolerance was not supplied" };
	}
	if (typeof raw !== "string") {
		return { status: "invalid", reason: "riskTolerance must be a string" };
	}
	const value = raw.trim().toLowerCase();
	if (!RISK_LEVELS.includes(value as RiskTolerance)) {
		return {
			status: "invalid",
			reason: `riskTolerance must be one of ${RISK_LEVELS.join(", ")}`,
		};
	}
	return { status: "provided", value: value as RiskTolerance };
};

/**
 * Validates the payload without filling in any planning fact.
 * Missing and invalid fields are reported, never defaulted.
 */
const validatePlanningContext = (payload: unknown): PlanningContext => {
	const input = isRecord(payload) ? payload : {};
	const fields: PlanningFields = {
		orgName: readString(input, "orgName", MAX_ORG_NAME_LENGTH),
		teamSize: readTeamSize(input),
		apps: readApps(input),
		riskTolerance: readRiskTolerance(input),
	};

	const unknowns: PlanningContext["unknowns"] = [];
	const noteUnknown = (
		field: PlanningFieldName,
		result: FieldResult<unknown>,
	) => {
		if (result.status !== "provided") {
			unknowns.push({ field, reason: result.reason });
		}
	};
	noteUnknown("orgName", fields.orgName);
	noteUnknown("teamSize", fields.teamSize);
	noteUnknown("apps", fields.apps);
	noteUnknown("riskTolerance", fields.riskTolerance);

	const provided = [
		fields.orgName,
		fields.teamSize,
		fields.apps,
		fields.riskTolerance,
	].filter((field) => field.status === "provided").length;

	const status: PlanningContext["status"] =
		provided === 0
			? "missing_context"
			: provided === PLANNING_FIELDS.length
				? "input_fields_valid"
				: "partial_context";

	return { status, fields, unknowns };
};

/**
 * Reads the approval decision without inferring intent.
 * A missing or malformed `approved` field is reported as "invalid",
 * never as a rejection.
 */
const readApproval = (payload: unknown): ApprovalRecord => {
	const base = {
		scope: "demo-only" as const,
		authorizesProductionChanges: false as const,
		note: "This approval is recorded for demonstration only. It does not authorize any production change.",
	};

	if (!isRecord(payload)) {
		return {
			...base,
			decision: "invalid",
			approved: null,
			comment: null,
			reason: "approval payload was not a JSON object",
		};
	}

	const rawComment = payload.comment;
	const comment =
		typeof rawComment === "string" && rawComment.trim().length > 0
			? rawComment.trim()
			: null;

	const rawApproved = payload.approved;
	if (rawApproved === undefined || rawApproved === null) {
		return {
			...base,
			decision: "invalid",
			approved: null,
			comment,
			reason: "approval payload did not include an 'approved' field",
		};
	}
	if (typeof rawApproved !== "boolean") {
		return {
			...base,
			decision: "invalid",
			approved: null,
			comment,
			reason: "'approved' must be a boolean",
		};
	}

	return {
		...base,
		decision: rawApproved ? "approved" : "rejected",
		approved: rawApproved,
		comment,
		reason: null,
	};
};

export class MyWorkflow extends WorkflowEntrypoint<
	Env,
	Record<string, unknown>
> {
	async run(event: WorkflowEvent<Record<string, unknown>>, step: WorkflowStep) {
		const instanceId = event.instanceId;

		// Notify Durable Object of step progress. Called outside step.do, so this
		// operation may repeat. Safe here because updateStep is idempotent.
		// Refer to: https://developers.cloudflare.com/workflows/build/rules-of-workflows/
		const notifyStep = async (
			stepName: string,
			status: "running" | "completed" | "waiting",
		) => {
			try {
				const doId = this.env.WORKFLOW_STATUS.idFromName(instanceId);
				const stub = this.env.WORKFLOW_STATUS.get(doId);
				await stub.updateStep(stepName, status);
			} catch {
				// Silently fail
			}
		};

		// Step 1: Basic step - shows step.do usage
		await notifyStep("process data", "running");
		const result = await step.do("process data", async () => {
			await new Promise((resolve) => setTimeout(resolve, 1000));
			return {
				processed: true,
				timestamp: Date.now(),
				// Validated inside the step so the outcome is persisted with it.
				context: validatePlanningContext(event.payload),
			};
		});
		await notifyStep("process data", "completed");

		// Step 2: Sleep step - shows step.sleep for delays
		await notifyStep("wait 2 seconds", "running");
		await step.sleep("wait 2 seconds", "2 seconds");
		await notifyStep("wait 2 seconds", "completed");

		// Step 3: Wait for event - shows interactive step.waitForEvent
		await notifyStep("wait for approval", "waiting");
		const approval = await step.waitForEvent("wait for approval", {
			type: "user-approval",
			timeout: "60 minutes",
		});
		await notifyStep("wait for approval", "completed");

		// Step 4: Final step
		await notifyStep("final", "running");
		await step.do("final", async () => {
			console.log("Results:", { result, approval: approval.payload });
			await new Promise((resolve) => setTimeout(resolve, 1000));
		});
		await notifyStep("final", "completed");

		// Returned from run(), so this object becomes the instance Output.
		return {
			status: result.context.status,
			instanceId,
			payloadKeys: isRecord(event.payload) ? Object.keys(event.payload) : [],
			payloadTimestamp:
				isRecord(event.payload) && typeof event.payload.timestamp === "number"
					? event.payload.timestamp
					: null,
			fields: result.context.fields,
			unknowns: result.context.unknowns,
			approval: readApproval(approval.payload),
			plan: null,
			planNote:
				"No rollout plan is generated in this increment. This run validates input, records the approval decision, and returns structured output only.",
		};
	}
}
