import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * What a spawned test server gets on top of the SDK's default environment: a
 * fake System User token (so no cached OAuth file is read) and a throwaway
 * HOME, so nothing under the real home directory is touched.
 */
export function fakeEnv(): Record<string, string> {
  const home = mkdtempSync(join(tmpdir(), "mcp-meta-ads-wire-"));
  return { HOME: home, USERPROFILE: home, META_ACCESS_TOKEN: "FAKE_TEST_TOKEN_not_a_real_credential" };
}
