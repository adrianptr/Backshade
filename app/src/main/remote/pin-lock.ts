/**
 * Protection of the PIN against guessing over the network: after some wrong
 * PINs the address that typed them is locked, and after many every address.
 */

// Wrong PINs before an address, and before every address, is locked
const ADDRESS_ATTEMPTS = 5;
const TOTAL_ATTEMPTS = 30;
const LOCK_MS = 5 * 60 * 1000;
const WRONG_PIN_DELAY_MS = 600;

export class PinLock {
    private readonly failures = new Map<string, number>();
    private readonly locked = new Map<string, number>();
    private totalFailures = 0;
    private totalLockedUntil = 0;

    isLocked(address: string): boolean {
        const now = Date.now();
        return now < this.totalLockedUntil || now < (this.locked.get(address) ?? 0);
    }

    /** Counts a wrong PIN and waits a little, so that PINs cannot be tried quickly */
    async fail(address: string): Promise<void> {
        const count = (this.failures.get(address) ?? 0) + 1;
        this.failures.set(address, count);
        this.totalFailures += 1;
        if (count >= ADDRESS_ATTEMPTS) {
            this.failures.delete(address);
            this.locked.set(address, Date.now() + LOCK_MS);
        }
        if (this.totalFailures >= TOTAL_ATTEMPTS) {
            this.totalFailures = 0;
            this.totalLockedUntil = Date.now() + LOCK_MS;
        }
        await new Promise((resolve) => setTimeout(resolve, WRONG_PIN_DELAY_MS));
    }

    succeed(address: string): void {
        this.failures.delete(address);
    }
}
