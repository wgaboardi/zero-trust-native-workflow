// Export the Workflow and Durable Object classes
export { MyWorkflow } from "./workflow";
export { WorkflowStatusDO } from "./durable-object";

/**
 * Planning context accepted by POST /api/workflow/start.
 * Every field is optional: blank inputs are omitted by the client, and an
 * empty body is still a valid request that starts a workflow with no context.
 */
type PlanningContext = {
	orgName?: string;
	teamSize?: number;
	apps?: string[];
	riskTolerance?: "low" | "medium" | "high";
};

type ParseFailure = {
	ok: false;
	status: 400 | 415;
	error:
		| "invalid_json"
		| "invalid_body"
		| "unsupported_media_type"
		| "invalid_field";
	field?: string;
	reason?: string;
};

type ParseSuccess = { ok: true; context: PlanningContext };

const MAX_ORG_NAME_LENGTH = 120;
const MAX_APP_NAME_LENGTH = 120;
const MAX_APPS = 50;
const RISK_LEVELS = ["low", "medium", "high"] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const fail = (
	status: 400 | 415,
	error: ParseFailure["error"],
	reason: string,
	field?: string,
): ParseFailure => ({ ok: false, status, error, reason, field });

/**
 * Reads and validates the request body.
 *
 * JSON.parse does not inspect Content-Type, so the media type is checked
 * explicitly for every non-empty body. An empty body is allowed and yields no
 * planning context, preserving the original empty-body POST behaviour.
 */
const readPlanningContext = async (
	request: Request,
): Promise<ParseSuccess | ParseFailure> => {
	const raw = await request.text();
	if (raw.trim().length === 0) {
		return { ok: true, context: {} };
	}

	const mediaType = (request.headers.get("content-type") ?? "")
		.split(";")[0]
		.trim()
		.toLowerCase();
	if (mediaType !== "application/json") {
		return fail(
			415,
			"unsupported_media_type",
			"Content-Type must be application/json",
		);
	}

	let body: unknown;
	try {
		body = JSON.parse(raw);
	} catch {
		return fail(400, "invalid_json", "request body is not valid JSON");
	}

	if (!isRecord(body)) {
		return fail(400, "invalid_body", "request body must be a JSON object");
	}

	const context: PlanningContext = {};

	const orgName = body.orgName;
	if (orgName !== undefined && orgName !== null) {
		if (typeof orgName !== "string") {
			return fail(400, "invalid_field", "orgName must be a string", "orgName");
		}
		const value = orgName.trim();
		if (value.length === 0) {
			return fail(400, "invalid_field", "orgName must not be empty", "orgName");
		}
		if (value.length > MAX_ORG_NAME_LENGTH) {
			return fail(
				400,
				"invalid_field",
				`orgName must be ${MAX_ORG_NAME_LENGTH} characters or fewer`,
				"orgName",
			);
		}
		context.orgName = value;
	}

	const teamSize = body.teamSize;
	if (teamSize !== undefined && teamSize !== null) {
		if (typeof teamSize !== "number" || !Number.isInteger(teamSize)) {
			return fail(
				400,
				"invalid_field",
				"teamSize must be an integer",
				"teamSize",
			);
		}
		if (teamSize < 1 || teamSize > 1_000_000) {
			return fail(
				400,
				"invalid_field",
				"teamSize must be between 1 and 1000000",
				"teamSize",
			);
		}
		context.teamSize = teamSize;
	}

	const apps = body.apps;
	if (apps !== undefined && apps !== null) {
		if (!Array.isArray(apps)) {
			return fail(
				400,
				"invalid_field",
				"apps must be an array of strings",
				"apps",
			);
		}
		if (apps.length === 0) {
			return fail(
				400,
				"invalid_field",
				"apps must contain at least one entry",
				"apps",
			);
		}
		if (apps.length > MAX_APPS) {
			return fail(
				400,
				"invalid_field",
				`apps must contain ${MAX_APPS} entries or fewer`,
				"apps",
			);
		}
		const names: string[] = [];
		for (const entry of apps) {
			if (typeof entry !== "string") {
				return fail(
					400,
					"invalid_field",
					"apps must contain only strings",
					"apps",
				);
			}
			const name = entry.trim();
			if (name.length === 0) {
				return fail(
					400,
					"invalid_field",
					"apps must not contain empty names",
					"apps",
				);
			}
			if (name.length > MAX_APP_NAME_LENGTH) {
				return fail(
					400,
					"invalid_field",
					`each app name must be ${MAX_APP_NAME_LENGTH} characters or fewer`,
					"apps",
				);
			}
			names.push(name);
		}
		context.apps = names;
	}

	const riskTolerance = body.riskTolerance;
	if (riskTolerance !== undefined && riskTolerance !== null) {
		if (typeof riskTolerance !== "string") {
			return fail(
				400,
				"invalid_field",
				"riskTolerance must be a string",
				"riskTolerance",
			);
		}
		const value = riskTolerance.trim().toLowerCase();
		if (!RISK_LEVELS.includes(value as (typeof RISK_LEVELS)[number])) {
			return fail(
				400,
				"invalid_field",
				`riskTolerance must be one of ${RISK_LEVELS.join(", ")}`,
				"riskTolerance",
			);
		}
		context.riskTolerance = value as (typeof RISK_LEVELS)[number];
	}

	return { ok: true, context };
};

/**
 * Main Worker fetch handler
 *
 * Handles API routes and WebSocket upgrade requests for workflow management:
 * - POST /api/workflow/start - Create new workflow instance
 * - GET /api/workflow/status/:id - Get workflow status
 * - POST /api/workflow/event/:id - Send events to workflow
 * - GET /ws - WebSocket connection for real-time updates
 */
export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);

		// API: Start a new workflow instance
		if (url.pathname === "/api/workflow/start" && request.method === "POST") {
			const parsed = await readPlanningContext(request);
			if (!parsed.ok) {
				return Response.json(
					{
						error: parsed.error,
						field: parsed.field,
						reason: parsed.reason,
					},
					{ status: parsed.status },
				);
			}

			try {
				const instance = await env.MY_WORKFLOW.create({
					params: {
						// Set on the server only; never taken from the client.
						timestamp: Date.now(),
						...parsed.context,
					},
				});

				return Response.json({
					instanceId: instance.id,
					message: "Workflow started successfully",
				});
			} catch {
				return Response.json(
					{ error: "Failed to start workflow" },
					{ status: 500 },
				);
			}
		}

		// API: Get workflow status
		if (url.pathname.startsWith("/api/workflow/status/")) {
			const instanceId = url.pathname.split("/").pop();
			if (!instanceId) {
				return Response.json(
					{ error: "Instance ID required" },
					{ status: 400 },
				);
			}

			try {
				const instance = await env.MY_WORKFLOW.get(instanceId);
				const status = await instance.status();
				return Response.json(status);
			} catch {
				return Response.json(
					{ error: "Failed to get workflow status" },
					{ status: 500 },
				);
			}
		}

		// API: Send event to workflow instance
		if (
			url.pathname.startsWith("/api/workflow/event/") &&
			request.method === "POST"
		) {
			const instanceId = url.pathname.split("/").pop();
			if (!instanceId) {
				return Response.json(
					{ error: "Instance ID required" },
					{ status: 400 },
				);
			}

			try {
				const body = (await request.json()) as {
					approved: boolean;
					comment?: string;
				};
				const instance = await env.MY_WORKFLOW.get(instanceId);

				await instance.sendEvent({
					type: "user-approval",
					payload: body,
				});

				return Response.json({
					success: true,
					message: "Event sent successfully",
				});
			} catch {
				return Response.json(
					{ error: "Failed to send event" },
					{ status: 500 },
				);
			}
		}

		// WebSocket: Connect to workflow status updates
		if (url.pathname === "/ws") {
			const instanceId = url.searchParams.get("instanceId");
			if (!instanceId) {
				return new Response("instanceId query parameter required", {
					status: 400,
				});
			}

			const upgradeHeader = request.headers.get("Upgrade");
			if (upgradeHeader !== "websocket") {
				return new Response("Expected Upgrade: websocket", { status: 426 });
			}

			try {
				const doId = env.WORKFLOW_STATUS.idFromName(instanceId);
				const stub = env.WORKFLOW_STATUS.get(doId);
				return stub.fetch(request);
			} catch {
				return new Response("Failed to establish WebSocket connection", {
					status: 500,
				});
			}
		}

		return Response.json({ error: "Not Found" }, { status: 404 });
	},
} satisfies ExportedHandler<Env>;
