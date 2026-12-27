#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT, RUNTIME_ENTRIES, SKILL_NAME } from './lib/runtime.mjs';

const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DESCRIPTION_MAX = 500;

/**
 * Parse only the constrained frontmatter subset this repository uses.
 * It is intentionally not a general YAML parser: unknown syntax is an error, not a guess.
 */
export function parseFrontmatter(text) {
  const source = String(text).replace(/^\uFEFF/, '');
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source);
  if (!match) throw new Error('frontmatter missing or not closed with ---');

  const data = {};
  const lines = match[1].split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    const pair = /^([A-Za-z0-9_-]+):(?:\s+(.*))?$/.exec(line);
    if (!pair) throw new Error(`unsupported frontmatter syntax on line ${index + 2}: ${line}`);

    const [, key, rest = ''] = pair;
    if (Object.prototype.hasOwnProperty.call(data, key)) {
      throw new Error(`duplicate frontmatter key: ${key}`);
    }
    const raw = rest.trim();
    if (raw === '') {
      data[key] = '';
    } else if (raw.startsWith('"')) {
      try {
        data[key] = JSON.parse(raw);
      } catch {
        throw new Error(`invalid double-quoted value for "${key}"`);
      }
    } else if (raw.startsWith("'")) {
      if (raw.length < 2 || !raw.endsWith("'")) throw new Error(`invalid single-quoted value for "${key}"`);
      const inner = raw.slice(1, -1);
      if (inner.replace(/''/g, '').includes("'")) {
        throw new Error(`invalid single-quoted value for "${key}"`);
      }
      data[key] = inner.replace(/''/g, "'");
    } else if (raw === 'true' || raw === 'false') {
      data[key] = raw === 'true';
    } else {
      data[key] = raw;
    }
  }
  return { data, body: source.slice(match[0].length) };
}

function listMarkdown(dir, out = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listMarkdown(full, out);
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) out.push(full);
  }
  return out;
}

/** Remove same-line code spans, honoring escaped backticks and longer backtick runs. */
function stripInlineCode(line) {
  let result = '';
  let index = 0;
  while (index < line.length) {
    if (line[index] === '\\') {
      result += line.slice(index, index + 2);
      index += 2;
      continue;
    }
    if (line[index] !== '`') {
      result += line[index];
      index += 1;
      continue;
    }
    let afterOpening = index;
    while (line[afterOpening] === '`') afterOpening += 1;
    const ticks = afterOpening - index;
    let cursor = afterOpening;
    let closingEnd = -1;
    while (cursor < line.length) {
      if (line[cursor] !== '`') {
        cursor += 1;
        continue;
      }
      let runEnd = cursor;
      while (line[runEnd] === '`') runEnd += 1;
      if (runEnd - cursor === ticks) {
        closingEnd = runEnd;
        break;
      }
      cursor = runEnd;
    }
    if (closingEnd === -1) {
      result += line.slice(index, afterOpening);
      index = afterOpening;
    } else {
      result += ' '.repeat(closingEnd - index);
      index = closingEnd;
    }
  }
  return result;
}

/**
 * Best-effort Markdown masking for the constructs this repository uses:
 * fenced blocks, same-line code spans, ATX headings, indented code after
 * a paragraph break, and 4-space continuation paragraphs. It is deliberately
 * not a full CommonMark block parser (list containers, blockquotes, Setext
 * headings, and multiline code spans are not modeled). Keeps line breaks so
 * errors can cite lines.
 */
function maskCode(markdown) {
  const lines = markdown.split(/\r?\n/);
  const kept = [];
  let fence = null;
  let inParagraph = false;

  for (const line of lines) {
    if (fence) {
      const closing = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
      if (closing && closing[1][0] === fence.char && closing[1].length >= fence.length) fence = null;
      kept.push('');
      continue;
    }
    if (line.trim() === '') {
      inParagraph = false;
      kept.push('');
      continue;
    }
    const opening = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (opening) {
      const marker = opening[1];
      if (!(marker[0] === '`' && opening[2].includes('`'))) {
        fence = { char: marker[0], length: marker.length };
        kept.push('');
        continue;
      }
    }
    if (!inParagraph && /^(?: {4}|\t)/.test(line)) {
      kept.push('');
      continue;
    }
    if (/^ {0,3}#{1,6}(?:[ \t]|$)/.test(line)) {
      kept.push(stripInlineCode(line));
      inParagraph = false;
      continue;
    }
    if (/^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line)) {
      kept.push('');
      inParagraph = false;
      continue;
    }
    kept.push(stripInlineCode(line));
    inParagraph = true;
  }
  return kept.join('\n');
}

/** Case-sensitive existence check, also on case-insensitive filesystems. */
function existsExact(root, absolute) {
  let rel = path.relative(root, absolute);
  if (rel === '') return true;
  if (isOutside(root, absolute)) return false;
  let current = root;
  for (const part of rel.split(path.sep)) {
    let entries;
    try {
      entries = fs.readdirSync(current);
    } catch {
      return false;
    }
    if (!entries.includes(part)) return false;
    current = path.join(current, part);
  }
  return fs.existsSync(current);
}

/** True when child is outside parent (not a sibling whose name merely starts with ".."). */
function isOutside(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
}

/**
 * @param {string} root
 * @returns {{ errors: string[], stats: { markdownFiles: number, localLinks: number } }}
 */
export function collectValidation(root = REPO_ROOT) {
  const errors = [];
  const stats = { markdownFiles: 0, localLinks: 0 };

  const required = [
    ['file', 'SKILL.md'],
    ['file', 'README.md'],
    ['file', 'LICENSE'],
    ['file', 'CHANGELOG.md'],
    ['file', 'CONTRIBUTING.md'],
    ['file', 'SECURITY.md'],
    ['file', 'package.json'],
    ['dir', 'references'],
    ['dir', 'templates'],
    ['dir', 'adapters'],
    ['dir', 'docs'],
    ['dir', 'scripts'],
    ['dir', 'tests'],
  ];
  for (const [kind, relative] of required) {
    const absolute = path.join(root, relative);
    let ok = false;
    try {
      const stat = fs.statSync(absolute);
      ok = kind === 'dir' ? stat.isDirectory() : stat.isFile();
    } catch {
      ok = false;
    }
    if (!ok) errors.push(`required ${kind} missing: ${relative}`);
  }

  for (const entry of RUNTIME_ENTRIES) {
    if (!fs.existsSync(path.join(root, entry))) errors.push(`runtime entry missing: ${entry}`);
  }

  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    if (typeof pkg.version !== 'string' || !/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(pkg.version)) {
      errors.push('package.json: version must be semver');
    }
    if (pkg.license !== 'MIT') errors.push('package.json: license should be MIT');
    if (pkg.engines?.node !== '>=20') errors.push('package.json: engines.node should be >=20');
  } catch (error) {
    errors.push(`package.json unreadable or invalid: ${error.message}`);
  }

  const skillPath = path.join(root, 'SKILL.md');
  if (fs.existsSync(skillPath)) {
    try {
      const { data, body } = parseFrontmatter(fs.readFileSync(skillPath, 'utf8'));
      if (data.name !== SKILL_NAME) errors.push(`SKILL.md: name must be "${SKILL_NAME}"`);
      if (typeof data.name !== 'string' || !NAME_RE.test(data.name)) {
        errors.push('SKILL.md: name must be kebab-case');
      }
      if (typeof data.description !== 'string' || data.description.trim() === '') {
        errors.push('SKILL.md: description is required');
      } else if (Array.from(data.description).length > DESCRIPTION_MAX) {
        errors.push(`SKILL.md: description exceeds ${DESCRIPTION_MAX} characters`);
      }
      if (data['disable-model-invocation'] !== false) {
        errors.push('SKILL.md: disable-model-invocation must be false (dual entry: explicit /fanshoucuo plus authorized model loading)');
      }
      if (data['user-invocable'] !== true) {
        errors.push('SKILL.md: user-invocable must be true');
      }
      if (body.trim() === '') errors.push('SKILL.md: instruction body is empty');
    } catch (error) {
      errors.push(`SKILL.md: ${error.message}`);
    }
  }

  const markdownFiles = listMarkdown(root);
  stats.markdownFiles = markdownFiles.length;
  for (const file of markdownFiles) {
    const relFile = path.relative(root, file).replaceAll('\\', '/');
    const marked = maskCode(fs.readFileSync(file, 'utf8'));
    const lines = marked.split(/\r?\n/);
    const validateTarget = (target, lineNumber) => {
      if (/^(?:https?:\/\/|mailto:)/i.test(target) || target.startsWith('#')) return;
      if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(target)) {
        errors.push(`${relFile}:${lineNumber}: unsupported link scheme: ${target}`);
        return;
      }

      const filePart = target.split('#')[0];
      if (filePart === '') return;
      let decoded;
      try {
        decoded = decodeURIComponent(filePart);
      } catch {
        errors.push(`${relFile}:${lineNumber}: invalid percent-encoding in link: ${target}`);
        return;
      }
      if (decoded.includes('\\')) {
        errors.push(`${relFile}:${lineNumber}: link path must use forward slashes: ${target}`);
        return;
      }

      stats.localLinks += 1;
      const absolute = path.resolve(path.dirname(file), decoded);
      if (isOutside(root, absolute)) {
        errors.push(`${relFile}:${lineNumber}: link escapes the repository: ${target}`);
        return;
      }
      if (!existsExact(root, absolute)) {
        errors.push(`${relFile}:${lineNumber}: linked file not found (case-sensitive): ${target}`);
      }
    };

    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const definition = /^ {0,3}\[[^\]\n]+\]:[ \t]*(<[^>\n]+>|[^\s]+)/.exec(line);
      if (definition) {
        let target = definition[1];
        if (target.startsWith('<') && target.endsWith('>')) target = target.slice(1, -1);
        validateTarget(target, index + 1);
        continue;
      }

      const links = /!?\[[^\]\n]*\]\(\s*(<[^>\n]+>|[^)\s]+)(?:\s+["'][^"'\n]*["'])?\s*\)/g;
      let found;
      while ((found = links.exec(line)) !== null) {
        const bracketStart = found.index + (found[0].startsWith('!') ? 1 : 0);
        let backslashes = 0;
        for (let cursor = bracketStart - 1; cursor >= 0 && line[cursor] === '\\'; cursor -= 1) {
          backslashes += 1;
        }
        if (backslashes % 2 === 1) continue;

        let target = found[1];
        if (target.startsWith('<') && target.endsWith('>')) target = target.slice(1, -1);
        validateTarget(target, index + 1);
      }
    }
  }

  return { errors, stats };
}

export function validateRepo(root = REPO_ROOT) {
  return collectValidation(root).errors;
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
  const report = collectValidation(REPO_ROOT);
  if (report.errors.length > 0) {
    console.error(`validate: ${report.errors.length} problem(s)`);
    for (const error of report.errors) console.error(`- ${error}`);
    process.exitCode = 1;
  } else {
    console.log(
      `validate: ok — ${report.stats.markdownFiles} Markdown files, ` +
        `${report.stats.localLinks} local links, frontmatter and required files checked`,
    );
  }
}
