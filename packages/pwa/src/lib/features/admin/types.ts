import type { BillingSnapshot } from '#lib/kernel/api';

export type AdminRole = 'ADMIN' | 'EDITOR';
export type AdminPlanStatus = 'DRAFT' | 'ACTIVE' | 'RETIRED';
export type AdminSubscriptionStatus = 'PENDING' | 'ACTIVE' | 'REJECTED' | 'CANCELED';

export interface AdminUser {
	id: string;
	email: string;
	displayName: string;
	role: AdminRole;
}

export interface AdminAuthResponse {
	accessToken: string;
	tokenType: 'Bearer';
	expiresIn: number;
	csrfToken: string;
	admin: AdminUser;
}

export interface AdminPlan {
	id: string;
	code: string;
	name: string;
	description: string | null;
	monthlyPriceVnd: number;
	questionLimit: number | null;
	scanLimit: number | null;
	status: AdminPlanStatus;
	householdCount?: number;
	createdAt?: string;
	updatedAt?: string;
}

export interface AdminPlanInput {
	code?: string;
	name: string;
	description?: string | null;
	monthlyPriceVnd: number;
	questionLimit: number | null;
	scanLimit: number | null;
	status: AdminPlanStatus;
}

export interface AdminHouseholdBrief {
	id: string;
	displayName: string;
	loginIdentifier: string;
	email: string | null;
	phone: string | null;
}

export interface AdminSubscriptionItem {
	id: string;
	householdId: string;
	household: AdminHouseholdBrief;
	transferContent: string;
	planId: string;
	planName: string;
	planCode: string;
	months: number;
	carriedMonths: number;
	priceVnd: number;
	amountVnd: number | null;
	status: AdminSubscriptionStatus;
	startsOn: string | null;
	expiresOn: string | null;
	note: string | null;
	decidedAt: string | null;
	cancelNote: string | null;
	canceledAt: string | null;
	createdAt: string;
	lastApproved: { decidedAt: string; amountVnd: number | null } | null;
}

export interface AdminSubscriptionsPage {
	items: AdminSubscriptionItem[];
	page: number;
	limit: number;
	total: number;
	counts: { pending: number; active: number; attention: number };
}

export interface AdminHouseholdListItem {
	id: string;
	displayName: string;
	loginIdentifier: string;
	email: string | null;
	phone: string | null;
	transferContent: string;
	snapshot: BillingSnapshot;
}

export interface AdminHouseholdsPage {
	items: AdminHouseholdListItem[];
	page: number;
	limit: number;
	total: number;
}

export interface AdminSubscriptionHistory {
	id: string;
	planId: string;
	planName: string;
	planCode: string;
	months: number;
	carriedMonths: number;
	priceVnd: number;
	amountVnd: number | null;
	status: AdminSubscriptionStatus;
	startsOn: string | null;
	expiresOn: string | null;
	note: string | null;
	decidedAt: string | null;
	cancelNote: string | null;
	canceledAt: string | null;
	createdAt: string;
}

export interface AdminPlanPreviewOption {
	plan: {
		id: string;
		code: string;
		name: string;
		monthlyPriceVnd: number;
		questionLimit: number | null;
		scanLimit: number | null;
	};
	preview: {
		startsOn: string;
		carriedMonths: number;
		dropsCurrentPlan: boolean;
	};
}

export interface AdminHouseholdDetail {
	household: {
		id: string;
		displayName: string;
		loginIdentifier: string;
		email: string | null;
		phone: string | null;
		transferContent: string;
	};
	snapshot: BillingSnapshot;
	pending: {
		id: string;
		planId: string;
		planName: string;
		months: number;
		priceVnd: number;
		createdAt: string;
	} | null;
	subscriptions: AdminSubscriptionHistory[];
	plans: AdminPlanPreviewOption[];
}

export interface AdminSubscriptionQuery {
	view?: 'pending' | 'active' | 'attention';
	planId?: string;
	search?: string;
	page?: number;
	limit?: number;
}

export interface AdminHouseholdQuery {
	search?: string;
	page?: number;
	limit?: number;
}
