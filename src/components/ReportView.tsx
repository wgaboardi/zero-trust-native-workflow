import type { ApprovalRecord, WorkflowDraft } from "../types";
import { buildJson, buildMarkdown, downloadText, printReport } from "../lib/export";

interface ReportViewProps {
	draft: WorkflowDraft;
	approval: ApprovalRecord | null;
	onStartNew: () => void;
}

const decisionStyles: Record<string, string> = {
	approved: "bg-green-500/10 text-green-700 ring-green-400/30 dark:text-green-400",
	rejected: "bg-red-500/10 text-red-700 ring-red-400/30 dark:text-red-400",
	invalid: "bg-yellow-500/10 text-yellow-700 ring-yellow-400/30 dark:text-yellow-400",
};

/**
 * The completed report. It stays on screen after the decision is recorded and
 * after a refresh, and is only replaced when the user starts a new analysis.
 */
export function ReportView({ draft, approval, onStartNew }: ReportViewProps) {
	const decision = approval?.decision ?? "not recorded";

	const exportMarkdown = () => {
		downloadText(
			`zero-trust-draft-${draft.draftId}.md`,
			buildMarkdown(draft, approval),
			"text/markdown;charset=utf-8",
		);
	};

	const exportJson = () => {
		downloadText(
			`zero-trust-draft-${draft.draftId}.json`,
			buildJson(draft, approval),
			"application/json;charset=utf-8",
		);
	};

	return (
		<section className="px-6 pb-6 relative z-10 print:px-0">
			<div className="mx-auto max-w-3xl rounded-2xl bg-white/90 p-5 shadow-float ring-1 ring-black/10 backdrop-blur-xl dark:bg-neutral-900/90 dark:ring-white/10 print:bg-white print:shadow-none print:ring-0">
				<div className="flex flex-col gap-3">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
							Completed report
						</h2>
						<span
							className={`rounded-md px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ring-1 ${
								decisionStyles[decision] ??
								"bg-neutral-500/10 text-neutral-600 ring-neutral-400/30 dark:text-neutral-300"
							}`}
						>
							{decision}
						</span>
					</div>

					<div className="grid grid-cols-1 gap-1 text-xs text-neutral-600 sm:grid-cols-2 dark:text-neutral-400">
						<span>
							<span className="font-medium text-neutral-800 dark:text-neutral-200">
								Draft identity:
							</span>{" "}
							<span className="font-mono">{draft.draftId}</span>
						</span>
						<span>
							<span className="font-medium text-neutral-800 dark:text-neutral-200">
								Model:
							</span>{" "}
							<span className="font-mono">{draft.model}</span>
						</span>
						<span>
							<span className="font-medium text-neutral-800 dark:text-neutral-200">
								Scope:
							</span>{" "}
							{draft.scope}
						</span>
						<span>
							<span className="font-medium text-neutral-800 dark:text-neutral-200">
								Authorizes production changes:
							</span>{" "}
							no
						</span>
						{approval ? (
							<span>
								<span className="font-medium text-neutral-800 dark:text-neutral-200">
									Decision recorded:
								</span>{" "}
								{new Date(approval.recordedAt).toLocaleString()}
							</span>
						) : null}
						{approval?.comment ? (
							<span>
								<span className="font-medium text-neutral-800 dark:text-neutral-200">
									Comment:
								</span>{" "}
								{approval.comment}
							</span>
						) : null}
					</div>

					<p className="text-xs text-neutral-600 dark:text-neutral-400">
						Demonstration only. This report does not authorize any production
						change.
					</p>

					<div className="flex flex-wrap gap-2 print:hidden">
						<button
							onClick={exportMarkdown}
							className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-700 dark:bg-neutral-700"
						>
							Download Markdown
						</button>
						<button
							onClick={exportJson}
							className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-700 dark:bg-neutral-700"
						>
							Download JSON
						</button>
						<button
							onClick={printReport}
							className="rounded-lg px-3 py-1.5 text-xs font-medium text-neutral-700 ring-1 ring-black/10 hover:bg-black/5 dark:text-neutral-200 dark:ring-white/10 dark:hover:bg-white/5"
						>
							Print / Save as PDF
						</button>
						<button
							onClick={onStartNew}
							className="rounded-lg px-3 py-1.5 text-xs font-medium text-neutral-700 ring-1 ring-black/10 hover:bg-black/5 dark:text-neutral-200 dark:ring-white/10 dark:hover:bg-white/5"
						>
							Start new analysis
						</button>
					</div>
				</div>
			</div>
		</section>
	);
}
