export class TokenBucketRateLimiter {
  private tokens: number;
  private lastRefillMs: number;

  constructor(
    private readonly capacity: number = 5,
    private readonly refillPerSecond: number = 5
  ) {
    this.tokens = capacity;
    this.lastRefillMs = Date.now();
  }

  private refill(): void {
    const now = Date.now();
    const elapsedSeconds = (now - this.lastRefillMs) / 1000;
    if (elapsedSeconds <= 0) return;

    const added = elapsedSeconds * this.refillPerSecond;
    this.tokens = Math.min(this.capacity, this.tokens + added);
    this.lastRefillMs = now;
  }

  /**
   * Attempts to consume up to `requested` whole tokens.
   * Returns the actual number of tokens acquired (0..requested).
   */
  tryConsume(requested: number = 1): number {
    this.refill();
    const available = Math.floor(this.tokens);
    if (available <= 0) {
      return 0;
    }

    const granted = Math.min(requested, available);
    this.tokens -= granted;
    return granted;
  }

  getAvailableTokens(): number {
    this.refill();
    return Math.floor(this.tokens);
  }
}

// Default: max 5 outbound messages per second
export const outboundRateLimiter = new TokenBucketRateLimiter(5, 5);
