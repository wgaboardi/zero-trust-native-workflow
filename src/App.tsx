import { useState, useEffect } from "react";
import { WorkflowDiagram } from "./components/WorkflowDiagram";
import { CodeDisplay } from "./components/CodeDisplay";
import { BackgroundDots } from "./components/BackgroundDots";
import { ChatPanel } from "./components/ChatPanel";
import { ReportView } from "./components/ReportView";
import { useWorkflowWebSocket } from "./hooks/useWorkflowWebSocket";
import { WORKFLOW_STEPS } from "./types";
import type { ChatUpdate } from "./types";

const INSTANCE_STORAGE_KEY = "workflow-instance-id";
const CHAT_STORAGE_KEY = "workflow-chat-session";

const inputClassName =
	"w-full rounded-lg bg-white/70 dark:bg-neutral-900/70 ring-1 ring-black/5 dark:ring-white/10 px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-blue-400/40";

const labelClassName =
	"flex flex-col gap-1 text-xs font-medium text-neutral-600 dark:text-neutral-400";

type FieldState = { value: string; unconfirmed: boolean };

interface SharedTextField {
	key: string;
	label: string;
	multiline: boolean;
}

interface SharedEnumField {
	key: string;
	label: string;
	options: Array<{ value: string; label: string }>;
}

const SHARED_TEXT_FIELDS: SharedTextField[] = [
	{ key: "objective", label: "Objective", multiline: true },
	{ key: "scope", label: "Scope", multiline: true },
	{ key: "identityProvider", label: "Identity provider", multiline: false },
	{ key: "proposedTimeline", label: "Proposed timeline", multiline: false },
	{ key: "successCriteria", label: "Success criteria", multiline: true },
	{ key: "constraints", label: "Additional constraints", multiline: true },
];

const COVERAGE_OPTIONS = [
	{ value: "", label: "Not specified" },
	{ value: "none", label: "None" },
	{ value: "partial", label: "Partial" },
	{ value: "all", label: "All" },
	{ value: "varies", label: "Varies by application" },
];

const AVAILABILITY_OPTIONS = [
	{ value: "", label: "Not specified" },
	{ value: "available", label: "Available" },
	{ value: "planned", label: "Planned" },
	{ value: "not_available", label: "Not available" },
];

const SSO_OPTIONS = [
	{ value: "", label: "Not specified" },
	{ value: "sso", label: "SSO supported" },
	{ value: "partial", label: "Partial SSO" },
	{ value: "none", label: "No SSO" },
];

const ACCESS_METHOD_OPTIONS = [
	{ value: "", label: "Not specified" },
	{ value: "sso", label: "Direct SSO" },
	{ value: "proxy", label: "Access proxy" },
	{ value: "agent", label: "Device agent" },
	{ value: "other", label: "Other" },
];

const COMPATIBILITY_OPTIONS = [
	{ value: "", label: "Not specified" },
	{ value: "compatible", label: "Compatible" },
	{ value: "requires_remediation", label: "Requires remediation" },
	{ value: "incompatible", label: "Incompatible" },
];

const SHARED_ENUM_FIELDS: SharedEnumField[] = [
	{ key: "mfaCoverage", label: "MFA coverage", options: COVERAGE_OPTIONS },
	{
		key: "deviceComplianceCoverage",
		label: "Device compliance coverage",
		options: COVERAGE_OPTIONS,
	},
	{
		key: "isolatedTestEnvironment",
		label: "Isolated test environment",
		options: AVAILABILITY_OPTIONS,
	},
	{
		key: "syntheticIdentitiesAndData",
		label: "Synthetic identities and data",
		options: AVAILABILITY_OPTIONS,
	},
];

interface ProfileFieldDefinition {
	key: string;
	label: string;
	options?: Array<{ value: string; label: string }>;
}

const PROFILE_FIELDS: ProfileFieldDefinition[] = [
	{ key: "pilotUserGroups", label: "Pilot user groups" },
	{ key: "authenticationMethods", label: "Current authentication methods" },
	{ key: "ssoSupport", label: "SSO support", options: SSO_OPTIONS },
	{
		key: "proposedAccessMethod",
		label: "Proposed access method",
		options: ACCESS_METHOD_OPTIONS,
	},
	{
		key: "compatibility",
		label: "Compatibility with the proposed access method",
		options: COMPATIBILITY_OPTIONS,
	},
	{ key: "networkAccessPaths", label: "Network access paths" },
	{ key: "networkRestrictions", label: "Network restrictions" },
	{ key: "owner", label: "Application owner" },
];

interface ApplicationCardState {
	id: string;
	name: string;
	fields: Record<string, FieldState>;
}

const emptyField = (): FieldState => ({ value: "", unconfirmed: false });

/**
 * The form encodes the tri-state as (value, unconfirmed):
 * - unknown      -> blank value, omitted from the request, reported as unknown
 * - reported     -> filled value, unconfirmed false
 * - unconfirmed  -> filled value, unconfirmed true
 */
const reportedField = (value: string): FieldState => ({
	value,
	unconfirmed: false,
});

const unconfirmedField = (value: string): FieldState => ({
	value,
	unconfirmed: true,
});

const createCard = (): ApplicationCardState => ({
	id: crypto.randomUUID(),
	name: "",
	fields: Object.fromEntries(PROFILE_FIELDS.map((field) => [field.key, emptyField()])),
});

interface SampleApplication {
	name: string;
	fields: Record<string, FieldState>;
}

interface SampleScenario {
	orgName: string;
	teamSize: string;
	riskTolerance: "low" | "medium" | "high";
	shared: Record<string, FieldState>;
	applications: SampleApplication[];
}

/**
 * Fictional demonstration data. Every value here is invented for the demo; the
 * names, organizations, and people are not real. Loading it only fills the form:
 * it never starts a Workflow, sends a chat message, calls Workers AI, or records
 * an approval.
 *
 * Unknown facts are left blank rather than guessed. In particular, no SSO
 * support is not treated as incompatibility: Legacy Reporting has
 * `ssoSupport: "none"` and `compatibility` unknown.
 */
const SAMPLE_SCENARIO: SampleScenario = {
	orgName: "Northbridge Demo Organization",
	teamSize: "30",
	riskTolerance: "low",
	shared: {
		objective: reportedField(
			"Evaluate a phased Zero Trust pilot for three applications using synthetic data and isolated test environments.",
		),
		scope: reportedField(
			"Employee Portal: 15 HR volunteers. Finance Operations: 10 Finance volunteers. Legacy Reporting: 5 IT analysts. Staging only.",
		),
		identityProvider: unconfirmedField(
			"Example corporate IdP; application federation compatibility requires validation.",
		),
		mfaCoverage: reportedField("partial"),
		deviceComplianceCoverage: reportedField("partial"),
		isolatedTestEnvironment: reportedField("available"),
		syntheticIdentitiesAndData: reportedField("available"),
		proposedTimeline: unconfirmedField(
			"Proposed six-week pilot covering discovery, setup, testing, validation, and findings handover. Dates require approval.",
		),
		successCriteria: reportedField(
			"Evidence shows permitted access allowed, prohibited access denied, reviewable policy logs, and documented gaps and rollback results.",
		),
		constraints: reportedField(
			"Fictional data only. No production changes. No real customer records. Expansion requires verified prerequisites and separate authorization.",
		),
	},
	applications: [
		{
			name: "Employee Portal",
			fields: {
				pilotUserGroups: reportedField(
					"15 HR volunteers using managed test devices.",
				),
				authenticationMethods: reportedField(
					"Staging login through the example IdP using OIDC.",
				),
				ssoSupport: reportedField("sso"),
				proposedAccessMethod: reportedField("sso"),
				compatibility: unconfirmedField("compatible"),
				networkAccessPaths: reportedField(
					"HTTPS to an isolated staging endpoint through the proposed access gateway.",
				),
				networkRestrictions: reportedField(
					"Approved pilot identities and managed test devices only; block direct backend access.",
				),
				owner: reportedField("Emma Carter — HR Applications Lead (fictional)."),
			},
		},
		{
			name: "Finance Operations",
			fields: {
				pilotUserGroups: reportedField(
					"10 Finance volunteers with separate requester and approver test roles.",
				),
				authenticationMethods: reportedField(
					"Local staging accounts; SAML integration is proposed but not validated.",
				),
				// Unknown: no SSO support reported for this application.
				ssoSupport: emptyField(),
				proposedAccessMethod: reportedField("sso"),
				// Unknown: compatibility not reported.
				compatibility: emptyField(),
				networkAccessPaths: reportedField(
					"Private HTTPS staging application, currently reached through a test VPN.",
				),
				networkRestrictions: reportedField(
					"Finance pilot group only; enforce role separation and deny non-pilot identities.",
				),
				owner: reportedField(
					"Daniel Brooks — Finance Systems Lead (fictional).",
				),
			},
		},
		{
			name: "Legacy Reporting",
			fields: {
				pilotUserGroups: reportedField(
					"5 IT reporting analysts using synthetic read-only reports.",
				),
				authenticationMethods: reportedField(
					"Local application accounts; no native SAML or OIDC integration reported.",
				),
				ssoSupport: reportedField("none"),
				// "Access proxy" is an existing option in ACCESS_METHOD_OPTIONS.
				proposedAccessMethod: reportedField("proxy"),
				// Unknown: no SSO does not imply incompatibility.
				compatibility: emptyField(),
				networkAccessPaths: reportedField(
					"Private HTTPS test instance reachable only from the isolated test network.",
				),
				networkRestrictions: reportedField(
					"IT analyst pilot group only; read-only test accounts; no production connectivity.",
				),
				owner: reportedField(
					"Sofia Bennett — Reporting Platforms Lead (fictional).",
				),
			},
		},
	],
};

interface FieldControlProps {
	label: string;
	state: FieldState;
	onValueChange: (value: string) => void;
	onUnconfirmedChange: (unconfirmed: boolean) => void;
	options?: Array<{ value: string; label: string }>;
	multiline?: boolean;
}

function FieldControl({
	label,
	state,
	onValueChange,
	onUnconfirmedChange,
	options,
	multiline,
}: FieldControlProps) {
	return (
		<div className="flex flex-col gap-1">
			<label className={labelClassName}>
				{label}
				{options ? (
					<select
						value={state.value}
						onChange={(event) => onValueChange(event.target.value)}
						className={inputClassName}
					>
						{options.map((option) => (
							<option key={option.value} value={option.value}>
								{option.label}
							</option>
						))}
					</select>
				) : multiline ? (
					<textarea
						rows={2}
						value={state.value}
						onChange={(event) => onValueChange(event.target.value)}
						placeholder="Optional"
						className={inputClassName}
					/>
				) : (
					<input
						type="text"
						value={state.value}
						onChange={(event) => onValueChange(event.target.value)}
						placeholder="Optional"
						className={inputClassName}
					/>
				)}
			</label>

			{state.value.trim() !== "" ? (
				<label className="flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
					<input
						type="checkbox"
						checked={state.unconfirmed}
						onChange={(event) => onUnconfirmedChange(event.target.checked)}
						className="h-3 w-3 rounded border-neutral-300 dark:border-neutral-600"
					/>
					Unconfirmed
				</label>
			) : null}
		</div>
	);
}

function App() {
	// Restored after a refresh so the WebSocket can reconnect to the same
	// instance and the Durable Object can replay progress, draft and decision.
	const [instanceId, setInstanceId] = useState<string | null>(() => {
		try {
			return window.sessionStorage.getItem(INSTANCE_STORAGE_KEY);
		} catch {
			return null;
		}
	});
	const [chatSessionId] = useState<string>(() => {
		try {
			const existing = window.sessionStorage.getItem(CHAT_STORAGE_KEY);
			if (existing) {
				return existing;
			}
			const created = crypto.randomUUID().replace(/-/g, "");
			window.sessionStorage.setItem(CHAT_STORAGE_KEY, created);
			return created;
		} catch {
			return crypto.randomUUID().replace(/-/g, "");
		}
	});

	const [isStarting, setIsStarting] = useState(false);
	const [orgName, setOrgName] = useState("");
	const [teamSize, setTeamSize] = useState("");
	const [riskTolerance, setRiskTolerance] = useState("");
	const [shared, setShared] = useState<Record<string, FieldState>>({});
	const [applications, setApplications] = useState<ApplicationCardState[]>([]);
	const [formError, setFormError] = useState<string | null>(null);
	const workflowState = useWorkflowWebSocket(instanceId);

	useEffect(() => {
		try {
			if (instanceId) {
				window.sessionStorage.setItem(INSTANCE_STORAGE_KEY, instanceId);
			} else {
				window.sessionStorage.removeItem(INSTANCE_STORAGE_KEY);
			}
		} catch {
			// Storage unavailable; the page still works for this load.
		}
	}, [instanceId]);

	useEffect(() => {
		if (
			workflowState.workflowStatus === "running" &&
			workflowState.currentStep
		) {
			setIsStarting(false);
		}
	}, [workflowState.workflowStatus, workflowState.currentStep]);

	const readSharedField = (key: string): FieldState =>
		shared[key] ?? emptyField();

	const updateSharedField = (key: string, next: FieldState) => {
		setShared((current) => ({ ...current, [key]: next }));
	};

	const updateApplicationName = (id: string, name: string) => {
		setApplications((current) =>
			current.map((card) => (card.id === id ? { ...card, name } : card)),
		);
	};

	const updateApplicationField = (
		id: string,
		key: string,
		next: FieldState,
	) => {
		setApplications((current) =>
			current.map((card) =>
				card.id === id
					? { ...card, fields: { ...card.fields, [key]: next } }
					: card,
			),
		);
	};

	const removeApplication = (id: string) => {
		setApplications((current) => current.filter((card) => card.id !== id));
	};

	const applyChatUpdates = (updates: ChatUpdate[]) => {
		for (const update of updates) {
			const next: FieldState = {
				value: update.value,
				unconfirmed: update.unconfirmed,
			};
			if (update.field === "orgName") {
				setOrgName(update.value);
			} else if (update.field === "teamSize") {
				setTeamSize(update.value);
			} else if (update.field === "riskTolerance") {
				setRiskTolerance(update.value);
			} else {
				updateSharedField(update.field, next);
			}
		}
	};

	// An analysis is active from the moment Start is pressed until the Workflow
	// reports every step complete, which includes the approval gate.
	const isAnalysisActive =
		isStarting || workflowState.workflowStatus === "running";

	// True when the form holds anything the user typed or loaded, so replacing it
	// needs confirmation. Blank fields are unknown, not user data.
	const hasUserData =
		orgName.trim() !== "" ||
		teamSize.trim() !== "" ||
		riskTolerance !== "" ||
		Object.values(shared).some((entry) => entry.value.trim() !== "") ||
		applications.some(
			(card) =>
				card.name.trim() !== "" ||
				Object.values(card.fields).some(
					(entry) => entry.value.trim() !== "",
				),
		);

	/**
	 * Fills the form with the fictional sample scenario. This is a local state
	 * change only: no request is sent, no Workflow is started, no chat message is
	 * posted, no AI call is made, and no approval is recorded.
	 */
	const loadSampleData = () => {
		if (hasUserData) {
			const confirmed = window.confirm(
				"Replace the data currently in the form with the fictional sample scenario? This cannot be undone.",
			);
			if (!confirmed) {
				return;
			}
		}

		// Copies, not the shared constant, so editing a field cannot mutate the
		// sample scenario for the next load.
		const nextShared: Record<string, FieldState> = {};
		for (const [key, entry] of Object.entries(SAMPLE_SCENARIO.shared)) {
			nextShared[key] = { ...entry };
		}

		setOrgName(SAMPLE_SCENARIO.orgName);
		setTeamSize(SAMPLE_SCENARIO.teamSize);
		setRiskTolerance(SAMPLE_SCENARIO.riskTolerance);
		setShared(nextShared);
		setApplications(
			SAMPLE_SCENARIO.applications.map((application) => {
				const fields: Record<string, FieldState> = {};
				for (const field of PROFILE_FIELDS) {
					const entry = application.fields[field.key];
					fields[field.key] = entry ? { ...entry } : emptyField();
				}
				return {
					id: crypto.randomUUID(),
					name: application.name,
					fields,
				};
			}),
		);
		setFormError(null);
	};

	const buildSnapshot = () => {
		const sharedSnapshot: Record<string, FieldState> = {};
		for (const [key, entry] of Object.entries(shared)) {
			if (entry.value.trim() !== "") {
				sharedSnapshot[key] = entry;
			}
		}
		return {
			orgName: orgName.trim() || null,
			teamSize: teamSize.trim() || null,
			riskTolerance: riskTolerance || null,
			shared: sharedSnapshot,
			applications: applications
				.filter((card) => card.name.trim() !== "")
				.map((card) => ({ name: card.name.trim() })),
		};
	};

	const handleStartWorkflow = async () => {
		setIsStarting(true);
		setFormError(null);

		const body: {
			orgName?: string;
			teamSize?: number;
			apps?: string[];
			riskTolerance?: "low" | "medium" | "high";
			shared?: Record<string, { value: string; unconfirmed: boolean }>;
			applicationProfiles?: Array<{
				name: string;
				fields: Record<string, { value: string; unconfirmed: boolean }>;
			}>;
		} = {};

		const trimmedOrgName = orgName.trim();
		if (trimmedOrgName !== "") {
			body.orgName = trimmedOrgName;
		}

		const trimmedTeamSize = teamSize.trim();
		if (trimmedTeamSize !== "") {
			const parsedTeamSize = Number(trimmedTeamSize);
			if (!Number.isInteger(parsedTeamSize)) {
				setFormError("Team size must be a whole number.");
				setIsStarting(false);
				return;
			}
			body.teamSize = parsedTeamSize;
		}

		if (riskTolerance !== "") {
			body.riskTolerance = riskTolerance as "low" | "medium" | "high";
		}

		// Applications are derived from the cards, so renaming or removing a card
		// moves its profile with it and can never orphan a profile.
		const named = applications.filter((card) => card.name.trim() !== "");
		const seen = new Set<string>();
		for (const card of named) {
			const key = card.name.trim().toLowerCase();
			if (seen.has(key)) {
				setFormError(
					`Two applications are named "${card.name.trim()}". Give each a unique name.`,
				);
				setIsStarting(false);
				return;
			}
			seen.add(key);
		}

		if (named.length > 0) {
			body.apps = named.map((card) => card.name.trim());

			const profiles = named
				.map((card) => {
					const fields: Record<string, { value: string; unconfirmed: boolean }> =
						{};
					for (const [key, entry] of Object.entries(card.fields)) {
						const value = entry.value.trim();
						if (value === "") {
							continue;
						}
						fields[key] = { value, unconfirmed: entry.unconfirmed };
					}
					return { name: card.name.trim(), fields };
				})
				.filter((profile) => Object.keys(profile.fields).length > 0);

			if (profiles.length > 0) {
				body.applicationProfiles = profiles;
			}
		}

		const sharedPayload: Record<
			string,
			{ value: string; unconfirmed: boolean }
		> = {};
		for (const [key, entry] of Object.entries(shared)) {
			const value = entry.value.trim();
			if (value === "") {
				continue;
			}
			sharedPayload[key] = { value, unconfirmed: entry.unconfirmed };
		}
		if (Object.keys(sharedPayload).length > 0) {
			body.shared = sharedPayload;
		}

		try {
			const response = await fetch("/api/workflow/start", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});

			if (!response.ok) {
				const failure = (await response.json().catch(() => null)) as {
					reason?: unknown;
				} | null;
				setFormError(
					failure && typeof failure.reason === "string"
						? failure.reason
						: "Failed to start workflow. Please try again.",
				);
				setIsStarting(false);
				return;
			}

			const data = await response.json();
			setInstanceId(data.instanceId);
		} catch {
			setFormError("Failed to start workflow. Please try again.");
			setIsStarting(false);
		}
	};

	const startNewAnalysis = () => {
		setInstanceId(null);
		setIsStarting(false);
		setFormError(null);
		window.scrollTo({ top: 0, behavior: "smooth" });
	};

	const showReport =
		workflowState.draft !== null && workflowState.approval !== null;

	return (
		<div className="min-h-screen bg-neutral-50/30 dark:bg-neutral-950 flex flex-col relative">
			{/* Background dots across entire page */}
			<div className="absolute inset-0 text-neutral-200/50 dark:text-neutral-700/40 overflow-hidden print:hidden">
				<BackgroundDots />
			</div>

			{/* Minimal Integrated Header */}
			<header className="px-6 pt-6 pb-4 relative z-10 print:hidden">
				<div className="flex items-center justify-between">
					<div className="flex items-center gap-3">
						<svg
							role="img"
							viewBox="0 0 460 271.2"
							aria-hidden="true"
							className="h-5 w-auto opacity-90"
						>
							<path
								fill="#FBAD41"
								d="M328.6,125.6c-0.8,0-1.5,0.6-1.8,1.4l-4.8,16.7c-2.1,7.2-1.3,13.8,2.2,18.7c3.2,4.5,8.6,7.1,15.1,7.4l26.2,1.6c0.8,0,1.5,0.4,1.9,1c0.4,0.6,0.5,1.5,0.3,2.2c-0.4,1.2-1.6,2.1-2.9,2.2l-27.3,1.6c-14.8,0.7-30.7,12.6-36.3,27.2l-2,5.1c-0.4,1,0.3,2,1.4,2h93.8c1.1,0,2.1-0.7,2.4-1.8c1.6-5.8,2.5-11.9,2.5-18.2c0-37-30.2-67.2-67.3-67.2C330.9,125.5,329.7,125.5,328.6,125.6z"
							/>
							<path
								fill="#F6821F"
								d="M292.8,204.4c2.1-7.2,1.3-13.8-2.2-18.7c-3.2-4.5-8.6-7.1-15.1-7.4l-123.1-1.6c-0.8,0-1.5-0.4-1.9-1s-0.5-1.4-0.3-2.2c0.4-1.2,1.6-2.1,2.9-2.2l124.2-1.6c14.7-0.7,30.7-12.6,36.3-27.2l7.1-18.5c0.3-0.8,0.4-1.6,0.2-2.4c-8-36.2-40.3-63.2-78.9-63.2c-35.6,0-65.8,23-76.6,54.9c-7-5.2-15.9-8-25.5-7.1c-17.1,1.7-30.8,15.4-32.5,32.5c-0.4,4.4-0.1,8.7,0.9,12.7c-27.9,0.8-50.2,23.6-50.2,51.7c0,2.5,0.2,5,0.5,7.5c0.2,1.2,1.2,2.1,2.4,2.1h227.2c1.3,0,2.5-0.9,2.9-2.2L292.8,204.4z"
							/>
						</svg>
						<div className="w-px h-4 bg-neutral-300/50 dark:bg-neutral-600/50" />
						<h1 className="text-sm font-medium text-neutral-600 dark:text-neutral-400">
							Zero Trust Rollout Planner
						</h1>
					</div>

					<a
						href="https://developers.cloudflare.com/workflows"
						target="_blank"
						rel="noopener noreferrer"
						className="text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200 transition-colors"
					>
						Documentation →
					</a>
				</div>
			</header>

			{/* Planning context - optional inputs sent to the Workflow */}
			<section className="px-6 pb-4 relative z-10 print:hidden">
				<div className="mx-auto max-w-3xl backdrop-blur-xl bg-white/60 dark:bg-neutral-900/60 ring-1 ring-black/5 dark:ring-white/10 rounded-xl p-4 flex flex-col gap-3">
					<div className="flex flex-wrap items-start justify-between gap-2">
						<div className="flex flex-col gap-0.5">
							<h2 className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
								Planning context
							</h2>
							<p className="text-xs text-neutral-500 dark:text-neutral-400">
								All fields are optional. Blank fields are omitted from the
								request and reported as unknowns by the workflow.
							</p>
						</div>

						<div className="flex flex-col items-end gap-0.5">
							<button
								type="button"
								onClick={loadSampleData}
								disabled={isAnalysisActive}
								title={
									isAnalysisActive
										? "Sample data cannot be loaded while an analysis is running."
										: "Fill the form with fictional demonstration data"
								}
								className="rounded-lg px-3 py-1.5 text-xs font-medium text-neutral-700 ring-1 ring-black/10 hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-50 dark:text-neutral-300 dark:ring-white/10 dark:hover:bg-white/5"
							>
								Load sample data
							</button>
							<span className="text-[11px] text-neutral-500 dark:text-neutral-400">
								Fictional demonstration data
							</span>
						</div>
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
						<label className={labelClassName}>
							Organization name
							<input
								type="text"
								value={orgName}
								onChange={(event) => setOrgName(event.target.value)}
								placeholder="Optional"
								className={inputClassName}
							/>
						</label>

						<label className={labelClassName}>
							Team size
							<input
								type="text"
								inputMode="numeric"
								value={teamSize}
								onChange={(event) => setTeamSize(event.target.value)}
								placeholder="Optional"
								className={inputClassName}
							/>
						</label>
					</div>

					<label className={labelClassName}>
						Risk tolerance
						<select
							value={riskTolerance}
							onChange={(event) => setRiskTolerance(event.target.value)}
							className={inputClassName}
						>
							<option value="">Not specified</option>
							<option value="low">Low</option>
							<option value="medium">Medium</option>
							<option value="high">High</option>
						</select>
					</label>

					{formError ? (
						<p role="alert" className="text-xs text-red-600 dark:text-red-400">
							{formError}
						</p>
					) : null}
				</div>
			</section>

			{/* Shared pilot context - optional, tri-state per field */}
			<section className="px-6 pb-4 relative z-10 print:hidden">
				<div className="mx-auto max-w-3xl backdrop-blur-xl bg-white/60 dark:bg-neutral-900/60 ring-1 ring-black/5 dark:ring-white/10 rounded-xl p-4 flex flex-col gap-3">
					<div className="flex flex-col gap-0.5">
						<h2 className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
							Shared pilot context
						</h2>
						<p className="text-xs text-neutral-500 dark:text-neutral-400">
							Optional. A blank field is unknown. A filled field is
							user-reported and unverified. Tick Unconfirmed when a value is
							reported but not yet confirmed.
						</p>
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
						{SHARED_TEXT_FIELDS.map((field) => (
							<FieldControl
								key={field.key}
								label={field.label}
								state={readSharedField(field.key)}
								multiline={field.multiline}
								onValueChange={(value) =>
									updateSharedField(field.key, {
										...readSharedField(field.key),
										value,
									})
								}
								onUnconfirmedChange={(unconfirmed) =>
									updateSharedField(field.key, {
										...readSharedField(field.key),
										unconfirmed,
									})
								}
							/>
						))}
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
						{SHARED_ENUM_FIELDS.map((field) => (
							<FieldControl
								key={field.key}
								label={field.label}
								state={readSharedField(field.key)}
								options={field.options}
								onValueChange={(value) =>
									updateSharedField(field.key, {
										...readSharedField(field.key),
										value,
									})
								}
								onUnconfirmedChange={(unconfirmed) =>
									updateSharedField(field.key, {
										...readSharedField(field.key),
										unconfirmed,
									})
								}
							/>
						))}
					</div>
				</div>
			</section>

			{/* Application profiles - one card per application */}
			<section className="px-6 pb-4 relative z-10 print:hidden">
				<div className="mx-auto max-w-3xl backdrop-blur-xl bg-white/60 dark:bg-neutral-900/60 ring-1 ring-black/5 dark:ring-white/10 rounded-xl p-4 flex flex-col gap-3">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div className="flex flex-col gap-0.5">
							<h2 className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
								Applications
							</h2>
							<p className="text-xs text-neutral-500 dark:text-neutral-400">
								Each card is one application and its profile. Renaming or
								removing a card moves its facts with it.
							</p>
						</div>
						<button
							onClick={() =>
								setApplications((current) => [...current, createCard()])
							}
							className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-700 dark:bg-neutral-700"
						>
							Add application
						</button>
					</div>

					{applications.length === 0 ? (
						<p className="text-xs text-neutral-500 dark:text-neutral-400">
							No applications added.
						</p>
					) : (
						applications.map((card) => (
							<div
								key={card.id}
								className="flex flex-col gap-2 rounded-lg bg-black/[0.02] p-3 dark:bg-white/[0.03]"
							>
								<div className="flex items-end gap-2">
									<label className={`${labelClassName} flex-1`}>
										Application name
										<input
											type="text"
											value={card.name}
											onChange={(event) =>
												updateApplicationName(card.id, event.target.value)
											}
											placeholder="Required"
											className={inputClassName}
										/>
									</label>
									<button
										onClick={() => removeApplication(card.id)}
										className="rounded-lg px-3 py-2 text-xs font-medium text-neutral-600 ring-1 ring-black/10 hover:bg-black/5 dark:text-neutral-300 dark:ring-white/10 dark:hover:bg-white/5"
									>
										Remove
									</button>
								</div>

								<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
									{PROFILE_FIELDS.map((field) => (
										<FieldControl
											key={field.key}
											label={field.label}
											state={card.fields[field.key] ?? emptyField()}
											options={field.options}
											onValueChange={(value) =>
												updateApplicationField(card.id, field.key, {
													...(card.fields[field.key] ?? emptyField()),
													value,
												})
											}
											onUnconfirmedChange={(unconfirmed) =>
												updateApplicationField(card.id, field.key, {
													...(card.fields[field.key] ?? emptyField()),
													unconfirmed,
												})
											}
										/>
									))}
								</div>
							</div>
						))
					)}
				</div>
			</section>

			{/* Chat - advisory only, never writes to the confirmed snapshot */}
			<ChatPanel
				sessionId={chatSessionId}
				snapshot={buildSnapshot()}
				onApply={applyChatUpdates}
			/>

			{/* Completed report - stays visible after the decision and a refresh */}
			{showReport && workflowState.draft ? (
				<ReportView
					draft={workflowState.draft}
					approval={workflowState.approval}
					onStartNew={startNewAnalysis}
				/>
			) : null}

			{/* Main content - unified canvas */}
			<main className="flex-1 flex flex-col lg:flex-row overflow-hidden relative z-10 print:hidden">
				{/* Left side - Code (responsive width) */}
				<div className="w-full lg:w-[60%] overflow-hidden px-6 pb-6">
					<CodeDisplay
						currentStep={workflowState.currentStep}
						workflowStatus={workflowState.workflowStatus}
						onStartWorkflow={handleStartWorkflow}
						isStarting={isStarting}
					/>
				</div>

				{/* Right side - Diagram (responsive width) */}
				<div className="flex-1 overflow-hidden px-6 lg:pl-8 lg:pr-6 pb-6">
					<WorkflowDiagram
						steps={WORKFLOW_STEPS}
						stepStatuses={workflowState.stepStatuses}
						currentStep={workflowState.currentStep}
						instanceId={instanceId}
						workflowStatus={workflowState.workflowStatus}
						onStartWorkflow={handleStartWorkflow}
						isStarting={isStarting}
						draft={workflowState.draft}
					/>
				</div>
			</main>
		</div>
	);
}

export default App;
