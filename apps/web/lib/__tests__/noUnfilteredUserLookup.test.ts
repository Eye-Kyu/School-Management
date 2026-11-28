import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

// users_select_same_school lets every signed-in user read every user row in
// their school, so `from('users').select(...).maybeSingle()` with no filter
// returns no row (PostgREST refuses more than one) in any real school. Nine
// call sites did this; permission slips, substitute grants, report-card
// comments and the gradebook silently lost the current user. Use
// getCurrentUserRow() from lib/supabase/currentUser instead.
const ROOT = join(__dirname, '..', '..');
const DIRS = ['app', 'components', 'lib'];
const PATTERN = /from\(['"]users['"]\)\s*\.select\([^)]*\)\s*\.(maybeSingle|single)\(\)/;

function* sourceFiles(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name !== 'node_modules' && name !== '__tests__') yield* sourceFiles(p);
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) {
      yield p;
    }
  }
}

describe('current-user lookups', () => {
  it('never read the users table without filtering to the signed-in user', () => {
    const offenders: string[] = [];
    for (const dir of DIRS) {
      for (const file of sourceFiles(join(ROOT, dir))) {
        if (PATTERN.test(readFileSync(file, 'utf8'))) offenders.push(relative(ROOT, file));
      }
    }
    expect(offenders).toEqual([]);
  });
});
