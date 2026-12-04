import { useEffect, useRef, useState } from "react";
import type { ChatMessage, ChatUpdate } from "../types";

interface ChatPanelProps {
	sessionId: string;
	snapshot: unknown;
	onApply: (updates: ChatUpdate[]) => void;
}

const FIELD_LABELS: Record<string, string> = {
	orgName: "Organization name",
	teamSize: "Team size",
	riskTolerance: "Risk tolerance",
	objective: "Objective",
	scope: "Scope",
	identityProvider: "Identity provider",
	mfaCoverage: "MFA coverage",
	deviceComplianceCoverage: "Device compliance coverage",
	isolatedTestEnvironment: "Isolated test environment",
	syntheticIdentitiesAndData: "Synthetic identities and data",
	proposedTimeline: "Proposed timeline",
	successCriteria: "Success criteria",
	constraints: "Additional constraints",
};

/**
 * Chat is advisory. It never writes to the confirmed planning snapshot: the
 * assistant returns proposed updates and the user applies them explicitly.
 */
export function ChatPanel({ sessionId, snapshot, onApply }: ChatPanelProps) {
	const [messages, setMessages] = useState<ChatMessage[]>([]);
	const [input, setInput] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [proposal, setProposal] = useState<ChatUpdate[]>([]);
	const listRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		let cancelled = false;

		const load = async () => {
			try {
				const response = await fetch(
					`/api/chat?sessionId=${encodeURIComponent(sessionId)}`,
				);
				if (!response.ok) {
					return;
				}
				const data = (await response.json()) as { messages?: ChatMessage[] };
				if (!cancelled && Array.isArray(data.messages)) {
					setMessages(data.messages);
				}
			} catch {
				// History is best-effort; the panel still works without it.
			}
		};

		void load();

		return () => {
			cancelled = true;
		};
	}, [sessionId]);

	useEffect(() => {
		if (listRef.current) {
			listRef.current.scrollTop = listRef.current.scrollHeight;
		}
	}, [messages, proposal]);

	const send = async () => {
		const message = input.trim();
		if (message === "" || busy) {
			return;
		}

		setBusy(true);
		setError(null);
		setProposal([]);
		setInput("");

		const optimistic: ChatMessage = {
			role: "user",
			content: message,
			at: Date.now(),
		};
		setMessages((current) => [...current, optimistic]);

		try {
			const response = await fetch("/api/chat", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ sessionId, message, snapshot }),
			});

			if (!response.ok) {
				const failure = (await response.json().catch(() => null)) as {
					reason?: unknown;
				} | null;
				setError(
					failure && typeof failure.reason === "string"
						? failure.reason
						: "The assistant could not answer. Try again.",
				);
				return;
			}

			const data = (await response.json()) as {
				reply?: string;
				updates?: ChatUpdate[];
			};

			setMessages((current) => [
				...current,
				{
					role: "assistant",
					content:
						typeof data.reply === "string" ? data.reply : "No reply produced.",
					at: Date.now(),
				},
			]);
			setProposal(Array.isArray(data.updates) ? data.updates : []);
		} catch {
			setError("The assistant is unreachable. Check your connection.");
		} finally {
			setBusy(false);
		}
	};

	return (
		<section className="px-6 pb-4 relative z-10">
			<div className="mx-auto max-w-3xl backdrop-blur-xl bg-white/60 dark:bg-neutral-900/60 ring-1 ring-black/5 dark:ring-white/10 rounded-xl p-4 flex flex-col gap-3">
				<div className="flex flex-col gap-0.5">
					<h2 className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
						Planning assistant
					</h2>
					<p className="text-xs text-neutral-500 dark:text-neutral-400">
						Ask a question or describe a change. Suggestions are never applied
						automatically — review each proposal and apply it yourself.
					</p>
				</div>

				<div
					ref={listRef}
					className="flex max-h-56 flex-col gap-2 overflow-y-auto rounded-lg bg-black/[0.02] p-2 dark:bg-white/[0.03]"
				>
					{messages.length === 0 ? (
						<p className="text-xs text-neutral-500 dark:text-neutral-400">
							No messages yet.
						</p>
					) : (
						messages.map((message, index) => (
							<div
								key={`${message.at}-${index}`}
								className={`flex flex-col gap-0.5 rounded-lg px-2 py-1.5 text-xs ${
									message.role === "user"
										? "self-end bg-neutral-900 text-white dark:bg-neutral-700"
										: "self-start bg-white text-neutral-800 ring-1 ring-black/5 dark:bg-neutral-900 dark:text-neutral-200 dark:ring-white/10"
								}`}
							>
								<span className="whitespace-pre-wrap">{message.content}</span>
							</div>
						))
					)}
				</div>

				{proposal.length > 0 ? (
					<div className="flex flex-col gap-2 rounded-lg bg-blue-500/5 p-2 ring-1 ring-blue-400/30 dark:bg-blue-500/10 dark:ring-blue-500/30">
						<span className="text-[10px] font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-400">
							Proposed changes — not applied
						</span>
						<ul className="flex flex-col gap-0.5">
							{proposal.map((update) => (
								<li
									key={`${update.field}-${update.value}`}
									className="text-xs text-neutral-700 dark:text-neutral-300"
								>
									<span className="font-medium">
										{FIELD_LABELS[update.field] ?? update.field}:
									</span>{" "}
									{update.value}
									{update.unconfirmed ? " (unconfirmed)" : ""}
								</li>
							))}
						</ul>
						<div className="flex gap-2">
							<button
								onClick={() => {
									onApply(proposal);
									setProposal([]);
								}}
								className="rounded-md bg-neutral-900 px-3 py-1 text-xs font-medium text-white hover:bg-neutral-700 dark:bg-neutral-700"
							>
								Apply to form
							</button>
							<button
								onClick={() => setProposal([])}
								className="rounded-md px-3 py-1 text-xs font-medium text-neutral-600 ring-1 ring-black/10 hover:bg-black/5 dark:text-neutral-300 dark:ring-white/10 dark:hover:bg-white/5"
							>
								Dismiss
							</button>
						</div>
					</div>
				) : null}

				{error ? (
					<p role="alert" className="text-xs text-red-600 dark:text-red-400">
						{error}
					</p>
				) : null}

				<div className="flex gap-2">
					<input
						type="text"
						value={input}
						onChange={(event) => setInput(event.target.value)}
						onKeyDown={(event) => {
							if (event.key === "Enter" && !event.shiftKey) {
								event.preventDefault();
								void send();
							}
						}}
						placeholder="Ask about the pilot plan, or describe a change"
						className="w-full rounded-lg bg-white/70 px-3 py-2 text-sm text-neutral-900 ring-1 ring-black/5 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-blue-400/40 dark:bg-neutral-900/70 dark:text-neutral-100 dark:ring-white/10"
					/>
					<button
						onClick={() => void send()}
						disabled={busy || input.trim() === ""}
						className="shrink-0 rounded-lg bg-neutral-900 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-neutral-700"
					>
						{busy ? "Sending…" : "Send"}
					</button>
				</div>
			</div>
		</section>
	);
}
