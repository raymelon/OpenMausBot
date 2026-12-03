export class LocalVmIdleTimer {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastActivityAt = 0;
  private idleMs: number;
  private autoStop: boolean;
  private readonly isBusy: () => boolean;
  private readonly suspend: () => Promise<void>;

  constructor(idleMs: number, isBusy: () => boolean, suspend: () => Promise<void>, autoStop = true) {
    this.idleMs = checkedIdleMs(idleMs);
    this.isBusy = isBusy;
    this.suspend = suspend;
    this.autoStop = autoStop;
  }

  touch(): void {
    this.lastActivityAt = Date.now();
    if (!this.autoStop) return;
    this.arm(this.idleMs);
  }

  cancel(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Off disarms; on counts from the flip, not from the last activity. */
  setAutoStop(enabled: boolean): void {
    this.autoStop = enabled;
    if (enabled) this.touch();
    else this.cancel();
  }

  setIdleMs(idleMs: number): void {
    this.idleMs = checkedIdleMs(idleMs);
    if (!this.autoStop) {
      this.cancel();
      return;
    }
    if (!this.timer) return;
    this.arm(Math.max(0, this.lastActivityAt + this.idleMs - Date.now()));
  }

  private arm(delayMs: number): void {
    this.cancel();
    this.timer = setTimeout(() => void this.expire(), delayMs);
    this.timer.unref?.();
  }

  private async expire(): Promise<void> {
    this.timer = null;
    if (this.isBusy()) {
      this.touch();
      return;
    }
    try {
      await this.suspend();
    } catch {
      this.touch();
    }
  }
}

function checkedIdleMs(idleMs: number): number {
  if (!Number.isFinite(idleMs) || idleMs <= 0) throw new Error("Local VM idle timeout must be positive");
  return idleMs;
}
