export class RateLimiter {
    private store = new Map<string, number[]>();
    
    constructor(private limit: number, private windowMs: number) {}

    async check(key: string): Promise<{success: boolean, throttled: boolean, remaining: number}> {
        const now = Date.now();
        const attempts = this.store.get(key) ?? [];
        
        // Remove expired attempts
        const validAttempts = attempts.filter(timestamp => now - timestamp < this.windowMs);
        if (validAttempts.length !== attempts.length) {
            this.store.set(key, validAttempts);
        }

        return {
            success: validAttempts.length < this.limit,
            throttled: validAttempts.length >= this.limit,
            remaining: Math.max(0, this.limit - validAttempts.length),
        };
    }

    async recordFailure(key: string): Promise<void> {
        const now = Date.now();
        const attempts = this.store.get(key) ?? [];
        const validAttempts = attempts.filter(timestamp => now - timestamp < this.windowMs);
        validAttempts.push(now);
        this.store.set(key, validAttempts);
    }

    async recordSuccess(key: string): Promise<void> {
        this.store.delete(key);
    }
}