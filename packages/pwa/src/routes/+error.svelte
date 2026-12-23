<script lang="ts">
	import { ErrorScreen } from '#lib/features/error';
	import { page } from '$app/state';
</script>

<ErrorScreen status={page.status} />
