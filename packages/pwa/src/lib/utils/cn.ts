import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * tailwind-merge cần biết thang text-{12..36} của Design System để không xem
 * `text-16` là xung đột với màu chữ như `text-white`/`text-blue-600`.
 */
const twMerge = extendTailwindMerge({
	extend: {
		theme: {
			text: [
				'12',
				'13',
				'14',
				'15',
				'16',
				'17',
				'18',
				'19',
				'20',
				'21',
				'22',
				'24',
				'26',
				'28',
				'30',
				'32',
				'36',
			],
		},
	},
});

/** Gộp class Tailwind (component base + class truyền vào). */
export function cn(...inputs: ClassValue[]): string {
	return twMerge(clsx(inputs));
}
