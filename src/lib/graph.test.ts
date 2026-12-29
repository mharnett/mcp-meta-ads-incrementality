import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { GRAPH_VERSION, GRAPH_BASE } from './graph.js';

describe('Meta Graph API version — single source of truth', () => {
  it('GRAPH_VERSION is a well-formed Graph version', () => {
    expect(GRAPH_VERSION).toMatch(/^v\d+\.0$/);
  });

  it('GRAPH_BASE derives from GRAPH_VERSION', () => {
    expect(GRAPH_BASE).toBe(`https://graph.facebook.com/${GRAPH_VERSION}`);
  });

  it('GRAPH_VERSION is pinned to v27.0 per the v24-to-v27 changelog audit', () => {
    // docs/marketing-api-version-audit.md covers every version crossed. One change
    // breaks a write this MCP makes (lookalike_spec.country, rejected from v27.0).
    // Extend the audit before changing this pin.
    expect(GRAPH_VERSION).toBe('v27.0');
  });

  it('the installed business SDK calls the same version as GRAPH_VERSION', async () => {
    // Insights go through the SDK, everything else through GRAPH_BASE. The SDK
    // major is the version it calls, so the two pins must move together.
    const { FacebookAdsApi } = (await import('facebook-nodejs-business-sdk')) as unknown as {
      FacebookAdsApi: { VERSION: string };
    };
    expect(FacebookAdsApi.VERSION).toBe(GRAPH_VERSION);
  });

  it('auth-cli imports the shared version and hardcodes no Graph version of its own', () => {
    // Regression guard for the v24.0-vs-v22.0 drift: auth-cli previously pinned
    // its own META_GRAPH_VERSION = "v24.0" while data calls used v22.0. No module
    // may carry its own Graph-version literal; all must derive from GRAPH_VERSION.
    const src = readFileSync(new URL('../auth-cli.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/["'`]v\d+\.0["'`]/);
    expect(src).toMatch(/import[^;]*\bGRAPH_VERSION\b[^;]*from ['"]\.\/lib\/graph/);
  });
});
