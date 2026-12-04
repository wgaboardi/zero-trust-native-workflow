import { useState, useEffect } from "react";
import { WorkflowDiagram } from "./components/WorkflowDiagram";
import { CodeDisplay } from "./components/CodeDisplay";
import { BackgroundDots } from "./components/BackgroundDots";
import { useWorkflowWebSocket } from "./hooks/useWorkflowWebSocket";
import { WORKFLOW_STEPS } from "./types";

const INSTANCE_STORAGE_KEY = "workflow-instance-id";

const inputClassName =
	"w-full rounded-lg bg-white/70 dark:bg-neutral-900/70 ring-1 ring-black/5 dark:ring-white/10 px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-blue-400/40";

const labelClassName =
	"flex flex-col gap-1 text-xs font-medium text-neutral-600 dark:text-neutral-400";

function App() {
	// Restored after a refresh so the WebSocket can reconnect to the same
	// instance and the Durable Object can replay progress and the draft.
	const [instanceId, setInstanceId] = useState<string | null>(() => {
		try {
			return window.sessionStorage.getItem(INSTANCE_STORAGE_KEY);
		} catch {
			return null;
		}
	});
	const [isStarting, setIsStarting] = useState(false);
	const [orgName, setOrgName] = useState("");
	const [teamSize, setTeamSize] = useState("");
	const [apps, setApps] = useState("");
	const [riskTolerance, setRiskTolerance] = useState("");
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
		if (workflowState.workflowStatus === "completed") {
			const timer = setTimeout(() => {
				setInstanceId(null);
			}, 1500);
			return () => clearTimeout(timer);
		}
	}, [workflowState.workflowStatus]);

	useEffect(() => {
		if (
			workflowState.workflowStatus === "running" &&
			workflowState.currentStep
		) {
			setIsStarting(false);
		}
	}, [workflowState.workflowStatus, workflowState.currentStep]);

	const handleStartWorkflow = async () => {
		setIsStarting(true);
		setFormError(null);

		const body: {
			orgName?: string;
			teamSize?: number;
			apps?: string[];
			riskTolerance?: "low" | "medium" | "high";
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

		const appNames = apps
			.split("\n")
			.map((line) => line.trim())
			.filter((line) => line !== "");
		if (appNames.length > 0) {
			body.apps = appNames;
		}

		if (riskTolerance !== "") {
			body.riskTolerance = riskTolerance as "low" | "medium" | "high";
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

	return (
		<div className="min-h-screen bg-neutral-50/30 dark:bg-neutral-950 flex flex-col relative">
			{/* Background dots across entire page */}
			<div className="absolute inset-0 text-neutral-200/50 dark:text-neutral-700/40 overflow-hidden">
				<BackgroundDots />
			</div>

			{/* Minimal Integrated Header */}
			<header className="px-6 pt-6 pb-4 relative z-10">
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
							Workflows Starter Template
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
			<section className="px-6 pb-4 relative z-10">
				<div className="mx-auto max-w-3xl backdrop-blur-xl bg-white/60 dark:bg-neutral-900/60 ring-1 ring-black/5 dark:ring-white/10 rounded-xl p-4 flex flex-col gap-3">
					<div className="flex flex-col gap-0.5">
						<h2 className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
							Planning context
						</h2>
						<p className="text-xs text-neutral-500 dark:text-neutral-400">
							All fields are optional. Blank fields are omitted from the
							request and reported as unknowns by the workflow.
						</p>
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
						Applications (one per line)
						<textarea
							rows={3}
							value={apps}
							onChange={(event) => setApps(event.target.value)}
							placeholder="Optional"
							className={inputClassName}
						/>
					</label>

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

			{/* Main content - unified canvas */}
			<main className="flex-1 flex flex-col lg:flex-row overflow-hidden relative z-10">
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
