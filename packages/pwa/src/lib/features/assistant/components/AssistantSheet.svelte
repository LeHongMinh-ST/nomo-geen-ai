<script lang="ts">
	import { Dialog as DialogPrimitive } from 'bits-ui';
	import { onDestroy } from 'svelte';
	import Button from '#lib/components/Button.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import InlineBanner from '#lib/components/InlineBanner.svelte';
	import SkeletonRow from '#lib/components/SkeletonRow.svelte';
	import type {
		AdvisoryConversation,
		AdvisoryConversationDetail,
		AdvisoryConversationMessage,
		ApiClient,
	} from '#lib/kernel/api';
	import { cn } from '#lib/utils/cn';
	import {
		answerSpeechText,
		conversationTitle,
		formatConversationTime,
		toConversationAnswerData,
	} from '../advisory';
	import { advisoryCopy, assistantCopy } from '../constants';
	import { createReadAloud } from '../read-aloud.svelte';
	import type { ChatHistoryItem } from '../types';
	import AiAnswerCard from './AiAnswerCard.svelte';
	import ChatHistoryList from './ChatHistoryList.svelte';

	interface Props {
		open?: boolean;
		onAsk?: () => void;
		onDiagnose?: () => void;
		onRecent?: (question: string) => void;
		/** Legacy callback; history is rendered in-sheet from the advisory API. */
		onHistory?: () => void;
		/** Injectable API client for tests; defaults to the shared kernel client. */
		client?: ApiClient;
	}

	let { open = $bindable(false), onAsk, onDiagnose, onRecent, client }: Props = $props();

	type View = 'home' | 'history' | 'conversation';

	interface HistoryEntry {
		id: string;
		title: string;
		timestamp: string;
		status: AdvisoryConversation['status'];
	}

	let view = $state<View>('home');
	let historyEntries = $state<HistoryEntry[]>([]);
	let historyLoading = $state(false);
	let historyError = $state('');
	let activeConversationId = $state<string | null>(null);
	let activeConversation = $state<AdvisoryConversationDetail | null>(null);
	let activeConversationLoading = $state(false);
	let activeConversationError = $state('');
	let closingConversation = $state(false);
	let closeError = $state('');
	let conversationRequestSeq = 0;
	const readAloud = createReadAloud(resolveClient);

	const toneClasses: Record<'green' | 'blue' | 'orange' | 'red', string> = {
		green: 'bg-green-600',
		blue: 'bg-blue-600',
		orange: 'bg-orange-600',
		red: 'bg-red-500',
	};

	const visibleActions = $derived(
		assistantCopy.actions.filter(
			(action) => !('temporarilyHidden' in action && action.temporarilyHidden),
		),
	);

	const historyItems = $derived<ChatHistoryItem[]>(
		historyEntries.map((entry) => ({
			id: entry.id,
			title: entry.title,
			timestamp: entry.timestamp,
			contextLabel:
				entry.status === 'CLOSED'
					? advisoryCopy.history.closedLabel
					: advisoryCopy.history.activeLabel,
		})),
	);

	const headerTitle = $derived.by(() => {
		if (view === 'history') return advisoryCopy.history.title;
		if (view === 'conversation' && activeConversation) {
			return conversationTitle(activeConversation);
		}
		return assistantCopy.title;
	});

	const headerSubtitle = $derived.by(() => {
		if (view === 'history') return advisoryCopy.history.subtitle;
		if (view === 'conversation' && activeConversation) {
			return activeConversation.conversation.status === 'CLOSED'
				? advisoryCopy.history.closedLabel
				: advisoryCopy.history.activeLabel;
		}
		return assistantCopy.subtitle;
	});

	$effect(() => {
		if (!open) {
			conversationRequestSeq += 1;
			activeConversationLoading = false;
			view = 'home';
			closeError = '';
			readAloud.stop();
		}
	});

	onDestroy(() => readAloud.stop());

	async function resolveClient(): Promise<ApiClient> {
		if (client) return client;
		const mod = await import('#lib/kernel/api');
		return mod.api;
	}

	function errorMessage(error: unknown, fallback: string): string {
		return error instanceof Error && error.message ? error.message : fallback;
	}

	function choose(actionId: string): void {
		open = false;
		if (actionId === 'ask') onAsk?.();
		if (actionId === 'diagnose') onDiagnose?.();
	}

	function chooseRecent(question: string): void {
		open = false;
		onRecent?.(question);
	}

	function openHistory(): void {
		readAloud.stop();
		view = 'history';
		historyError = '';
		if (!historyLoading) void loadHistory();
	}

	async function loadHistory(): Promise<void> {
		if (historyLoading) return;
		historyLoading = true;
		historyError = '';
		try {
			const apiClient = await resolveClient();
			const conversations = await apiClient.listAdvisoryConversations();
			historyEntries = conversations.map((conversation) => ({
				id: conversation.id,
				title: `${advisoryCopy.history.conversationFallbackTitle} ${formatConversationTime(
					conversation.updatedAt,
				)}`.trim(),
				timestamp: formatConversationTime(conversation.updatedAt),
				status: conversation.status,
			}));
		} catch (error) {
			historyError = errorMessage(error, advisoryCopy.history.loadError);
		} finally {
			historyLoading = false;
		}
	}

	function cancelConversationLoad(): void {
		conversationRequestSeq += 1;
		activeConversationLoading = false;
	}

	async function openConversation(id: string): Promise<void> {
		const requestSeq = ++conversationRequestSeq;
		readAloud.stop();
		view = 'conversation';
		activeConversationId = id;
		activeConversation = null;
		activeConversationError = '';
		closeError = '';
		activeConversationLoading = true;
		try {
			const apiClient = await resolveClient();
			const detail = await apiClient.getAdvisoryConversation(id);
			if (requestSeq !== conversationRequestSeq) return;
			activeConversation = detail;
		} catch (error) {
			if (requestSeq !== conversationRequestSeq) return;
			activeConversationError = errorMessage(error, advisoryCopy.history.detailError);
		} finally {
			if (requestSeq === conversationRequestSeq) activeConversationLoading = false;
		}
	}

	async function closeActiveConversation(): Promise<void> {
		const conversationId = activeConversationId;
		if (!conversationId) return;
		if (
			!activeConversation ||
			activeConversation.conversation.id !== conversationId ||
			activeConversation.conversation.status === 'CLOSED'
		) {
			return;
		}
		closingConversation = true;
		closeError = '';
		try {
			const apiClient = await resolveClient();
			const updated = await apiClient.closeAdvisoryConversation(conversationId);
			historyEntries = historyEntries.map((entry) =>
				entry.id === updated.id ? { ...entry, status: updated.status } : entry,
			);
			if (activeConversationId === conversationId && activeConversation) {
				activeConversation = { ...activeConversation, conversation: updated };
			}
		} catch (error) {
			if (activeConversationId === conversationId) {
				closeError = errorMessage(error, advisoryCopy.history.closeError);
			}
		} finally {
			closingConversation = false;
		}
	}

	async function submitMessageFeedback(
		message: AdvisoryConversationMessage,
		value: 'useful' | 'not-useful',
	): Promise<void> {
		if (!message.answerLogId) throw new Error(advisoryCopy.feedback.error);
		const apiClient = await resolveClient();
		await apiClient.submitAdvisoryFeedback(message.answerLogId, {
			rating: value === 'useful' ? 'USEFUL' : 'NOT_USEFUL',
		});
	}

	function questionBefore(
		messages: AdvisoryConversationMessage[],
		index: number,
	): string | undefined {
		for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
			const candidate = messages[cursor];
			if (candidate?.role === 'USER') return candidate.content;
		}
		return undefined;
	}
</script>

<DialogPrimitive.Root bind:open>
	<DialogPrimitive.Portal>
		<DialogPrimitive.Overlay class="fixed inset-0 z-50 bg-overlay-soft animate-overlay-in" />
		<DialogPrimitive.Content
			class="fixed bottom-0 left-1/2 z-50 flex max-h-[92dvh] w-full max-w-[430px] -translate-x-1/2 flex-col overflow-hidden rounded-t-[30px] bg-white text-ink shadow-capsule animate-sheet-in focus:outline-none"
		>
			<header class="relative shrink-0 overflow-hidden bg-gradient-panel px-5 pt-2.5 pb-4">
				<span class="mx-auto mb-1 block h-[5px] w-10 rounded-pill bg-handle" aria-hidden="true"></span>
				<svg
					width="68"
					height="72"
					viewBox="0 0 72 80"
					class="pointer-events-none absolute top-[22px] right-[68px]"
					aria-hidden="true"
					focusable="false"
				>
					<path
						d="M36 76C34 58 30 40 24 18"
						fill="none"
						class="stroke-green-leaf"
						stroke-width="3"
						stroke-linecap="round"
					/>
					<path
						d="M27 34C13 33 6 23 4 8 18 9 27 19 27 34Z"
						class="fill-green-300"
					/>
					<path d="M32 53C17 54 9 46 6 34 20 33 30 40 32 53Z" class="fill-green-leaf" />
					<path
						d="M46 24C53 19 60 20 65 26 58 30 51 29 46 24Z"
						class="fill-yellow-500"
					/>
				</svg>
				<div class="relative flex items-start justify-between gap-3 pt-1.5">
					<div class="min-w-0">
						<DialogPrimitive.Title
							class="m-0 line-clamp-2 text-20 leading-7 font-semibold text-ink"
							>{headerTitle}</DialogPrimitive.Title
						>
						<DialogPrimitive.Description class="m-0 mt-0.5 text-15 leading-[21px] text-ink-2">
							{headerSubtitle}
						</DialogPrimitive.Description>
					</div>
					<button
						type="button"
						aria-label={assistantCopy.closeLabel}
						class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-white text-ink shadow-lift-sm transition-transform active:scale-95"
						onclick={() => (open = false)}
					>
						<Icon name="x" size={22} strokeWidth={1.85} />
					</button>
				</div>
			</header>

			<div
				class="flex flex-col gap-5 overflow-y-auto px-5 pt-1 pb-[calc(20px+env(safe-area-inset-bottom,0px))]"
			>
				{#if view === 'home'}
					<div class="grid grid-cols-2 gap-3">
						{#each visibleActions as action (action.id)}
							<button
								type="button"
								class={cn(
									'flex min-h-[132px] flex-col items-start justify-between rounded-[20px] p-3.5 text-left text-white shadow-lift-1 transition-transform active:scale-[0.99] active:brightness-95',
									toneClasses[action.tone],
								)}
								onclick={() => choose(action.id)}
							>
								<span
									class="relative flex size-11 items-center justify-center rounded-pill bg-white"
								>
									<Icon
										name={action.icon}
										size={24}
										strokeWidth={1.85}
										class="text-orange-500"
									/>
									<Icon
										name="leaf"
										size={13}
										strokeWidth={1.9}
										fill="var(--color-green-500)"
										class="absolute right-[8px] bottom-[7px] text-green-700"
									/>
								</span>
								<span class="whitespace-pre-line text-17 leading-[22px] font-semibold text-white">
									{action.label}
								</span>
							</button>
						{/each}
					</div>

					<section class="flex flex-col gap-2.5">
						<div class="flex items-center justify-between gap-3">
							<h3 class="m-0 text-18 leading-6 font-semibold text-ink">{assistantCopy.recentTitle}</h3>
							<button
								type="button"
								aria-label={assistantCopy.historyActionLabel}
								class="inline-flex min-h-11 items-center gap-0.5 bg-transparent text-14 text-ink-2"
								onclick={openHistory}
							>
								{assistantCopy.historyLabel}
								<Icon name="chevrons-right" size={18} strokeWidth={1.75} />
							</button>
						</div>
						<ul
							class="m-0 overflow-hidden rounded-[22px] border border-line-soft bg-white p-0 list-none"
						>
							{#each assistantCopy.recent as item, index (item.id)}
								<li
									class={cn(
										index < assistantCopy.recent.length - 1 && 'border-b border-line-soft',
									)}
								>
									<button
										type="button"
										class="flex min-h-[60px] w-full items-center gap-3 px-3.5 py-2.5 text-left text-ink transition-colors active:bg-surface-tint"
										onclick={() => chooseRecent(item.question)}
									>
										<span
											class="flex size-9 shrink-0 items-center justify-center rounded-pill border border-line-soft bg-white text-green-700"
										>
											<Icon name="chat" size={18} strokeWidth={1.85} />
										</span>
										<span class="min-w-0 flex-1 truncate text-15 font-medium">{item.question}</span>
										<span class="shrink-0 text-13 text-ink-2">{item.timeLabel}</span>
									</button>
								</li>
							{/each}
						</ul>
					</section>
				{:else if view === 'history'}
					<div class="flex flex-col gap-3">
						<button
							type="button"
							class="inline-flex min-h-11 items-center gap-1.5 self-start bg-transparent text-14 text-ink-2"
							onclick={() => {
								cancelConversationLoad();
								view = 'home';
							}}
						>
							<Icon name="arrow-left" size={18} strokeWidth={1.85} />
							{advisoryCopy.history.backLabel}
						</button>
						{#if historyError}
							<InlineBanner
								tone="danger"
								description={historyError}
								actionLabel={advisoryCopy.history.retry}
								onAction={() => void loadHistory()}
							/>
						{/if}
						<ChatHistoryList
							items={historyItems}
							loading={historyLoading}
							searchable
							emptyTitle={advisoryCopy.history.emptyTitle}
							emptyDescription={advisoryCopy.history.emptyDescription}
							onselect={(item) => void openConversation(item.id)}
						/>
					</div>
				{:else if view === 'conversation'}
					<div class="flex flex-col gap-3">
						<button
							type="button"
							class="inline-flex min-h-11 items-center gap-1.5 self-start bg-transparent text-14 text-ink-2"
							onclick={() => {
								closeError = '';
								readAloud.stop();
								cancelConversationLoad();
								view = 'history';
							}}
						>
							<Icon name="arrow-left" size={18} strokeWidth={1.85} />
							{advisoryCopy.history.backToHistory}
						</button>
						{#if activeConversationLoading}
							<SkeletonRow />
							<SkeletonRow />
						{:else if activeConversationError}
							<InlineBanner
								tone="danger"
								description={activeConversationError}
								actionLabel={advisoryCopy.history.retry}
								onAction={() => {
									if (activeConversationId) void openConversation(activeConversationId);
								}}
							/>
						{:else if activeConversation}
							<div class="flex flex-col gap-3">
								{#each activeConversation.messages as message, index (message.id)}
									{#if message.role === 'USER'}
										<div class="flex justify-end">
											<p
												class="m-0 max-w-[280px] rounded-[20px_20px_6px_20px] bg-blue-600 px-4 py-2.5 text-15 leading-[22px] text-white"
											>
												{message.content}
											</p>
										</div>
									{:else if message.role === 'ASSISTANT'}
										{@const question = questionBefore(activeConversation.messages, index)}
										{@const answerData = toConversationAnswerData(message, question)}
										<AiAnswerCard
											data={answerData}
											speaking={readAloud.speaking(message.id)}
											onReadAloud={() =>
												void readAloud.toggle(message.id, answerSpeechText(answerData))}
											onFeedback={message.answerLogId
												? (value) => submitMessageFeedback(message, value)
												: undefined}
										/>
									{/if}
								{/each}
							</div>
							{#if readAloud.error}
								<InlineBanner
									tone="danger"
									title={advisoryCopy.readAloud.errorTitle}
									description={readAloud.error}
								/>
							{/if}
							{#if closeError}
								<InlineBanner tone="danger" description={closeError} />
							{/if}
							<Button
								variant="tonal-green"
								size="m"
								full
								loading={closingConversation}
								disabled={
									closingConversation || activeConversation.conversation.status === 'CLOSED'
								}
								onclick={() => void closeActiveConversation()}
							>
								{activeConversation.conversation.status === 'CLOSED'
									? advisoryCopy.history.closedLabel
									: closingConversation
										? advisoryCopy.history.closingConversation
										: advisoryCopy.history.closeConversation}
							</Button>
						{/if}
					</div>
				{/if}
			</div>
		</DialogPrimitive.Content>
	</DialogPrimitive.Portal>
</DialogPrimitive.Root>
