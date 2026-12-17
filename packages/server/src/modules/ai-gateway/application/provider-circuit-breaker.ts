interface CircuitState {
  failures: number;
  openUntil: number;
}

export class ProviderCircuitBreaker {
  private readonly states = new Map<string, CircuitState>();

  constructor(
    private readonly threshold = 3,
    private readonly cooldownMs = 30_000,
  ) {}

  isOpen(providerId: string): boolean {
    const state = this.states.get(providerId);
    if (!state) return false;
    if (state.openUntil > Date.now()) return true;
    if (state.openUntil > 0) {
      this.states.delete(providerId);
    }
    return false;
  }

  recordSuccess(providerId: string): void {
    this.states.delete(providerId);
  }

  recordFailure(providerId: string): void {
    const current = this.states.get(providerId) ?? {
      failures: 0,
      openUntil: 0,
    };
    current.failures += 1;
    if (current.failures >= this.threshold) {
      current.openUntil = Date.now() + this.cooldownMs;
    }
    this.states.set(providerId, current);
  }
}
