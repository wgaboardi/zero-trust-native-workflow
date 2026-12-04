/**
 * Shared TypeScript types for the Zero Trust Rollout Planner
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
 * Tri-state for every planning input. There is no fourth state and no default.
 * None of the three establishes verified readiness.
 */
export type ReportedField<T> =
	| { status: "unknown" }
	| { status: "reported"; value: T }
	| { status: "unconfirmed"; value: T };

export type CoverageLevel = "none" | "partial" | "all" | "varies";
export type Availability = "available" | "planned" | "not_available";
export type SsoSupport = "sso" | "partial" | "none";
export type ProposedAccessMethod = "sso" | "proxy" | "agent" | "other";
export type Compatibility = "compatible" | "requires_remediation" | "incompatible";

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

/**
 * SSO support and compatibility with the proposed access method are separate
 * facts. An application with no SSO can still be compatible through a proxy or
 * an agent, so `ssoSupport: "none"` never implies incompatibility.
 */
export interface ApplicationProfile {
	name: string;
	pilotUserGroups: ReportedField<string>;
	authenticationMethods: ReportedField<string>;
	ssoSupport: ReportedField<SsoSupport>;
	proposedAccessMethod: ReportedField<ProposedAccessMethod>;
	compatibility: ReportedField<Compatibility>;
	networkAccessPaths: ReportedField<string>;
	networkRestrictions: ReportedField<string>;
	owner: ReportedField<string>;
}

export type ApplicationProfileKey = Exclude<keyof ApplicationProfile, "name">;

export const APPLICATION_FACT_LABELS: Record<ApplicationProfileKey, string> = {
	pilotUserGroups: "Pilot user groups",
	authenticationMethods: "Current authentication methods",
	ssoSupport: "SSO support",
	proposedAccessMethod: "Proposed access method",
	compatibility: "Compatibility with the proposed access method",
	networkAccessPaths: "Network access paths",
	networkRestrictions: "Network restrictions",
	owner: "Application owner",
};

export interface DraftPhase {
	title: string;
	goal: string;
	activities: string[];
	dependencies: string[];
	risks: string[];
	acceptanceCriteria: string[];
}

export interface DraftGap {
	fact: string;
	label: string;
	status: "unknown" | "unconfirmed";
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

export interface ApplicationGap {
	app: string;
	unknown: GapEntry[];
	unconfirmed: GapEntry[];
	reported: ReportedFact[];
}

export interface SuppliedFacts {
	orgName: string | null;
	teamSize: number | null;
	apps: string[] | null;
	riskTolerance: "low" | "medium" | "high" | null;
	shared?: SharedPilotContext;
	applicationProfiles?: ApplicationProfile[];
}

export interface WorkflowDraft {
	suppliedFacts: SuppliedFacts;
	gapAssessment?: GapAssessment;
	applicationGaps?: ApplicationGap[];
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

export interface ApprovalRecord {
	decision: "approved" | "rejected" | "invalid";
	approved: boolean | null;
	comment: string | null;
	draftId: string | null;
	reason: string | null;
	scope: "demo-only";
	authorizesProductionChanges: false;
	note: string;
	recordedAt: number;
}

export interface WorkflowState {
	instanceId: string | null;
	currentStep: string | null;
	stepStatuses: Record<string, StepStatus>;
	workflowStatus: WorkflowStatus;
	wsConnected: boolean;
	draft: WorkflowDraft | null;
	approval: ApprovalRecord | null;
}

export interface WorkflowUpdateMessage {
	type: "workflow_update";
	currentStep: string | null;
	stepStatuses: Record<string, StepStatus>;
	workflowStatus: "running" | "completed" | "error";
	draft?: WorkflowDraft | null;
	draftId?: string | null;
	approval?: ApprovalRecord | null;
	timestamp: number;
}

export interface ChatMessage {
	role: "user" | "assistant";
	content: string;
	at: number;
}

export interface ChatUpdate {
	field: string;
	value: string;
	unconfirmed: boolean;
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
