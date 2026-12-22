#!/usr/bin/env node
import fs from 'node:fs/promises';
import { lstatSync, realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT, RUNTIME_ENTRIES, SKILL_NAME } from './lib/runtime.mjs';

/**
 * The default DSH skills root: $DSH_HOME/skills, otherwise ~/.dsh/skills.
 */
export function defaultSkillsRoot(env = process.env, homedir = os.homedir()) {
  const home = typeof env.DSH_HOME === 'string' && env.DSH_HOME.trim() !== ''
    ? path.resolve(env.DSH_HOME)
    : path.join(homedir, '.dsh');
  return path.join(home, 'skills');
}

export function resolveTarget({ target, skillsRoot } = {}) {
  if (target !== undefined && skillsRoot !== undefined) {
    throw new Error('Use either target or skillsRoot, not both');
  }
  if (target !== undefined) {
    if (typeof target !== 'string' || target.trim() === '') throw new Error('target must not be empty');
    return path.resolve(target);
  }
  if (skillsRoot !== undefined) {
    if (typeof skillsRoot !== 'string' || skillsRoot.trim() === '') {
      throw new Error('skillsRoot must not be empty');
    }
    return path.join(path.resolve(skillsRoot), SKILL_NAME);
  }
  return path.join(path.resolve(defaultSkillsRoot()), SKILL_NAME);
}

function toNative(root, relative) {
  return path.join(root, ...relative.split('/'));
}

async function listRuntimeFiles(sourceRoot) {
  const files = [];

  async function walk(dir, prefix) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const relative = `${prefix}/${entry.name}`;
      const absolute = path.join(dir, entry.name);
      const stat = await fs.lstat(absolute);
      if (stat.isSymbolicLink()) throw new Error(`Refusing symlink in runtime source: ${relative}`);
      if (stat.isDirectory()) await walk(absolute, relative);
      else if (stat.isFile()) files.push(relative);
      else throw new Error(`Unsupported runtime source entry: ${relative}`);
    }
  }

  for (const entry of RUNTIME_ENTRIES) {
    const absolute = path.join(sourceRoot, entry);
    let stat;
    try {
      stat = await fs.lstat(absolute);
    } catch (error) {
      if (error.code === 'ENOENT') throw new Error(`Missing runtime entry: ${entry}`);
      throw error;
    }
    if (stat.isSymbolicLink()) throw new Error(`Refusing symlink in runtime source: ${entry}`);
    if (entry === 'SKILL.md' || entry === 'LICENSE') {
      if (!stat.isFile()) throw new Error(`Runtime entry must be a file: ${entry}`);
      files.push(entry);
    } else {
      if (!stat.isDirectory()) throw new Error(`Runtime entry must be a directory: ${entry}`);
      await walk(absolute, entry);
    }
  }
  return files.sort();
}

/** Return sorted relative files and directories under dir, or null if the tree contains anything unusual. */
async function listAllEntries(dir) {
  const files = [];
  const directories = [];

  async function walk(current, prefix) {
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      return false;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const absolute = path.join(current, entry.name);
      const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
      const stat = await fs.lstat(absolute);
      if (stat.isSymbolicLink() || (!stat.isFile() && !stat.isDirectory())) return false;
      if (stat.isDirectory()) {
        directories.push(relative);
        if (!(await walk(absolute, relative))) return false;
      } else {
        files.push(relative);
      }
    }
    return true;
  }

  if (!(await walk(dir, ''))) return null;
  files.sort();
  directories.sort();
  return { files, directories };
}

function parentDirectories(files) {
  const directories = new Set();
  for (const file of files) {
    const parts = file.split('/');
    for (let index = 1; index < parts.length; index += 1) {
      directories.add(parts.slice(0, index).join('/'));
    }
  }
  return [...directories].sort();
}

async function digestTree(root, relativeFiles) {
  const hash = crypto.createHash('sha256');
  for (const relative of relativeFiles) {
    hash.update(relative, 'utf8');
    hash.update('\0');
    hash.update(await fs.readFile(toNative(root, relative)));
    hash.update('\0');
  }
  return hash.digest('hex');
}

function sameList(left, right) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/**
 * Resolve the real path of the nearest existing ancestor and append the missing tail.
 * Any existing parent junction/symlink is therefore visible to the containment checks.
 */
function canonicalPath(input) {
  const absolute = path.resolve(input);
  if (process.platform === 'win32' && /^[\\/]{2}/.test(absolute)) {
    // An admin-share alias (for example \\localhost\C$\...) can name the same
    // directory as C:\... while path.relative() sees two unrelated roots.
    // We cannot prove overlap for UNC/device namespaces, so refuse them.
    throw new Error(`Refusing Windows UNC or device path (filesystem identity is ambiguous): ${absolute}`);
  }
  const suffix = [];
  let probe = absolute;
  for (;;) {
    try {
      const real = realpathSync.native(probe);
      const resolved = suffix.length === 0 ? real : path.join(real, ...suffix.reverse());
      // Re-check after resolution: a directory link could lead to a UNC path
      // even when the user-supplied spelling was a local drive path.
      if (process.platform === 'win32' && /^[\\/]{2}/.test(resolved)) {
        throw new Error(`Refusing Windows UNC or device path (filesystem identity is ambiguous): ${resolved}`);
      }
      return resolved;
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
    }
    try {
      const stat = lstatSync(probe);
      if (stat.isSymbolicLink()) {
        throw new Error(`Refusing path through an unresolved symbolic link: ${probe}`);
      }
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
    }
    const parent = path.dirname(probe);
    if (parent === probe) return absolute;
    suffix.push(path.basename(probe));
    probe = parent;
  }
}

export function assertSafeTarget(sourceRoot, target) {
  const lexicalTarget = path.resolve(target);
  if (lexicalTarget === path.parse(lexicalTarget).root) {
    throw new Error('Refusing filesystem root as target');
  }
  const source = canonicalPath(sourceRoot);
  const destination = canonicalPath(lexicalTarget);
  if (!isOutside(source, destination)) {
    throw new Error('Refusing target that is the source repository or inside it');
  }
  if (!isOutside(destination, source)) {
    throw new Error('Refusing target that contains the source repository');
  }
}

function isOutside(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
}

/**
 * Copy the runtime snapshot. No force: a different existing target is refused.
 * With force: old copy is moved aside, the new one is swapped in, and failures restore the old one.
 */
export async function installSkill({
  sourceRoot = REPO_ROOT,
  target,
  force = false,
  dryRun = false,
} = {}) {
  if (!target || typeof target !== 'string') throw new Error('Missing install target');
  const source = path.resolve(sourceRoot);
  const destination = path.resolve(target);
  assertSafeTarget(source, destination);

  const files = await listRuntimeFiles(source);
  const expectedDirectories = parentDirectories(files);
  const sourceDigest = await digestTree(source, files);

  let existing = null;
  try {
    existing = await fs.lstat(destination);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  if (existing) {
    let identical = false;
    if (existing.isDirectory()) {
      const installed = await listAllEntries(destination);
      if (
        installed &&
        sameList(installed.files, files) &&
        sameList(installed.directories, expectedDirectories)
      ) {
        identical = (await digestTree(destination, files)) === sourceDigest;
      }
    }
    if (identical) return { status: 'unchanged', target: destination, files: files.length, dryRun };
    if (dryRun) {
      return {
        status: 'would-update',
        target: destination,
        files: files.length,
        dryRun: true,
        needsForce: !force,
      };
    }
    if (!force) {
      throw new Error(
        `Target already exists with different content: ${destination}\n` +
          'Refusing to overwrite. Re-run with --force only after checking the target is safe to replace.',
      );
    }
  } else if (dryRun) {
    return { status: 'would-install', target: destination, files: files.length, dryRun: true };
  }

  const parent = path.dirname(destination);
  await fs.mkdir(parent, { recursive: true });
  assertSafeTarget(source, destination);
  let staging = await fs.mkdtemp(path.join(parent, `.${path.basename(destination)}.staging-`));
  let backup = null;
  let warning;

  try {
    for (const relative of files) {
      const output = toNative(staging, relative);
      await fs.mkdir(path.dirname(output), { recursive: true });
      await fs.copyFile(toNative(source, relative), output);
    }
    if ((await digestTree(staging, files)) !== sourceDigest) {
      throw new Error('Staged copy did not match the source snapshot; nothing was installed');
    }

    if (!existing) {
      assertSafeTarget(source, destination);
      await fs.rename(staging, destination);
      staging = null;
      return { status: 'installed', target: destination, files: files.length, dryRun: false };
    }

    backup = path.join(
      parent,
      `.${path.basename(destination)}.backup-${process.pid}-${crypto.randomBytes(4).toString('hex')}`,
    );
    assertSafeTarget(source, destination);
    await fs.rename(destination, backup);
    try {
      await fs.rename(staging, destination);
      staging = null;
    } catch (error) {
      try {
        await fs.rename(backup, destination);
        backup = null;
      } catch (rollbackError) {
        throw new Error(
          `Install failed (${error.message}) and rollback failed (${rollbackError.message}); ` +
            `previous copy is at ${backup}`,
        );
      }
      throw error;
    }

    try {
      await fs.rm(backup, { recursive: true, force: true });
    } catch (error) {
      warning = `Old copy could not be removed; backup kept at ${backup}: ${error.message}`;
    }
    const result = { status: 'updated', target: destination, files: files.length, dryRun: false };
    if (warning) result.warning = warning;
    return result;
  } catch (error) {
    if (staging) {
      try {
        await fs.rm(staging, { recursive: true, force: true });
      } catch (cleanupError) {
        const detail =
          `Staging cleanup failed; leftover directory may remain at ${staging}: ${cleanupError.message}`;
        if (error instanceof Error) {
          error.message += `\n${detail}`;
        } else {
          throw new Error(`${String(error)}\n${detail}`);
        }
      }
    }
    throw error;
  }
}

function usage() {
  return [
    'Usage: node scripts/install.mjs [options]',
    '',
    'Install the runtime files of this skill as a snapshot.',
    '',
    'Options:',
    '  --dry-run               Show what would happen; do not write anything',
    '  --force                 Replace a different existing target (keeps a temporary backup)',
    '  --skills-root <dir>     Install to <dir>/fanshoucuo',
    '  --target <dir>          Install to this exact skill directory',
    '  -h, --help              Show this help',
    '',
    'Default target: $DSH_HOME/skills/fanshoucuo, or ~/.dsh/skills/fanshoucuo when DSH_HOME is unset.',
    '--skills-root and --target cannot be used together.',
  ].join('\n');
}

function isDirectRun() {
  if (!process.argv[1]) return false;
  try {
    return pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
  } catch {
    return false;
  }
}

if (isDirectRun()) {
  let values;
  try {
    ({ values } = parseArgs({
      args: process.argv.slice(2),
      options: {
        'dry-run': { type: 'boolean' },
        force: { type: 'boolean' },
        'skills-root': { type: 'string' },
        target: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch (error) {
    console.error(`install: ${error.message}\n\n${usage()}`);
    process.exitCode = 1;
  }

  if (values) {
    if (values.help) {
      console.log(usage());
    } else {
      try {
        const target = resolveTarget({ target: values.target, skillsRoot: values['skills-root'] });
        const result = await installSkill({
          target,
          force: values.force === true,
          dryRun: values['dry-run'] === true,
        });
        const text = {
          installed: `已安装 → ${result.target}（${result.files} 个文件）`,
          updated: `已更新 → ${result.target}（${result.files} 个文件）`,
          unchanged: `已是相同内容，无需改动 → ${result.target}`,
          'would-install': `[dry-run] 将安装 → ${result.target}（${result.files} 个文件）`,
          'would-update': `[dry-run] 将更新 → ${result.target}（${result.files} 个文件${result.needsForce ? '；需要 --force' : ''}）`,
        }[result.status];
        console.log(text);
        if (result.warning) console.warn(`warning: ${result.warning}`);
      } catch (error) {
        console.error(`install: ${error.message}`);
        process.exitCode = 1;
      }
    }
  }
}
