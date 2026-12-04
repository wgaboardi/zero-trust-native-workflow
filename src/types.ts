/**
 * Shared TypeScript types for the Workflows starter template
 */

export type StepStatus =
	| "pending"
	| "running"
	| "waiting"
	| "completed"
	| "error";
export type WorkflowStatus = "idle" | "running" | "completed" | "error";

export interface StepDefinition {
	id: string;
	name: string;
	description: string;
	/** Unused: CodeDisplay derives highlight ranges from the source text. */
	lineRange: [number, number];
}

/**
 * Tri-state for every shared-context input. There is no fourth state and no
 * default. None of the three establishes verified readiness.
 */
export type ReportedField<T> =
	| { status: "unknown" }
	| { status: "reported"; value: T }
	| { status: "unconfirmed"; value: T };

export type CoverageLevel = "none" | "partial" | "all" | "varies";
export type Availability = "available" | "planned" | "not_available";

export interface SharedPilotContext {
	objective: ReportedField<string>;
	scope: ReportedField<string>;
	identityProvider: ReportedField<string>;
	mfaCoverage: ReportedField<CoverageLevel>;
	deviceComplianceCoverage: ReportedField<CoverageLevel>;
	isolatedTestEnvironment: ReportedField<Availability>;
	syntheticIdentitiesAndData: ReportedField<Availability>;
	proposedTimeline: ReportedField<string>;
	successCriteria: ReportedField<string>;
	constraints: ReportedField<string>;
}

export interface DraftPhase {
	title: string;
	goal: string;
	activities: string[];
	dependencies: string[];
	risks: string[];
	acceptanceCriteria: string[];
}

export interface DraftGap {
	/** Canonical identifier from the workflow catalogue. */
	fact: string;
	/** Readable label injected by the workflow, never by the model. */
	label: string;
	status: "unknown" | "unconfirmed";
	/** Present only when the fact was reported but flagged unconfirmed. */
	value: string | null;
	note: string;
}

/** Deferral is scoped to production expansion only. */
export interface DraftDeferral {
	app: string;
	scope: "production_expansion";
	reason: string;
}

export interface DraftAppStatus {
	app: string;
	productionExpansion: "unresolved" | "deferred";
	basis: string;
}

export interface DraftDecision {
	rule: string;
	applies: boolean;
	basis: string;
	outcome: string;
}

export interface GapEntry {
	fact: string;
	label: string;
	status: "unknown" | "unconfirmed";
	value: string | null;
}

export interface ReportedFact {
	fact: string;
	label: string;
	value: string;
}

export interface GapAssessment {
	unknown: GapEntry[];
	unconfirmed: GapEntry[];
	reported: ReportedFact[];
	requiredIds: string[];
}

export interface SuppliedFacts {
	orgName: string | null;
	teamSize: number | null;
	apps: string[] | null;
	riskTolerance: "low" | "medium" | "high" | null;
	/** Absent on drafts generated before the shared-context increment. */
	shared?: SharedPilotContext;
}

export interface WorkflowDraft {
	suppliedFacts: SuppliedFacts;
	/** Absent on drafts generated before the shared-context increment. */
	gapAssessment?: GapAssessment;
	appStatus: DraftAppStatus[];
	decisions: DraftDecision[];
	constraints: string[];
	summary: string;
	phases: DraftPhase[];
	gaps: DraftGap[];
	deferred: DraftDeferral[];
	draftId: string;
	model: string;
	scope: "demo-only";
	authorizesProductionChanges: false;
}

export interface WorkflowState {
	instanceId: string | null;
	currentStep: string | null;
	stepStatuses: Record<string, StepStatus>;
	workflowStatus: WorkflowStatus;
	wsConnected: boolean;
	draft: WorkflowDraft | null;
}

export interface WorkflowUpdateMessage {
	type: "workflow_update";
	currentStep: string | null;
	stepStatuses: Record<string, StepStatus>;
	workflowStatus: "running" | "completed" | "error";
	draft?: WorkflowDraft | null;
	draftId?: string | null;
	timestamp: number;
}

// Step definitions for the workflow
export const WORKFLOW_STEPS: StepDefinition[] = [
	{
		id: "process-data",
		name: "process data",
		description: "Break code into durable steps",
		lineRange: [3, 7],
	},
	{
		id: "wait-2-seconds",
		name: "wait 2 seconds",
		description: "Add time-based delays",
		lineRange: [9, 10],
	},
	{
		id: "generate-draft",
		name: "generate draft",
		description: "Draft a pilot with Workers AI",
		lineRange: [0, 0],
	},
	{
		id: "publish-draft",
		name: "publish draft",
		description: "Persist the draft for review",
		lineRange: [0, 0],
	},
	{
		id: "wait-for-approval",
		name: "wait for approval",
		description: "Pause for external events",
		lineRange: [12, 16],
	},
	{
		id: "final",
		name: "final",
		description: "Use data from previous steps",
		lineRange: [18, 22],
	},
];
