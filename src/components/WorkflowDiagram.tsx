import { useMemo, useRef, useState, useEffect } from "react";
import type {
	ReportedField,
	StepDefinition,
	StepStatus,
	WorkflowDraft,
} from "../types";
import { APPLICATION_FACT_LABELS } from "../types";

// Layout constants
const NODE_HEIGHT = 48;
const NODE_WIDTH = 270;
const VERTICAL_GAP = 100;

interface WorkflowDiagramProps {
	steps: StepDefinition[];
	stepStatuses: Record<string, StepStatus>;
	currentStep: string | null;
	instanceId: string | null;
	workflowStatus: "idle" | "running" | "completed" | "error";
	onStartWorkflow: () => void;
	isStarting: boolean;
	draft: WorkflowDraft | null;
}

interface NodePosition {
	x: number;
	y: number;
}

const sectionLabelClassName =
	"text-[10px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400";

const SHARED_ROWS: Array<{ key: string; label: string }> = [
	{ key: "objective", label: "Objective" },
	{ key: "scope", label: "Scope" },
	{ key: "identityProvider", label: "Identity provider" },
	{ key: "mfaCoverage", label: "MFA coverage" },
	{ key: "deviceComplianceCoverage", label: "Device compliance coverage" },
	{ key: "isolatedTestEnvironment", label: "Isolated test environment" },
	{ key: "syntheticIdentitiesAndData", label: "Synthetic identities and data" },
	{ key: "proposedTimeline", label: "Proposed timeline" },
	{ key: "successCriteria", label: "Success criteria" },
	{ key: "constraints", label: "Additional constraints" },
];

/**
 * Renders a tri-state field. Drafts generated before the shared-context
 * increment have no `shared` object at all, so an absent field reads as
 * "not supplied" rather than throwing.
 */
function formatSharedField(field: ReportedField<string> | undefined): string {
	if (!field || field.status === "unknown") {
		return "not supplied";
	}
	return field.status === "unconfirmed"
		? `${field.value} (unconfirmed)`
		: field.value;
}

function DraftList({ label, items }: { label: string; items: string[] }) {
	if (items.length === 0) {
		return null;
	}

	return (
		<div className="flex flex-col gap-0.5">
			<span className={sectionLabelClassName}>{label}</span>
			<ul className="flex flex-col gap-0.5">
				{items.map((item, index) => (
					<li
						key={`${label}-${index}`}
						className="text-xs text-neutral-600 dark:text-neutral-400"
					>
						• {item}
					</li>
				))}
			</ul>
		</div>
	);
}

export function WorkflowDiagram({
	steps,
	stepStatuses,
	currentStep,
	instanceId,
	workflowStatus,
	onStartWorkflow,
	isStarting,
	draft,
}: WorkflowDiagramProps) {
	const containerRef = useRef<HTMLDivElement>(null);
	const [containerWidth, setContainerWidth] = useState(400);
	const [submitting, setSubmitting] = useState<"approve" | "reject" | null>(null);
	const [approvalError, setApprovalError] = useState<string | null>(null);

	// Measure container width and update on resize
	useEffect(() => {
		const updateWidth = () => {
			if (containerRef.current) {
				setContainerWidth(containerRef.current.offsetWidth);
			}
		};

		updateWidth();
		window.addEventListener("resize", updateWidth);
		return () => window.removeEventListener("resize", updateWidth);
	}, []);

	const handleDecision = async (approved: boolean) => {
		if (!instanceId || submitting) return;

		// An approval must name the draft the user actually saw.
		const draftId = draft?.draftId ?? null;
		if (!draftId) {
			setApprovalError("The draft identity is missing. Reload before deciding.");
			return;
		}

		setSubmitting(approved ? "approve" : "reject");
		setApprovalError(null);

		try {
			const response = await fetch(`/api/workflow/event/${instanceId}`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					approved,
					comment: approved ? "Approved via UI" : "Rejected via UI",
					draftId,
				}),
			});

			if (!response.ok) {
				const failure = (await response.json().catch(() => null)) as {
					error?: unknown;
				} | null;
				setApprovalError(
					failure && typeof failure.error === "string"
						? `Decision was not delivered: ${failure.error}`
						: "Decision was not delivered. Try again.",
				);
				setSubmitting(null);
			}
		} catch {
			setApprovalError(
				"Decision was not delivered. Check your connection and try again.",
			);
			setSubmitting(null);
		}
	};

	const approvalStep = steps.find((step) => step.id === "wait-for-approval");
	const showApprovalPanel =
		approvalStep !== undefined &&
		(stepStatuses[approvalStep.name] ?? "pending") === "waiting";
	const draftId = draft?.draftId ?? null;
	const sharedFields = (draft?.suppliedFacts.shared ?? {}) as Record<
		string,
		ReportedField<string> | undefined
	>;
	const profiles = draft?.suppliedFacts.applicationProfiles ?? [];

	const { nodes, edges, totalHeight } = useMemo(() => {
		const nodes: Array<{
			id: string;
			type: "start" | "end" | "step";
			position: NodePosition;
			step?: StepDefinition;
		}> = [];

		const edges: Array<{
			from: string;
			to: string;
			fromPos: NodePosition;
			toPos: NodePosition;
		}> = [];

		const centerX = containerWidth / 2 - 25;
		let currentY = 60;

		nodes.push({
			id: "start",
			type: "start",
			position: { x: centerX, y: currentY },
		});

		let prevId = "start";
		currentY += VERTICAL_GAP;

		for (const step of steps) {
			nodes.push({
				id: step.id,
				type: "step",
				position: { x: centerX, y: currentY },
				step,
			});

			edges.push({
				from: prevId,
				to: step.id,
				fromPos: nodes.find((n) => n.id === prevId)!.position,
				toPos: { x: centerX, y: currentY },
			});

			prevId = step.id;
			currentY += VERTICAL_GAP;
		}

		nodes.push({
			id: "end",
			type: "end",
			position: { x: centerX, y: currentY },
		});

		edges.push({
			from: prevId,
			to: "end",
			fromPos: nodes.find((n) => n.id === prevId)!.position,
			toPos: { x: centerX, y: currentY },
		});

		return {
			nodes,
			edges,
			totalHeight: currentY + 100,
		};
	}, [steps, containerWidth]);

	return (
		<div className="h-full overflow-auto">
			{/* Draft review - normal document flow, above the diagram */}
			{showApprovalPanel ? (
				<section className="mx-auto mb-4 flex w-full max-w-[600px] flex-col gap-3 rounded-2xl bg-white/90 p-4 shadow-float ring-1 ring-black/10 backdrop-blur-xl dark:bg-neutral-900/90 dark:ring-white/10">
					<div className="flex flex-col gap-1">
						<h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
							Review the draft
						</h2>
						<p className="text-xs text-neutral-600 dark:text-neutral-400">
							Model-generated and unverified. Approving or rejecting records your
							decision for this demonstration only; neither authorizes any
							production change.
						</p>
					</div>

					{draft ? (
						<>
							<div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto pr-1">
								<p className="text-sm text-neutral-900 dark:text-neutral-100">
									{draft.summary}
								</p>

								<div className="flex flex-col gap-1">
									<span className={sectionLabelClassName}>
										Supplied facts
									</span>
									<ul className="flex flex-col gap-0.5 text-xs text-neutral-600 dark:text-neutral-400">
										<li>
											Organization:{" "}
											{draft.suppliedFacts.orgName ?? "not supplied"}
										</li>
										<li>
											Team size:{" "}
											{draft.suppliedFacts.teamSize ?? "not supplied"}
										</li>
										<li>
											Applications:{" "}
											{draft.suppliedFacts.apps?.join(", ") ?? "not supplied"}
										</li>
										<li>
											Risk tolerance:{" "}
											{draft.suppliedFacts.riskTolerance ?? "not supplied"}
										</li>
									</ul>
								</div>

								<div className="flex flex-col gap-1">
									<span className={sectionLabelClassName}>
										Shared pilot context
									</span>
									<ul className="flex flex-col gap-0.5 text-xs text-neutral-600 dark:text-neutral-400">
										{SHARED_ROWS.map((row) => (
											<li key={row.key}>
												<span className="font-medium text-neutral-800 dark:text-neutral-200">
													{row.label}:
												</span>{" "}
												{formatSharedField(sharedFields[row.key])}
											</li>
										))}
									</ul>
								</div>

								{profiles.length > 0 ? (
									<div className="flex flex-col gap-2">
										<span className={sectionLabelClassName}>
											Application profiles
										</span>
										{profiles.map((profile) => (
											<div
												key={profile.name}
												className="flex flex-col gap-1 rounded-lg bg-black/[0.02] p-2 dark:bg-white/[0.03]"
											>
												<span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
													{profile.name}
												</span>
												<ul className="flex flex-col gap-0.5 text-xs text-neutral-600 dark:text-neutral-400">
													{(
														Object.keys(
															APPLICATION_FACT_LABELS,
														) as Array<keyof typeof APPLICATION_FACT_LABELS>
													).map((key) => (
														<li key={key}>
															<span className="font-medium text-neutral-800 dark:text-neutral-200">
																{APPLICATION_FACT_LABELS[key]}:
															</span>{" "}
															{formatSharedField(
																profile[key] as ReportedField<string>,
															)}
														</li>
													))}
												</ul>
											</div>
										))}
									</div>
								) : null}

								{draft.gapAssessment &&
								draft.gapAssessment.reported.length > 0 ? (
									<div className="flex flex-col gap-1">
										<span className={sectionLabelClassName}>Reported</span>
										<ul className="flex flex-col gap-0.5 text-xs text-neutral-600 dark:text-neutral-400">
											{draft.gapAssessment.reported.map((entry) => (
												<li key={entry.fact}>
													<span className="font-medium text-neutral-800 dark:text-neutral-200">
														{entry.label}:
													</span>{" "}
													{entry.value} — User-reported, unverified
												</li>
											))}
										</ul>
									</div>
								) : null}

								<div className="flex flex-col gap-2">
									<span className={sectionLabelClassName}>
										Proposed phases
									</span>
									{draft.phases.map((phase, index) => (
										<div
											key={`${phase.title}-${index}`}
											className="flex flex-col gap-1.5 rounded-lg bg-black/[0.02] p-2 dark:bg-white/[0.03]"
										>
											<span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
												{index + 1}. {phase.title}
											</span>
											<span className="text-xs text-neutral-600 dark:text-neutral-400">
												{phase.goal}
											</span>
											<DraftList label="Activities" items={phase.activities} />
											<DraftList
												label="Dependencies"
												items={phase.dependencies}
											/>
											<DraftList label="Risks" items={phase.risks} />
											<DraftList
												label="Acceptance criteria"
												items={phase.acceptanceCriteria}
											/>
										</div>
									))}
								</div>

								{draft.deferred.length > 0 ? (
									<div className="flex flex-col gap-1">
										<span className={sectionLabelClassName}>
											Deferred from production expansion
										</span>
										<ul className="flex flex-col gap-0.5 text-xs text-neutral-600 dark:text-neutral-400">
											{draft.deferred.map((entry) => (
												<li key={entry.app}>
													<span className="font-medium text-neutral-800 dark:text-neutral-200">
														{entry.app}:
													</span>{" "}
													{entry.reason}
												</li>
											))}
										</ul>
									</div>
								) : null}

								{draft.appStatus.length > 0 ? (
									<div className="flex flex-col gap-1">
										<span className={sectionLabelClassName}>
											Production expansion status
										</span>
										<ul className="flex flex-col gap-0.5 text-xs text-neutral-600 dark:text-neutral-400">
											{draft.appStatus.map((entry) => (
												<li key={entry.app}>
													<span className="font-medium text-neutral-800 dark:text-neutral-200">
														{entry.app}:
													</span>{" "}
													{entry.productionExpansion} — {entry.basis}
												</li>
											))}
										</ul>
									</div>
								) : null}

								<div className="flex flex-col gap-1">
									<span className={sectionLabelClassName}>
										Not established
									</span>
									<ul className="flex flex-col gap-1">
										{draft.gaps.map((gap) => (
											<li key={gap.fact} className="text-xs text-neutral-600 dark:text-neutral-400">
												<span className="font-medium text-neutral-800 dark:text-neutral-200">
													{gap.label}:
												</span>{" "}
												{gap.status === "unconfirmed"
													? `${gap.value ?? ""} — User-reported, confirmation pending`
													: "No value supplied."}
											</li>
										))}
									</ul>
								</div>

								<div className="flex flex-col gap-1">
									<span className={sectionLabelClassName}>Constraints</span>
									<ul className="flex flex-col gap-0.5">
										{draft.constraints.map((constraint, index) => (
											<li
												key={`constraint-${index}`}
												className="text-xs text-neutral-600 dark:text-neutral-400"
											>
												• {constraint}
											</li>
										))}
									</ul>
								</div>
							</div>

							<div className="flex flex-col gap-2 border-t border-black/5 pt-3 dark:border-white/10">
								<span className="font-mono text-[10px] text-neutral-400 dark:text-neutral-500">
									draft {draftId}
								</span>
								{approvalError ? (
									<p
										role="alert"
										className="text-xs text-red-600 dark:text-red-400"
									>
										{approvalError}
									</p>
								) : null}
								<div className="flex flex-wrap gap-2">
									<button
										onClick={() => void handleDecision(true)}
										disabled={!draftId || submitting !== null}
										className="rounded-lg bg-neutral-900 px-4 py-2 text-xs font-medium text-white transition-all hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-neutral-700"
									>
										{submitting === "approve" ? "Approving…" : "Approve"}
									</button>
									<button
										onClick={() => void handleDecision(false)}
										disabled={!draftId || submitting !== null}
										className="rounded-lg px-4 py-2 text-xs font-medium text-neutral-700 ring-1 ring-black/10 transition-all hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-40 dark:text-neutral-200 dark:ring-white/10 dark:hover:bg-white/5"
									>
										{submitting === "reject" ? "Rejecting…" : "Reject"}
									</button>
								</div>
							</div>
						</>
					) : (
						<p className="text-xs text-neutral-500 dark:text-neutral-400">
							Waiting for the draft to arrive.
						</p>
					)}
				</section>
			) : null}

			{/* Diagram content */}
			<div
				ref={containerRef}
				className="relative mx-auto pt-8 w-full"
				style={{
					minHeight: `${totalHeight}px`,
					maxWidth: "600px",
				}}
			>
				{/* SVG for edges */}
				<svg
					className="absolute inset-0 pointer-events-none"
					style={{ width: "100%", height: "100%" }}
				>
					{edges.map((edge, idx) => {
						const dx = edge.toPos.x - edge.fromPos.x;
						const dy = edge.toPos.y - edge.fromPos.y;
						const midY = edge.fromPos.y + dy / 2;

						const fromNode = nodes.find((n) => n.id === edge.from);
						const toNode = nodes.find((n) => n.id === edge.to);

						let fromY: number;
						if (fromNode?.type === "start" || fromNode?.type === "end") {
							fromY = edge.fromPos.y + 20;
						} else {
							fromY = edge.fromPos.y + NODE_HEIGHT / 2;
						}

						let toY: number;
						if (toNode?.type === "start" || toNode?.type === "end") {
							toY = edge.toPos.y - 20;
						} else {
							toY = edge.toPos.y - NODE_HEIGHT / 2;
						}

						return (
							<path
								key={`${edge.from}-${edge.to}-${idx}`}
								d={`M ${edge.fromPos.x} ${fromY}
									L ${edge.fromPos.x} ${midY}
									${dx !== 0 ? `L ${edge.toPos.x} ${midY}` : ""}
									L ${edge.toPos.x} ${toY}`}
								className="stroke-neutral-300/70 dark:stroke-neutral-500/60"
								strokeWidth="2"
								fill="none"
							/>
						);
					})}
				</svg>

				{/* Nodes */}
				{nodes.map((node) => {
					if (node.type === "start") {
						const canClick = workflowStatus === "idle" && !isStarting;

						return (
							<div
								key={node.id}
								className="absolute flex items-center justify-center"
								style={{
									left: node.position.x - 60,
									top: node.position.y,
									width: 120,
									height: 40,
								}}
							>
								<button
									onClick={canClick ? onStartWorkflow : undefined}
									disabled={!canClick}
									className={`backdrop-blur-xl bg-neutral-900/90 dark:bg-neutral-700/90 text-white rounded-full px-5 py-2.5 text-xs font-semibold uppercase tracking-wide shadow-lg shadow-black/20 transition-all ${
										isStarting
											? "ring-1 ring-white/10 opacity-60 animate-pulse cursor-not-allowed"
											: canClick
												? "ring-1 ring-white/10 hover:bg-neutral-700 hover:scale-105 cursor-pointer"
												: "ring-1 ring-white/10 opacity-40 cursor-not-allowed"
									}`}
								>
									START
								</button>
							</div>
						);
					}

					if (node.type === "end") {
						return (
							<div
								key={node.id}
								className="absolute flex items-center justify-center"
								style={{
									left: node.position.x - 60,
									top: node.position.y - 20,
									width: 120,
									height: 40,
								}}
							>
								<div className="backdrop-blur-xl bg-neutral-900/90 dark:bg-neutral-700/90 text-white rounded-full px-5 py-2.5 text-xs font-semibold uppercase tracking-wide shadow-lg shadow-black/20 ring-1 ring-white/10">
									END
								</div>
							</div>
						);
					}

					const step = node.step!;
					const status = stepStatuses[step.name] || "pending";
					const isRunning = currentStep === step.name;

					return (
						<div
							key={node.id}
							className="absolute"
							style={{
								left: node.position.x,
								top: node.position.y - NODE_HEIGHT / 2,
								transform: "translateX(-50%)",
								width: NODE_WIDTH,
							}}
						>
							<div
								className={`flex flex-col gap-2 backdrop-blur-xl rounded-xl shadow-float p-3 transition-all ring-1 ${
									isRunning
										? "bg-blue-500/5 dark:bg-blue-500/10 ring-blue-400/40 dark:ring-blue-500/40"
										: status === "waiting"
											? "bg-yellow-500/5 dark:bg-yellow-500/10 ring-yellow-400/40 dark:ring-yellow-500/40"
											: status === "completed"
												? "bg-white/60 dark:bg-neutral-900/60 ring-green-400/30 dark:ring-green-500/30"
												: status === "error"
													? "bg-red-500/5 dark:bg-red-500/10 ring-red-400/40 dark:ring-red-500/40"
													: "bg-white/60 dark:bg-neutral-900/60 ring-black/5 dark:ring-white/10"
								}`}
							>
								<div className="flex items-center gap-2">
									{/* Step badge */}
									<div
										className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium shrink-0 ${
											status === "completed"
												? "bg-green-500/10 dark:bg-green-500/20 text-green-700 dark:text-green-400"
												: status === "waiting"
													? "bg-yellow-500/10 dark:bg-yellow-500/20 text-yellow-700 dark:text-yellow-400"
													: status === "running"
														? "bg-blue-500/10 dark:bg-blue-500/20 text-blue-700 dark:text-blue-400"
														: status === "error"
															? "bg-red-500/10 dark:bg-red-500/20 text-red-700 dark:text-red-400"
															: "bg-neutral-500/10 dark:bg-neutral-500/20 text-neutral-600 dark:text-neutral-300"
										}`}
									>
										{status === "completed" ? (
											<svg
												className="w-3.5 h-3.5"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
											>
												<path
													strokeLinecap="round"
													strokeLinejoin="round"
													strokeWidth={2}
													d="M5 13l4 4L19 7"
												/>
											</svg>
										) : status === "waiting" ? (
											<svg
												className="w-3.5 h-3.5"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
											>
												<path
													strokeLinecap="round"
													strokeLinejoin="round"
													strokeWidth={2}
													d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
												/>
											</svg>
										) : status === "running" ? (
											<svg
												className="w-3.5 h-3.5 animate-spin"
												fill="none"
												viewBox="0 0 24 24"
											>
												<circle
													className="opacity-25"
													cx="12"
													cy="12"
													r="10"
													stroke="currentColor"
													strokeWidth="4"
												/>
												<path
													className="opacity-75"
													fill="currentColor"
													d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
												/>
											</svg>
										) : status === "error" ? (
											<svg
												className="w-3.5 h-3.5"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
											>
												<path
													strokeLinecap="round"
													strokeLinejoin="round"
													strokeWidth={2}
													d="M6 18L18 6M6 6l12 12"
												/>
											</svg>
										) : (
											<svg
												className="w-3.5 h-3.5"
												fill="currentColor"
												viewBox="0 0 20 20"
											>
												<circle cx="10" cy="10" r="3" />
											</svg>
										)}
										<span className="whitespace-nowrap">Step</span>
									</div>

									{/* Step name */}
									<div className="flex flex-col gap-0.5 flex-1 min-w-0">
										<span className="text-sm font-mono font-medium text-neutral-900 dark:text-neutral-100">
											{step.name}
										</span>
										<span className="text-xs text-neutral-500 dark:text-neutral-400">
											{step.description}
										</span>
									</div>
								</div>
							</div>
						</div>
					);
				})}
			</div>
		</div>
	);
}
