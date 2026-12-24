<script lang="ts">
	import { AdminPlanFormScreen } from '#lib/features/admin';
	import { page } from '$app/state';
</script>

<AdminPlanFormScreen planId={page.params.id} />
