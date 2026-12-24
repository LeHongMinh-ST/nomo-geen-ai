<script lang="ts">
	import { ErrorScreen } from '#lib/kernel/error';
	import { page } from '$app/state';
</script>

<ErrorScreen status={page.status} />
