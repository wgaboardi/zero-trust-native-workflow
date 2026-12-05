import { DurableObject } from "cloudflare:workers";

/**
 * Stored shapes are deliberately structural rather than imported from src/,
 * so the Worker bundle never depends on browser types.
 */

type StoredReportedField = {
	status: "unknown" | "reported" | "unconfirmed";
	value?: string;
};

type StoredGapEntry = {
	fact: string;
	label: string;
	status: "unknown" | "unconfirmed";
	value: string | null;
};

type StoredApplicationGap = {
	app: string;
	unknown: StoredGapEntry[];
	unconfirmed: StoredGapEntry[];
	reported: Array<{ fact: string; label: string; value: string }>;
};

type StoredApplicationProfile = {
	name: string;
	pilotUserGroups: StoredReportedField;
	authenticationMethods: StoredReportedField;
	ssoSupport: StoredReportedField;
	proposedAccessMethod: StoredReportedField;
	compatibility: StoredReportedField;
	networkAccessPaths: StoredReportedField;
	networkRestrictions: StoredReportedField;
	owner: StoredReportedField;
};


type StoredDraft = {
	suppliedFacts: {
		orgName: string | null;
		teamSize: number | null;
		apps: string[] | null;
		riskTolerance: "low" | "medium" | "high" | null;
		shared?: Record<string, StoredReportedField>;
		applicationProfiles?: StoredApplicationProfile[];
	};
	gapAssessment?: {
		unknown: StoredGapEntry[];
		unconfirmed: StoredGapEntry[];
		reported: Array<{ fact: string; label: string; value: string }>;
		requiredIds: string[];
	};
	applicationGaps?: StoredApplicationGap[];
	appStatus: Array<{
		app: string;
		productionExpansion: "unresolved" | "deferred";
		basis: string;
	}>;
	decisions: Array<{
		rule: string;
		applies: boolean;
		basis: string;
		outcome: string;
	}>;
	constraints: string[];
	summary: string;
	phases: Array<{
		title: string;
		goal: string;
		activities: string[];
		dependencies: string[];
		risks: string[];
		acceptanceCriteria: string[];
	}>;
	gaps: Array<{
		fact: string;
		label: string;
		status?: "unknown" | "unconfirmed";
		value?: string | null;
		note: string;
	}>;
	deferred: Array<{
		app: string;
		scope: "production_expansion";
		reason: string;
	}>;
	draftId: string;
	model: string;
	scope: "demo-only";
	authorizesProductionChanges: false;
};

type StoredApproval = {
	decision: "approved" | "rejected" | "invalid";
	approved: boolean | null;
	comment: string | null;
	draftId: string | null;
	reason: string | null;
	scope: "demo-only";
	authorizesProductionChanges: false;
	note: string;
	recordedAt: number;
};

/**
 * WorkflowStatusDO - Durable Object for managing workflow state and WebSocket connections
 *
 * Responsibilities:
 * - Accept and manage WebSocket connections using hibernation API
 * - Track step statuses for a workflow instance
 * - Persist and broadcast the generated draft
 * - Persist and broadcast the recorded review decision
 * - Provide RPC methods for the workflow to update state
 */
export class WorkflowStatusDO extends DurableObject {
	private stepStatuses: Map<string, string>;
	private currentStep: string | null;
	private workflowStatus: "running" | "completed" | "error";
	private draft: StoredDraft | null;
	private draftId: string | null;
	private approval: StoredApproval | null;

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);

		this.stepStatuses = new Map();
		this.currentStep = null;
		this.workflowStatus = "running";
		this.draft = null;
		this.draftId = null;
		this.approval = null;

		// Load state from durable storage to survive hibernation/eviction
		ctx.blockConcurrencyWhile(async () => {
			const storedStatuses =
				await ctx.storage.get<Record<string, string>>("stepStatuses");
			const storedCurrent = await ctx.storage.get<string | null>("currentStep");
			const storedWorkflowStatus = await ctx.storage.get<
				"running" | "completed" | "error"
			>("workflowStatus");
			const storedDraft = await ctx.storage.get<StoredDraft>("draft");
			const storedDraftId = await ctx.storage.get<string>("draftId");
			const storedApproval = await ctx.storage.get<StoredApproval>("approval");

			if (storedStatuses) {
				this.stepStatuses = new Map(Object.entries(storedStatuses));
			} else {
				const steps = [
					"process data",
					"wait 2 seconds",
					"generate draft",
					"publish draft",
					"wait for approval",
					"final",
				];
				steps.forEach((step) => this.stepStatuses.set(step, "pending"));
			}

			this.currentStep = storedCurrent ?? null;
			this.workflowStatus = storedWorkflowStatus ?? "running";
			this.draft = storedDraft ?? null;
			this.draftId = storedDraftId ?? null;
			this.approval = storedApproval ?? null;
		});
	}

	async fetch(request: Request): Promise<Response> {
		if (request.headers.get("Upgrade") === "websocket") {
			const pair = new WebSocketPair();
			const [client, server] = Object.values(pair);

			// Use hibernation API - acceptWebSocket allows the DO to hibernate
			this.ctx.acceptWebSocket(server);

			// Send current state immediately upon connection, draft included
			server.send(JSON.stringify(this.getStateMessage()));

			return new Response(null, { status: 101, webSocket: client });
		}

		return new Response("Expected WebSocket", { status: 400 });
	}

	/**
	 * RPC method called by the workflow to update step status.
	 * Idempotent, so it is safe to call outside step.do.
	 */
	async updateStep(stepName: string, status: string): Promise<void> {
		this.stepStatuses.set(stepName, status);

		if (status === "running" || status === "waiting") {
			this.currentStep = stepName;
		}

		if (status === "error") {
			this.workflowStatus = "error";
			this.currentStep = stepName;
		}

		const allCompleted = Array.from(this.stepStatuses.values()).every(
			(value) => value === "completed",
		);
		if (allCompleted && this.workflowStatus !== "error") {
			this.workflowStatus = "completed";
			this.currentStep = null;
		}

		await this.ctx.storage.put(
			"stepStatuses",
			Object.fromEntries(this.stepStatuses),
		);
		await this.ctx.storage.put("currentStep", this.currentStep);
		await this.ctx.storage.put("workflowStatus", this.workflowStatus);

		this.broadcast(this.getStateMessage());
	}

	/**
	 * RPC method called by the workflow to publish the generated draft.
	 * Persisted so a browser that reconnects after a refresh still receives it.
	 * Idempotent: writing the same draftId and draft twice is harmless.
	 */
	async setDraft(draftId: string, draft: StoredDraft): Promise<void> {
		this.draftId = draftId;
		this.draft = draft;

		await this.ctx.storage.put("draftId", draftId);
		await this.ctx.storage.put("draft", draft);

		this.broadcast(this.getStateMessage());
	}

	/**
	 * RPC method called by the workflow once the review decision is recorded.
	 * Persisted so the decision survives a refresh and the report stays readable.
	 */
	async setApproval(approval: StoredApproval): Promise<void> {
		this.approval = approval;

		await this.ctx.storage.put("approval", approval);

		this.broadcast(this.getStateMessage());
	}

	/**
	 * WebSocket message handler (hibernation API)
	 * Called when a client sends a message
	 */
	async webSocketMessage(ws: WebSocket, _message: string): Promise<void> {
		ws.send(JSON.stringify(this.getStateMessage()));
	}

	/**
	 * WebSocket close handler (hibernation API)
	 * Called when a client closes the connection
	 */
	async webSocketClose(
		ws: WebSocket,
		code: number,
		reason: string,
		_wasClean: boolean,
	): Promise<void> {
		ws.close(code, reason);
	}

	/**
	 * Broadcast a message to all connected WebSocket clients
	 */
	private broadcast(message: object): void {
		const sockets = this.ctx.getWebSockets();
		const json = JSON.stringify(message);

		for (const socket of sockets) {
			try {
				socket.send(json);
			} catch {
				// Ignore errors for disconnected sockets
			}
		}
	}

	/**
	 * Get the current state as a message object
	 */
	private getStateMessage(): object {
		return {
			type: "workflow_update",
			currentStep: this.currentStep,
			stepStatuses: Object.fromEntries(this.stepStatuses),
			workflowStatus: this.workflowStatus,
			draft: this.draft,
			draftId: this.draftId,
			approval: this.approval,
			timestamp: Date.now(),
		};
	}
}

/**
 * ChatSessionDO - bounded conversation memory for the planning assistant.
 *
 * One object per browser session, addressed by a client-generated session id.
 * History is capped so a long conversation cannot grow without bound, and the
 * stored transcript is the only state the chat endpoint reads.
 */
export class ChatSessionDO extends DurableObject {
	private messages: ChatMessage[];

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		this.messages = [];

		ctx.blockConcurrencyWhile(async () => {
			const stored = await ctx.storage.get<ChatMessage[]>("messages");
			this.messages = Array.isArray(stored) ? stored : [];
		});
	}

	async getHistory(): Promise<ChatMessage[]> {
		return this.messages;
	}

	async append(entries: ChatMessage[]): Promise<ChatMessage[]> {
		const next = [...this.messages, ...entries];
		this.messages = next.slice(-MAX_CHAT_MESSAGES);
		await this.ctx.storage.put("messages", this.messages);
		return this.messages;
	}

	async clear(): Promise<void> {
		this.messages = [];
		await this.ctx.storage.delete("messages");
	}
}

export type ChatMessage = {
	role: "user" | "assistant";
	content: string;
	at: number;
};

export const MAX_CHAT_MESSAGES = 40;
