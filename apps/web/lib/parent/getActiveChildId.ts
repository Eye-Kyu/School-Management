import { cookies } from 'next/headers';
import { ACTIVE_CHILD_COOKIE } from './activeChild';

/** Server components only: the parent's saved child choice, if any. */
export function getSavedChildId(): string | undefined {
  return cookies().get(ACTIVE_CHILD_COOKIE)?.value;
}
