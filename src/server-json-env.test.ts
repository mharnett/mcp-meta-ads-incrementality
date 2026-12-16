/**
 * server.json is the MCP Registry listing: the env vars an installer asks
 * for. They must be the ones the server reads, or a registry install starts
 * without a token, or offers a setting the server ignores.
 *
 * Two views, because neither alone covers every read:
 *  - observed: resolveCredentials and isWriteEnabled run against an env that
 *    records every key looked up (same shape as mcp-linkedin-ads
 *    tests/server-json.test.ts);
 *  - static: every env name a non-test source file reads by literal, so a read
 *    added inside a tool handler (never run here) is caught too.
 * src/auth-cli.ts is excluded from the static view: it is the separate
 * mcp-meta-ads-auth bin (META_APP_ID / META_APP_SECRET), not the server.
 *
 * Nothing here starts the server or calls Meta. The credentials file path
 * points into a temp dir that does not exist, so no real token is read.
 */
import { readdirSync, readFileSync, statSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { describe, expect, it } from 'vitest';

import { resolveCredentials } from './credentials.js';
import { isWriteEnabled } from './writeGate.js';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(SRC, '..');

interface EnvVarInput {
  name: string;
  isRequired?: boolean;
  isSecret?: boolean;
}

const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf-8'));
const listing = JSON.parse(readFileSync(path.join(ROOT, 'server.json'), 'utf-8'));
const npmPackage = (listing.packages ?? []).find(
  (p: { registryType?: string; identifier?: string }) => p.registryType === 'npm' && p.identifier === pkg.name,
);
const listed: EnvVarInput[] = npmPackage?.environmentVariables ?? [];
const listedNames = listed.map((v) => v.name).sort();

/** Run fn with process.env swapped for a recording proxy over `values`. */
function recordEnvReads(values: Record<string, string>, fn: (env: NodeJS.ProcessEnv) => void): string[] {
  const read = new Set<string>();
  const env = new Proxy(values, {
    get(target, key) {
      if (typeof key === 'string') read.add(key);
      return target[key as string];
    },
    has(target, key) {
      if (typeof key === 'string') read.add(key);
      return key in target;
    },
  }) as NodeJS.ProcessEnv;
  const real = process.env;
  try {
    process.env = env;
    fn(env);
  } finally {
    process.env = real;
  }
  return [...read].filter((k) => k.startsWith('META_')).sort();
}

const missingCredsFile = () => path.join(tmpdir(), `meta-incr-none-${process.pid}`, 'credentials.json');

/** Every META_* name the server's startup path looks up. */
function namesTheServerReads(): string[] {
  return recordEnvReads({ META_ACCESS_TOKEN: 'fake-meta-token-0001' }, (env) => {
    resolveCredentials(missingCredsFile());
    isWriteEnabled(env);
  });
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.ts$/.test(name) && !/\.test\.ts$/.test(name) ? [full] : [];
  });
}

/** Env names read by literal in server source: process.env.X, process.env["X"], envTrimmed("X"). */
function namesReadInSource(): string[] {
  const names = new Set<string>();
  const patterns = [
    /process\.env\.([A-Z][A-Z0-9_]*)/g,
    /process\.env\[\s*["'`]([A-Z][A-Z0-9_]*)["'`]\s*\]/g,
    /envTrimmed\(\s*["'`]([A-Z][A-Z0-9_]*)["'`]\s*\)/g,
  ];
  for (const file of sourceFiles(SRC)) {
    if (path.basename(file) === 'auth-cli.ts') continue;
    const text = readFileSync(file, 'utf-8');
    for (const re of patterns) for (const m of text.matchAll(re)) names.add(m[1]);
  }
  return [...names].sort();
}

describe('server.json env vars match what the server reads', () => {
  it('lists an npm package for this package with env vars', () => {
    expect(npmPackage).toBeDefined();
    expect(listed.length).toBeGreaterThan(0);
  });

  it('lists exactly the env vars the startup path reads', () => {
    const read = namesTheServerReads();
    expect(read).toContain('META_ACCESS_TOKEN');
    expect(listedNames).toEqual(read);
  });

  it('lists every env var read by name in the server source', () => {
    const read = namesReadInSource();
    expect(read).toContain('META_ACCESS_TOKEN');
    expect(read.filter((n) => !listedNames.includes(n))).toEqual([]);
  });

  it('META_ACCESS_TOKEN alone is enough to start (the listing marks nothing required)', () => {
    expect(listed.filter((v) => v.isRequired)).toEqual([]);
    let source = '';
    recordEnvReads({ META_ACCESS_TOKEN: 'fake-meta-token-0001' }, () => {
      source = resolveCredentials(missingCredsFile()).source;
    });
    expect(source).toBe('env');
  });

  it('marks every token and secret as a secret, and nothing else', () => {
    for (const v of listed) {
      expect({ name: v.name, isSecret: v.isSecret === true }).toEqual({
        name: v.name,
        isSecret: /TOKEN|SECRET/.test(v.name),
      });
    }
  });
});
