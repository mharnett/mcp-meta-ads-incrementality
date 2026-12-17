import { registerMcpTests, suitesFor } from "@drak-marketing/mcp-test-harness";
import type { McpServerConfig } from "@drak-marketing/mcp-test-harness";
import { describe, expect, it } from "vitest";
import { WRITE_TOOLS } from "./writeGate.js";
import { fileURLToPath } from "url";
import path from "path";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const config: McpServerConfig = {
  name: "mcp-meta-ads-incrementality",
  repoRoot: path.resolve(__dirname, ".."),
  toolPrefix: "meta_ads_",
  minTools: 1,
  requiredTools: ["meta_ads_insights_incrementality"],
  binEntries: { "mcp-meta-ads-incrementality": "dist/index.js", "mcp-meta-ads-auth": "dist/auth-cli.js" },
  hasAuthCli: true,
  authCliBin: "dist/auth-cli.js",
  hasCredentials: true,
  hasResilience: false,
  hasPlatform: true,
  requiredEnvVars: ["META_ACCESS_TOKEN"],
  envPrefix: "META_",
  // Read mode: the built server, started without META_ADS_MCP_WRITE, must
  // list no write tool (by name verb, annotations or WRITE_TOOLS); with it on,
  // it must list one, or the read-mode pass proved nothing.
  readMode: {
    writeEnv: { META_ADS_MCP_WRITE: "true" },
    writeTools: WRITE_TOOLS,
  },
};

registerMcpTests(config);

// vitest does not typecheck: on a harness without the read-mode suite the
// readMode key above would be ignored and the run would still be green.
describe("harness wiring", () => {
  it("registers the read-mode suite", () => {
    expect(suitesFor(config).map(([name]) => name)).toContain("read-mode");
  });
});
