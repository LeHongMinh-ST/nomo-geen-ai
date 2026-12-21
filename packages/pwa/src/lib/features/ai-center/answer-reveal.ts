import type { AiAnswerData } from '#lib/features/assistant';

/** Character count read aloud and revealed by the answer typewriter. */
export function answerRevealTotal(data: AiAnswerData): number {
	return (
		data.conclusion.length +
		(data.details ?? []).slice(0, 3).reduce((total, detail) => total + detail.length, 0)
	);
}

/** Slice conclusion and detail bullets up to the number of revealed characters. */
export function visibleAnswerData(data: AiAnswerData, visible: number): AiAnswerData {
	const total = answerRevealTotal(data);
	const count = Math.max(0, Math.floor(visible));
	if (count >= total) return data;

	const conclusion = data.conclusion.slice(0, count);
	let remaining = Math.max(0, count - data.conclusion.length);
	const details: string[] = [];
	for (const detail of (data.details ?? []).slice(0, 3)) {
		if (remaining <= 0) break;
		details.push(detail.slice(0, remaining));
		remaining -= detail.length;
	}
	return {
		...data,
		conclusion: conclusion || '…',
		details,
	};
}
