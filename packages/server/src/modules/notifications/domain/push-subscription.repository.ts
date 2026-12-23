export const PUSH_SUBSCRIPTION_REPOSITORY = Symbol(
  'PUSH_SUBSCRIPTION_REPOSITORY',
);

export interface PushSubscriptionRecord {
  id: string;
  accountId: string;
  householdId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushSubscriptionRepository {
  upsert(input: {
    accountId: string;
    householdId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    userAgent?: string | null;
  }): Promise<void>;
  deleteByEndpointForAccount(
    endpoint: string,
    accountId: string,
  ): Promise<number>;
  deleteById(id: string): Promise<void>;
  listByHousehold(householdId: string): Promise<PushSubscriptionRecord[]>;
}
