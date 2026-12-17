import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	API_BASE_URL: {
		public: true,
		static: true,
		description: 'Backend API base URL, including the /api/v1 prefix.',
		schema: (value) => {
			const trimmed = value?.trim();
			return trimmed ? trimmed.replace(/\/+$/, '') : 'http://localhost:3000/api/v1';
		},
	},
});
