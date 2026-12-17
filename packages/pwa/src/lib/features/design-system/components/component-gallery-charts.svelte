<script lang="ts">
	import {
		BarChart,
		Gauge,
		HealthScoreGauge,
		LineChart,
		SectionHeader,
		Sparkline
	} from '#lib/components';
</script>

<section class="flex flex-col gap-3">
	<SectionHeader title="Biểu đồ & điểm sức khỏe" />
	<div class="flex flex-col gap-4">
		<div class="flex flex-wrap items-center justify-around gap-4 rounded-card border-[1.5px] border-card-border bg-white p-4">
			<HealthScoreGauge score={82} />
			<Gauge value={64} label="Độ ẩm" unit="%" source="Cảm biến mẫu" tone="yellow" />
			<Sparkline
				values={[12, 14, 13, 16, 15, 18]}
				label="Xu hướng giá 7 ngày"
				unit="nghìn đồng/kg"
				source="Dữ liệu minh họa"
			/>
		</div>
		<LineChart
			title="Điểm sức khỏe theo tuần"
			unit="điểm"
			points={[
				{ label: 'T1', value: 74 },
				{ label: 'T2', value: 78 },
				{ label: 'T3', value: 76 },
				{ label: 'T4', value: 82 }
			]}
			source="Tổng hợp từ nhật ký mẫu"
		/>
		<BarChart
			title="Cơ cấu chi phí mẫu"
			unit="triệu đồng"
			items={[
				{ label: 'Thức ăn', value: 3.2, tone: 'green' },
				{ label: 'Phân bón', value: 0.52, tone: 'blue' },
				{ label: 'Thuốc BVTV', value: 0.33, tone: 'orange' }
			]}
			source="Dữ liệu minh họa"
		/>
	</div>
</section>
