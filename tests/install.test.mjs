import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test, { mock } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  assertSafeTarget,
  defaultSkillsRoot,
  installSkill,
  resolveTarget,
} from '../scripts/install.mjs';

const INSTALL_SCRIPT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'scripts',
  'install.mjs',
);

function makeSourceFixture(t) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'fanshoucuo-install-'));
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true }));
  const source = path.join(scratch, 'source');
  const target = path.join(scratch, 'skills', 'fanshoucuo');
  for (const directory of ['references', 'templates', 'adapters']) {
    fs.mkdirSync(path.join(source, directory), { recursive: true });
  }
  fs.writeFileSync(path.join(source, 'SKILL.md'), '---\nname: fanshoucuo\ndescription: "x"\n---\nbody\n');
  fs.writeFileSync(path.join(source, 'LICENSE'), 'MIT test fixture\n');
  fs.writeFileSync(path.join(source, 'references', 'a.md'), 'reference\n');
  fs.writeFileSync(path.join(source, 'templates', 'b.md'), 'template\n');
  fs.writeFileSync(path.join(source, 'adapters', 'c.md'), 'adapter\n');
  fs.writeFileSync(path.join(source, 'README.md'), 'not copied\n');
  fs.writeFileSync(path.join(source, 'private.txt'), 'not copied\n');
  return { scratch, source, target };
}

function siblingNames(dir) {
  return fs.readdirSync(dir).filter((name) => name.includes('.staging-') || name.includes('.backup-'));
}

function makeDirectoryLink(target, linkPath) {
  try {
    fs.symlinkSync(target, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
    return true;
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOSYS', 'UNKNOWN'].includes(error.code)) return false;
    throw error;
  }
}

test('fresh install copies only the runtime allowlist and a repeat install is unchanged', async (t) => {
  const { source, target, scratch } = makeSourceFixture(t);
  const result = await installSkill({ sourceRoot: source, target });
  assert.equal(result.status, 'installed');
  assert.equal(result.files, 5);
  assert.equal(fs.readFileSync(path.join(target, 'references', 'a.md'), 'utf8'), 'reference\n');
  assert.equal(fs.existsSync(path.join(target, 'README.md')), false);
  assert.equal(fs.existsSync(path.join(target, 'private.txt')), false);
  assert.deepEqual(siblingNames(path.dirname(target)), []);

  const again = await installSkill({ sourceRoot: source, target });
  assert.equal(again.status, 'unchanged');
  assert.equal(again.files, 5);
  assert.equal(fs.existsSync(scratch), true);
});

test('a changed target is refused without force and replaced atomically with force', async (t) => {
  const { source, target } = makeSourceFixture(t);
  await installSkill({ sourceRoot: source, target });
  fs.writeFileSync(path.join(target, 'references', 'a.md'), 'tampered\n');
  fs.writeFileSync(path.join(target, 'extra.txt'), 'extra\n');

  await assert.rejects(
    installSkill({ sourceRoot: source, target }),
    /Target already exists with different content: .*Refusing to overwrite/s,
  );
  assert.equal(fs.readFileSync(path.join(target, 'references', 'a.md'), 'utf8'), 'tampered\n');
  assert.equal(fs.existsSync(path.join(target, 'extra.txt')), true);

  const preview = await installSkill({ sourceRoot: source, target, dryRun: true });
  assert.equal(preview.status, 'would-update');
  assert.equal(preview.needsForce, true);
  assert.equal(fs.readFileSync(path.join(target, 'references', 'a.md'), 'utf8'), 'tampered\n');

  const previewForced = await installSkill({ sourceRoot: source, target, dryRun: true, force: true });
  assert.equal(previewForced.status, 'would-update');
  assert.equal(previewForced.needsForce, false);
  assert.equal(fs.readFileSync(path.join(target, 'references', 'a.md'), 'utf8'), 'tampered\n');

  const updated = await installSkill({ sourceRoot: source, target, force: true });
  assert.equal(updated.status, 'updated');
  assert.equal(fs.readFileSync(path.join(target, 'references', 'a.md'), 'utf8'), 'reference\n');
  assert.equal(fs.existsSync(path.join(target, 'extra.txt')), false);
  assert.deepEqual(siblingNames(path.dirname(target)), []);
  assert.equal((await installSkill({ sourceRoot: source, target, force: true })).status, 'unchanged');
});

test('an extra empty directory is a difference and force replaces it', async (t) => {
  const { source, target } = makeSourceFixture(t);
  await installSkill({ sourceRoot: source, target });
  const extra = path.join(target, 'unexpected-empty');
  fs.mkdirSync(extra);

  const preview = await installSkill({ sourceRoot: source, target, dryRun: true });
  assert.equal(preview.status, 'would-update');
  await assert.rejects(installSkill({ sourceRoot: source, target }), /Target already exists/);

  const updated = await installSkill({ sourceRoot: source, target, force: true });
  assert.equal(updated.status, 'updated');
  assert.equal(fs.existsSync(extra), false);
});

test('dry-run on a fresh target writes nothing', async (t) => {
  const { source, target, scratch } = makeSourceFixture(t);
  assert.equal(fs.existsSync(path.dirname(target)), false);
  const preview = await installSkill({ sourceRoot: source, target, dryRun: true });
  assert.equal(preview.status, 'would-install');
  assert.equal(fs.existsSync(path.dirname(target)), false);
  assert.equal(fs.existsSync(scratch), true);
});

test('unsafe targets are rejected before any filesystem change', async (t) => {
  const { source, target } = makeSourceFixture(t);
  await assert.rejects(installSkill({ sourceRoot: source, target: source }), /source repository or inside it/);
  await assert.rejects(
    installSkill({ sourceRoot: source, target: path.join(source, 'nested') }),
    /source repository or inside it/,
  );
  await assert.rejects(
    installSkill({ sourceRoot: source, target: path.dirname(source) }),
    /contains the source repository/,
  );
  assert.throws(
    () => assertSafeTarget(source, path.parse(path.resolve(target)).root),
    /filesystem root/,
  );
  assert.equal(fs.existsSync(target), false);
});

test('directory links cannot make the target resolve back into the source tree', async (t) => {
  const { source, target, scratch } = makeSourceFixture(t);
  const sourceAlias = path.join(scratch, 'alias-to-source');
  if (!makeDirectoryLink(source, sourceAlias)) {
    t.skip('creating a directory junction/symlink is not permitted here');
    return;
  }

  assert.throws(
    () => assertSafeTarget(source, path.join(sourceAlias, 'nested')),
    /source repository or inside it/,
  );
  await assert.rejects(
    installSkill({ sourceRoot: source, target: path.join(sourceAlias, 'nested') }),
    /source repository or inside it/,
  );
  assert.equal(fs.existsSync(path.join(source, 'nested')), false);

  const aliasRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fanshoucuo-alias-'));
  t.after(() => fs.rmSync(aliasRoot, { recursive: true, force: true }));
  const parentAlias = path.join(aliasRoot, 'parent');
  if (!makeDirectoryLink(path.dirname(source), parentAlias)) {
    t.skip('creating a second directory junction/symlink is not permitted here');
    return;
  }
  await assert.rejects(
    installSkill({ sourceRoot: source, target: path.join(parentAlias, 'source'), force: true }),
    /source repository or inside it/,
  );
  assert.equal(fs.readFileSync(path.join(source, 'README.md'), 'utf8'), 'not copied\n');
  assert.equal(fs.existsSync(target), false);
});

test('Windows UNC and device path aliases cannot bypass the source guard', { skip: process.platform !== 'win32' }, async (t) => {
  const { source, target } = makeSourceFixture(t);
  for (const host of ['localhost', '127.0.0.1']) {
    const alias = `\\\\${host}\\${source[0]}$\\${source.slice(3)}`;
    assert.throws(() => assertSafeTarget(source, alias), /UNC or device path/);
    await assert.rejects(
      installSkill({ sourceRoot: source, target: alias, force: true }),
      /UNC or device path/,
    );
    await assert.rejects(
      installSkill({ sourceRoot: source, target: path.join(alias, 'nested') }),
      /UNC or device path/,
    );
  }
  assert.throws(() => assertSafeTarget(source, `\\\\?\\${source}`), /UNC or device path/);
  assert.equal(fs.readFileSync(path.join(source, 'README.md'), 'utf8'), 'not copied\n');
  assert.equal(fs.existsSync(path.join(source, 'nested')), false);
  assert.equal(fs.existsSync(target), false);
});

test('a failed staging copy leaves the previous target and removes staging', async (t) => {
  const { source, target } = makeSourceFixture(t);
  await installSkill({ sourceRoot: source, target });
  fs.writeFileSync(path.join(source, 'references', 'a.md'), 'new version\n');

  const originalCopyFile = fsPromises.copyFile;
  let copyCalls = 0;
  const spy = mock.method(fsPromises, 'copyFile', async (...args) => {
    copyCalls += 1;
    if (copyCalls === 2) throw new Error('injected copy failure');
    return originalCopyFile(...args);
  });
  try {
    await assert.rejects(installSkill({ sourceRoot: source, target, force: true }), /injected copy failure/);
  } finally {
    spy.mock.restore();
  }
  assert.ok(copyCalls >= 2);
  assert.equal(fs.readFileSync(path.join(target, 'references', 'a.md'), 'utf8'), 'reference\n');
  assert.deepEqual(siblingNames(path.dirname(target)), []);
});

test('a staging cleanup failure is reported together with the original error', async (t) => {
  const { source, target } = makeSourceFixture(t);
  await installSkill({ sourceRoot: source, target });
  fs.writeFileSync(path.join(source, 'references', 'a.md'), 'new version\n');

  const originalCopyFile = fsPromises.copyFile;
  const originalRm = fsPromises.rm;
  let copyCalls = 0;
  const copySpy = mock.method(fsPromises, 'copyFile', async (...args) => {
    copyCalls += 1;
    if (copyCalls === 2) throw new Error('injected copy failure');
    return originalCopyFile(...args);
  });
  const rmSpy = mock.method(fsPromises, 'rm', async (candidate, ...rest) => {
    if (typeof candidate === 'string' && candidate.includes('.staging-')) {
      throw new Error('injected staging cleanup failure');
    }
    return originalRm(candidate, ...rest);
  });
  let failure;
  try {
    failure = await installSkill({ sourceRoot: source, target, force: true }).then(
      () => null,
      (error) => error,
    );
  } finally {
    copySpy.mock.restore();
    rmSpy.mock.restore();
  }
  assert.ok(failure instanceof Error);
  assert.match(failure.message, /injected copy failure/);
  assert.match(failure.message, /Staging cleanup failed/);
  assert.match(failure.message, /injected staging cleanup failure/);
  assert.ok(
    failure.message.includes(path.join(path.dirname(target), `.${path.basename(target)}.staging-`)),
  );
  assert.equal(fs.readFileSync(path.join(target, 'references', 'a.md'), 'utf8'), 'reference\n');
  assert.equal(siblingNames(path.dirname(target)).filter((name) => name.includes('.staging-')).length, 1);
});

test('a failed swap restores the previous target and removes staging', async (t) => {
  const { source, target } = makeSourceFixture(t);
  await installSkill({ sourceRoot: source, target });
  fs.writeFileSync(path.join(source, 'references', 'a.md'), 'new version\n');

  const originalRename = fsPromises.rename;
  let renameCalls = 0;
  const spy = mock.method(fsPromises, 'rename', async (...args) => {
    renameCalls += 1;
    if (renameCalls === 2) throw new Error('injected swap failure');
    return originalRename(...args);
  });
  try {
    await assert.rejects(installSkill({ sourceRoot: source, target, force: true }), /injected swap failure/);
  } finally {
    spy.mock.restore();
  }
  assert.ok(renameCalls >= 3);
  assert.equal(fs.readFileSync(path.join(target, 'references', 'a.md'), 'utf8'), 'reference\n');
  assert.deepEqual(siblingNames(path.dirname(target)), []);
});

test('a failed backup cleanup warns, keeps the backup, and leaves the new target active', async (t) => {
  const { source, target } = makeSourceFixture(t);
  await installSkill({ sourceRoot: source, target });
  fs.writeFileSync(path.join(source, 'references', 'a.md'), 'new version\n');

  const originalRm = fsPromises.rm;
  const spy = mock.method(fsPromises, 'rm', async (candidate, ...rest) => {
    if (typeof candidate === 'string' && candidate.includes('.backup-')) {
      throw new Error('injected backup cleanup failure');
    }
    return originalRm(candidate, ...rest);
  });
  let updated;
  try {
    updated = await installSkill({ sourceRoot: source, target, force: true });
  } finally {
    spy.mock.restore();
  }
  assert.equal(updated.status, 'updated');
  assert.match(updated.warning, /backup kept at/);
  assert.equal(fs.readFileSync(path.join(target, 'references', 'a.md'), 'utf8'), 'new version\n');
  assert.equal(siblingNames(path.dirname(target)).length, 1);
});

test('default roots honor DSH_HOME and fall back to the user home', () => {
  const fakeDsh = path.join(os.tmpdir(), 'fake-dsh-home');
  const fakeUser = path.join(os.tmpdir(), 'fake-user-home');
  assert.equal(defaultSkillsRoot({ DSH_HOME: fakeDsh }, fakeUser), path.join(path.resolve(fakeDsh), 'skills'));
  assert.equal(defaultSkillsRoot({ DSH_HOME: '   ' }, fakeUser), path.join(fakeUser, '.dsh', 'skills'));
  assert.equal(defaultSkillsRoot({}, fakeUser), path.join(fakeUser, '.dsh', 'skills'));
  assert.equal(
    resolveTarget({ skillsRoot: fakeDsh }),
    path.join(path.resolve(fakeDsh), 'fanshoucuo'),
  );
  assert.throws(() => resolveTarget({ target: fakeDsh, skillsRoot: fakeDsh }), /either target or skillsRoot/);
  assert.throws(() => resolveTarget({ target: '' }), /target must not be empty/);
  assert.throws(() => resolveTarget({ skillsRoot: '  ' }), /skillsRoot must not be empty/);
});

test('CLI supports help, dry-run, real install, and rejects conflicting options', (t) => {
  const skillsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fanshoucuo-cli-'));
  t.after(() => fs.rmSync(skillsRoot, { recursive: true, force: true }));

  const help = spawnSync(process.execPath, [INSTALL_SCRIPT, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage: node scripts\/install\.mjs/);
  assert.match(help.stdout, /--dry-run/);

  const preview = spawnSync(process.execPath, [INSTALL_SCRIPT, '--skills-root', skillsRoot, '--dry-run'], {
    encoding: 'utf8',
  });
  assert.equal(preview.status, 0, preview.stderr);
  assert.match(preview.stdout, /\[dry-run\] 将安装/);
  assert.equal(fs.existsSync(path.join(skillsRoot, 'fanshoucuo')), false);

  const install = spawnSync(process.execPath, [INSTALL_SCRIPT, '--skills-root', skillsRoot], { encoding: 'utf8' });
  assert.equal(install.status, 0, install.stderr);
  assert.match(install.stdout, /已安装/);
  assert.equal(fs.existsSync(path.join(skillsRoot, 'fanshoucuo', 'SKILL.md')), true);

  fs.appendFileSync(path.join(skillsRoot, 'fanshoucuo', 'SKILL.md'), '\nchanged locally\n');
  const wouldUpdate = spawnSync(process.execPath, [INSTALL_SCRIPT, '--skills-root', skillsRoot, '--dry-run'], {
    encoding: 'utf8',
  });
  assert.equal(wouldUpdate.status, 0, wouldUpdate.stderr);
  assert.match(wouldUpdate.stdout, /\[dry-run\] 将更新/);
  assert.match(wouldUpdate.stdout, /需要 --force/);
  const wouldUpdateForced = spawnSync(
    process.execPath,
    [INSTALL_SCRIPT, '--skills-root', skillsRoot, '--dry-run', '--force'],
    { encoding: 'utf8' },
  );
  assert.equal(wouldUpdateForced.status, 0, wouldUpdateForced.stderr);
  assert.match(wouldUpdateForced.stdout, /\[dry-run\] 将更新/);
  assert.doesNotMatch(wouldUpdateForced.stdout, /需要 --force/);

  const conflict = spawnSync(
    process.execPath,
    [INSTALL_SCRIPT, '--skills-root', skillsRoot, '--target', path.join(skillsRoot, 'elsewhere')],
    { encoding: 'utf8' },
  );
  assert.equal(conflict.status, 1);
  assert.match(conflict.stderr, /either target or skillsRoot/);
});
