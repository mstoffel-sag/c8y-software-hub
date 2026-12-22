/** One package a bulk add or removal could not handle. */
export interface BulkFailure {
  label: string;
  error: unknown;
}

/** Names listed per reason; the rest is counted. */
const MAX_NAMES = 5;

/** HTTP status of an error: HubError has it itself, the platform client puts it in `res`. */
function statusOf(e: unknown): number | undefined {
  const err = e as { status?: number; res?: { status?: number } } | undefined;
  return err?.status ?? err?.res?.status;
}

/** The server no longer accepts this session, so every further request would fail the same way. */
export const isSignedOut = (e: unknown) => statusOf(e) === 401;

function reasonOf(e: unknown): string {
  const err = e as { data?: { message?: string }; message?: string } | undefined;
  return err?.data?.message ?? err?.message ?? 'unknown error';
}

/** One message for all failures: each reason once, with the packages it applies to. */
export function bulkErrorText(action: 'add' | 'remove' | 'pin' | 'unpin', failures: BulkFailure[]): string {
  const n = failures.length === 1 ? '1 package' : `${failures.length} packages`;
  if (failures.some((f) => isSignedOut(f.error))) {
    return `Could not ${action} ${n}, because you are no longer signed in. Reload the page, sign in and try again.`;
  }
  const byReason = new Map<string, string[]>();
  for (const f of failures) {
    const reason = reasonOf(f.error);
    byReason.set(reason, [...(byReason.get(reason) ?? []), f.label]);
  }
  const parts = [...byReason].map(([reason, labels]) => {
    const more = labels.length - MAX_NAMES;
    return `${labels.slice(0, MAX_NAMES).join(', ')}${more > 0 ? ` and ${more} more` : ''}: ${reason}`;
  });
  return `Could not ${action} ${n}. ${parts.join('; ')}`;
}
