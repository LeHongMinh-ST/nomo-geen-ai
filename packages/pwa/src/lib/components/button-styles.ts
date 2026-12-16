import type { ClassValue } from 'clsx';
import { cn } from '#lib/utils/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'tonal-green' | 'tonal-blue' | 'danger';
export type ButtonSize = 'l' | 'm' | 'dialog';

const base =
	'inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-pill transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] disabled:cursor-not-allowed';

const variantClasses: Record<ButtonVariant, string> = {
	primary:
		'bg-green-600 text-white font-medium active:bg-green-pressed disabled:bg-disabled-bg disabled:text-disabled-ink',
	secondary:
		'bg-blue-600 text-white font-medium active:bg-blue-pressed disabled:bg-disabled-blue-bg disabled:text-disabled-blue-ink',
	'tonal-green':
		'border border-mint-200 bg-mint-50 text-green-700 active:border-mint-300 active:bg-mint-100 active:text-green-pressed disabled:border-line disabled:bg-surface-board disabled:text-ink-disabled',
	'tonal-blue':
		'border border-blue-200 bg-blue-50 text-blue-600 active:border-blue-pressed-line active:bg-blue-pressed-soft active:text-blue-pressed disabled:border-disabled-tonal-line disabled:bg-disabled-tonal-bg disabled:text-disabled-tonal-ink',
	danger:
		'border border-red-border bg-red-50 text-red-ink active:border-red-pressed-line active:bg-red-pressed-bg active:text-red-ink-2 disabled:border-disabled-red-line disabled:bg-disabled-red-bg disabled:text-disabled-red-ink',
};

const sizeClasses: Record<ButtonSize, string> = {
	l: 'h-[52px] gap-2.5 px-7 type-button',
	m: 'h-11 gap-1.5 px-[18px] type-button-m',
	dialog: 'h-12 gap-2 px-5 text-16',
};

export function buttonClasses(
	variant: ButtonVariant = 'primary',
	size: ButtonSize = 'l',
	className: ClassValue = '',
): string {
	return cn(base, variantClasses[variant], sizeClasses[size], className);
}
