/**
 * Order of account deletion. Pure: the side effects are injected.
 *
 * Every step is idempotent, so a failed deletion can simply be run again. The
 * first failing required step stops the run, which guarantees that the identity
 * (needed to retry) is only removed after the data is gone.
 */

export interface AccountDeletionOperations {
  cancelBilling(): Promise<void>;
  removeUnpublishedSubmissions(): Promise<void>;
  removeStars(): Promise<void>;
  removeMemberships(): Promise<void>;
  removePlaylists(): Promise<void>;
  removeMasses(): Promise<void>;
  scrubModerationData(): Promise<void>;
  scrubLogs(): Promise<void>;
  anonymizeUser(): Promise<void>;
  deleteIdentity(): Promise<void>;
  unlinkIdentity(): Promise<void>;
}

export const ACCOUNT_DELETION_ORDER: ReadonlyArray<keyof AccountDeletionOperations> = [
  'cancelBilling',
  'removeUnpublishedSubmissions',
  'removeStars',
  'removeMemberships',
  'removePlaylists',
  'removeMasses',
  'scrubModerationData',
  'scrubLogs',
  'anonymizeUser',
  'deleteIdentity',
  'unlinkIdentity',
];

/** Steps whose failure is reported but does not stop the deletion. */
const BEST_EFFORT = new Set<keyof AccountDeletionOperations>(['scrubLogs']);

export class AccountDeletionError extends Error {
  constructor(readonly step: keyof AccountDeletionOperations, readonly cause: unknown) {
    super(`Account deletion failed at ${step}`);
    this.name = 'AccountDeletionError';
  }
}

export async function runAccountDeletion(operations: AccountDeletionOperations): Promise<{ warnings: string[] }> {
  const warnings: string[] = [];
  for (const step of ACCOUNT_DELETION_ORDER) {
    try {
      await operations[step]();
    } catch (error) {
      if (!BEST_EFFORT.has(step)) throw new AccountDeletionError(step, error);
      warnings.push(step);
    }
  }
  return { warnings };
}
