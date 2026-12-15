import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TOOLS } from './toolDefinitions.js';
import { WRITE_TOOLS } from './writeGate.js';

/**
 * The README is what directory listings and npm show. Its tool counts drifted
 * once (it said 21 tools after the server had 27), so pin them to the source:
 * TOOLS is what the server registers, WRITE_TOOLS is what the write gate hides.
 */
const README = readFileSync(fileURLToPath(new URL('../README.md', import.meta.url)), 'utf8').replace(/\r\n/g, '\n');

const ALL = TOOLS.map((t) => t.name);
const WRITES = ALL.filter((n) => WRITE_TOOLS.has(n));
const READS = ALL.filter((n) => !WRITE_TOOLS.has(n));

function section(heading: string): string {
  const start = README.indexOf(`\n## ${heading}\n`);
  expect(start, `README has a "## ${heading}" section`).toBeGreaterThanOrEqual(0);
  const rest = README.slice(start + heading.length + 5);
  const end = rest.search(/\n## /);
  return end === -1 ? rest : rest.slice(0, end);
}

describe('README tool counts match the registered tools', () => {
  it('Status line states the total, read and write counts', () => {
    const m = section('Status').match(
      /(\d+) tools: (\d+) read-only tools \(always available\) plus (\d+) write tools/,
    );
    expect(m, 'Status line has "N tools: R read-only tools (always available) plus W write tools"').not.toBeNull();
    const [, total, reads, writes] = m!.map(Number);
    expect({ total, reads, writes }).toEqual({
      total: ALL.length,
      reads: READS.length,
      writes: WRITES.length,
    });
  });

  it('Status section does not pin a package version (release-please bumps it)', () => {
    expect(section('Status')).not.toMatch(/\bv?\d+\.\d+\.(\d+|x)\b/);
  });

  it('Tools intro names every read tool and the write count', () => {
    const m = section('Tools').match(
      /Only the (\d+) read tools are exposed by default: (.+?)\. The other (\d+) need `META_ADS_MCP_WRITE=true`/s,
    );
    expect(m, 'Tools intro has "Only the R read tools ... The other W need"').not.toBeNull();
    const named = [...m![2].matchAll(/`(meta_ads_\w+)`/g)].map((x) => x[1]).sort();
    expect(Number(m![1])).toBe(READS.length);
    expect(named).toEqual([...READS].sort());
    expect(Number(m![3])).toBe(WRITES.length);
  });

  it('Tools table lists exactly the registered tools', () => {
    const rows = [...section('Tools').matchAll(/^\| `(meta_ads_\w+)` \|/gm)].map((x) => x[1]);
    expect(rows.length, 'no duplicate rows').toBe(new Set(rows).size);
    expect([...rows].sort()).toEqual([...ALL].sort());
  });
});
