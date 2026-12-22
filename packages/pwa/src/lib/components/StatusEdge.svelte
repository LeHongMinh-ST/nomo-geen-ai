<script lang="ts">
	interface Props {
		color: string;
	}

	let { color }: Props = $props();
</script>

<div aria-hidden="true" class="ng-status-edge" style="background-color:{color};"></div>

<style>
	/* Safari 26+ samples the bar color from a fixed, full-width top edge element;
	   keep this ≥10px deep and ≥90% of the viewport width. */
	.ng-status-edge {
		position: fixed;
		top: 0;
		left: 50%;
		z-index: 60;
		width: 100%;
		max-width: 430px;
		height: max(12px, env(safe-area-inset-top, 0px));
		transform: translateX(-50%);
		pointer-events: none;
	}

	@media (min-width: 600px) {
		.ng-status-edge {
			max-width: 390px;
		}
	}
</style>
