import { queryOptions } from '@tanstack/svelte-query';
import { api, type DiagnosisCaseResponse } from '#lib/kernel/api';
import { shouldPollDiagnosisCase } from './model';

export const diagnosisQueryKeys = {
	history: (householdId: string | null) =>
		['diagnosis', householdId ?? 'anonymous', 'history'] as const,
	case: (householdId: string | null, caseId: string) =>
		['diagnosis', householdId ?? 'anonymous', 'case', caseId] as const,
};

/** GET /diagnosis/cases — household-scoped history, newest first from the backend. */
export function diagnosisHistoryQueryOptions(householdId: string | null, enabled = true) {
	return queryOptions({
		queryKey: diagnosisQueryKeys.history(householdId),
		queryFn: () => api.listDiagnosisCases(),
		enabled,
	});
}

/** GET /diagnosis/cases/:id — polls while the backend is still analyzing the photo. */
export function diagnosisCaseQueryOptions(
	householdId: string | null,
	caseId: string,
	pollIntervalMs = 1000,
) {
	return queryOptions({
		queryKey: diagnosisQueryKeys.case(householdId, caseId || 'none'),
		queryFn: () => api.getDiagnosisCase(caseId),
		enabled: caseId.length > 0,
		refetchOnWindowFocus: true,
		refetchInterval: (query) => {
			// Stop automatic polling after a failed poll; the UI offers an explicit retry.
			if (query.state.status === 'error') return false;
			const data = query.state.data as DiagnosisCaseResponse | undefined;
			return shouldPollDiagnosisCase(data?.status) ? pollIntervalMs : false;
		},
	});
}
