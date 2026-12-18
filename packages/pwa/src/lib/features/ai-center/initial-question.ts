/** Read the Home AI entry question from a URL search string (decoding handled by URLSearchParams). */
export function initialQuestionFromSearch(search: string): string {
	const value = new URLSearchParams(search).get('q');
	if (!value) return '';
	return value.trim();
}
