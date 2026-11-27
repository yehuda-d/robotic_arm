import type { ControlStatus } from '../../../shared/protocol';

/** Single-holder control lock; ids are client/socket ids. */
export class ControlLock {
  holder: string | null = null;

  tryClaim(id: string): boolean {
    if (this.holder === null || this.holder === id) {
      this.holder = id;
      return true;
    }
    return false;
  }

  take(id: string): void {
    this.holder = id;
  }

  release(id: string): void {
    if (this.holder === id) this.holder = null;
  }

  statusFor(id: string): ControlStatus {
    if (this.holder === null) return 'free';
    return this.holder === id ? 'mine' : 'other';
  }
}
