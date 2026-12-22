import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The directory name and skill frontmatter name. */
export const SKILL_NAME = 'fanshoucuo';

/**
 * Files and directories copied into the installed skill.
 * Keep this list deliberately small: the install is a runtime snapshot, not a repo mirror.
 */
export const RUNTIME_ENTRIES = Object.freeze([
  'SKILL.md',
  'LICENSE',
  'references',
  'templates',
  'adapters',
]);

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
