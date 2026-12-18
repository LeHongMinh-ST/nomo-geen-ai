/** Tiny bridge so auth/session code can clear the query cache without importing TanStack Query. */
type QueryCacheClearer = () => void;

let clearer: QueryCacheClearer = () => {};
let activeHouseholdScope: () => string | null = () => null;

export function registerQueryCacheClearer(clear: QueryCacheClearer): void {
	clearer = clear;
}

/** Auth registers the current household so in-flight reads cannot repopulate a logged-out cache. */
export function registerOfflineCacheHouseholdScope(reader: () => string | null): void {
	activeHouseholdScope = reader;
}

export function isOfflineCacheHouseholdActive(householdId: string): boolean {
	return activeHouseholdScope() === householdId;
}

export function clearQueryCache(): void {
	clearer();
}
