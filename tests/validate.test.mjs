import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  collectValidation,
  parseFrontmatter,
  validateRepo,
} from '../scripts/validate.mjs';
import { REPO_ROOT } from '../scripts/lib/runtime.mjs';

function copyRepository(t) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'fanshoucuo-validate-'));
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true }));
  const root = path.join(scratch, 'repo');
  fs.cpSync(REPO_ROOT, root, {
    recursive: true,
    filter(source) {
      return !['.git', 'node_modules'].includes(path.basename(source));
    },
  });
  return root;
}

function append(root, relative, text) {
  const file = path.join(root, ...relative.split('/'));
  fs.appendFileSync(file, text, 'utf8');
}

test('frontmatter parser accepts the constrained format and rejects malformed input', () => {
  const parsed = parseFrontmatter(
    '---\n' +
      'name: sample-skill\n' +
      'description: "a \\"quoted\\" description"\n' +
      'flag: true\n' +
      "single: 'it''s fine'\n" +
      '---\n' +
      'body text\n',
  );
  assert.equal(parsed.data.name, 'sample-skill');
  assert.equal(parsed.data.description, 'a "quoted" description');
  assert.equal(parsed.data.flag, true);
  assert.equal(parsed.data.single, "it's fine");
  assert.equal(parsed.body, 'body text\n');
  assert.throws(() => parseFrontmatter('no frontmatter'), /frontmatter missing/);
  assert.throws(() => parseFrontmatter('---\nname: x\nbody'), /frontmatter missing or not closed/);
  assert.throws(() => parseFrontmatter('---\nname: x\ndescription: "unterminated\n---\nbody'), /double-quoted/);
});

test('frontmatter parser rejects duplicate keys and unescaped single quotes', () => {
  assert.throws(
    () => parseFrontmatter("---\nname: 'a'b'\ndescription: x\n---\nbody\n"),
    /invalid single-quoted value/,
  );
  assert.throws(
    () => parseFrontmatter('---\nname: a\nname: b\ndescription: x\n---\nbody\n'),
    /duplicate frontmatter key/,
  );
  const parsed = parseFrontmatter("---\nname: x\ndescription: 'it''s fine'\n---\nbody\n");
  assert.equal(parsed.data.description, "it's fine");
});

test('the current repository passes its own validator', () => {
  assert.deepEqual(validateRepo(REPO_ROOT), []);
  const report = collectValidation(REPO_ROOT);
  assert.ok(report.stats.markdownFiles >= 15);
  assert.ok(report.stats.localLinks >= 20);
});

test('local Markdown validation is case-sensitive and ignores fenced examples', (t) => {
  const root = copyRepository(t);
  append(root, 'README.md', '\n```md\n[example only](does-not-exist.md)\n```\n');
  append(root, 'README.md', '\n    [indented code](does-not-exist.md)\n');
  append(root, 'README.md', '\n\\[escaped bracket](does-not-exist.md)\n');
  append(
    root,
    'README.md',
    '\n```md\n```not-a-closing-fence\n[still inside the fence](does-not-exist.md)\n```\n',
  );
  assert.deepEqual(validateRepo(root), []);

  append(root, 'README.md', '\n[wrong case](docs/Architecture.md)\n');
  const errors = validateRepo(root);
  assert.ok(errors.some((error) => error.includes('linked file not found (case-sensitive): docs/Architecture.md')));
});

test('validator does not hide links in indented paragraph continuations or escaped-backtick text', (t) => {
  const indented = copyRepository(t);
  append(indented, 'README.md', '\nparagraph continues here\n    [indented continuation link](docs/NOPE.md)\n');
  assert.ok(
    validateRepo(indented).some((error) => error.includes('linked file not found (case-sensitive): docs/NOPE.md')),
  );

  const escaped = copyRepository(t);
  append(escaped, 'README.md', "\n\\`[inside escaped backticks](docs/NOPE.md)\\`\n");
  assert.ok(validateRepo(escaped).some((error) => error.includes('docs/NOPE.md')));

  const actualCode = copyRepository(t);
  append(actualCode, 'README.md', '\n`[real inline code](docs/NOPE.md)` and\n\nparagraph\n');
  append(actualCode, 'README.md', '    [still part of the paragraph](docs/architecture.md)\n');
  assert.deepEqual(validateRepo(actualCode), []);
});

test('validator checks reference definitions and rejects Windows-only link separators', (t) => {
  const root = copyRepository(t);
  append(root, 'README.md', '\n[reference link][d]\n\n[d]: docs/DOES-NOT-EXIST.md\n');
  const errors = validateRepo(root);
  assert.ok(errors.some((error) => error.includes('linked file not found (case-sensitive): docs/DOES-NOT-EXIST.md')));

  const rootWithBackslash = copyRepository(t);
  append(rootWithBackslash, 'README.md', '\n[windows path](docs\\architecture.md)\n');
  const separatorErrors = validateRepo(rootWithBackslash);
  assert.ok(separatorErrors.some((error) => error.includes('link path must use forward slashes')));

  const valid = copyRepository(t);
  append(valid, 'README.md', '\n[valid reference][v]\n\n[v]: docs/architecture.md\n');
  assert.deepEqual(validateRepo(valid), []);
});

test('validator reports missing required files, escaping links, and the invocation contract', (t) => {
  const root = copyRepository(t);
  append(root, 'README.md', '\n[outside](../outside.md)\n');
  fs.rmSync(path.join(root, 'SECURITY.md'));
  const skillPath = path.join(root, 'SKILL.md');
  fs.writeFileSync(
    skillPath,
    fs.readFileSync(skillPath, 'utf8').replace('disable-model-invocation: false', 'disable-model-invocation: true'),
  );

  const errors = validateRepo(root);
  assert.ok(errors.some((error) => error.includes('link escapes the repository: ../outside.md')));
  assert.ok(errors.some((error) => error.includes('required file missing: SECURITY.md')));
  assert.ok(errors.some((error) => error.includes('disable-model-invocation must be false')));
});

test('validator rejects a non-kebab-case skill name', (t) => {
  const root = copyRepository(t);
  const skillPath = path.join(root, 'SKILL.md');
  const original = fs.readFileSync(skillPath, 'utf8');
  fs.writeFileSync(skillPath, original.replace('name: fanshoucuo', 'name: Fan_Shou_Cuo'));
  const errors = validateRepo(root);
  assert.ok(errors.some((error) => error.includes('name must be "fanshoucuo"')));
  assert.ok(errors.some((error) => error.includes('name must be kebab-case')));
});
