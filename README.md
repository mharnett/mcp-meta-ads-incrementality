# mcp-meta-ads-incrementality

[![npm version](https://img.shields.io/npm/v/mcp-meta-ads-incrementality)](https://www.npmjs.com/package/mcp-meta-ads-incrementality)
[![npm downloads](https://img.shields.io/npm/dm/mcp-meta-ads-incrementality)](https://www.npmjs.com/package/mcp-meta-ads-incrementality)
[![GitHub stars](https://img.shields.io/github/stars/mharnett/mcp-meta-ads-incrementality)](https://github.com/mharnett/mcp-meta-ads-incrementality)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

> An MCP server for Meta Marketing API insights, built around incrementality.
> The default attribution window is `incrementality`, not `7d_click + 1d_view`.

Most agency reports today use Meta's default 7-day-click + 1-day-view attributed conversions. That number systematically overstates ad impact: it credits clicks that would have converted anyway and gives view-credit for impressions that didn't change behavior. Meta exposes an `incrementality` breakdown on its insights API that returns the actual incremental conversion count.

This MCP server makes that the default, and lets you ask for the standard windows in the same call to quantify the gap.

## Quick install

Claude Code, one line (replace the placeholder with your own token; see [Auth](#auth) for how to get one):

```bash
claude mcp add --env META_ACCESS_TOKEN=YOUR_ACCESS_TOKEN --transport stdio mcp-meta-ads-incrementality -- npx -y mcp-meta-ads-incrementality
```

The server starts read-only. Set `META_ADS_MCP_WRITE=true` to expose tools that change an account.

<details>
<summary>Claude Desktop</summary>

Add this to `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS), then fully quit and restart Claude Desktop:

```json
{
  "mcpServers": {
    "mcp-meta-ads-incrementality": {
      "command": "npx",
      "args": ["-y", "mcp-meta-ads-incrementality"],
      "env": {
        "META_ACCESS_TOKEN": "YOUR_ACCESS_TOKEN"
      }
    }
  }
}
```

</details>

## Try it on Glama

[![mharnett/mcp-meta-ads-incrementality MCP server](https://glama.ai/mcp/servers/mharnett/mcp-meta-ads-incrementality/badges/score.svg)](https://glama.ai/mcp/servers/mharnett/mcp-meta-ads-incrementality)

The [Glama listing](https://glama.ai/mcp/servers/mharnett/mcp-meta-ads-incrementality) shows the tools and the quality score, and you can try the server in the [MCP Inspector](https://glama.ai/mcp/inspector) before installing it.

## Status

27 tools: 7 read-only tools (always available) plus 20 write tools that appear only when `META_ADS_MCP_WRITE=true`. The read tools cover incrementality-first insights, ad listing, URL-tag reads and campaign, ad set, ad and creative reads. The write tools cover campaign, ad set, ad and creative builds and updates, audiences, lead forms, budgets, URL-tag updates and lifecycle. Unit tests cover the incrementality math, attribution-window handling and the Meta API request shape. Some write tools support `dry_run` (marked below); test writes against a sandbox account first. See the [changelog](https://github.com/mharnett/mcp-meta-ads-incrementality/blob/main/CHANGELOG.md) for the current version.

This package is not affiliated with, endorsed by, or sponsored by Meta Platforms, Inc. "Meta" and "Facebook" are trademarks of Meta Platforms, Inc.

## Install

```bash
npm install -g mcp-meta-ads-incrementality
```

Or run directly via `npx`:

```bash
npx mcp-meta-ads-incrementality --help
```

## Auth

Set `META_ACCESS_TOKEN` to a Meta Marketing API access token. A **System User token** from Business Manager is strongly recommended — it doesn't expire and is scoped to the ad accounts the System User has access to.

To create one:

1. Open [Business Manager](https://business.facebook.com/) → Business Settings → Users → System Users.
2. Create a new System User and assign it to the ad accounts you want to manage.
3. Generate a token with `ads_read` and `ads_management` permissions.
4. Export it: `export META_ACCESS_TOKEN=EAAB...`

User access tokens (60-day) also work. For agency use, get **Advanced Access** to the Marketing API via App Review — Standard Access only works against ad accounts the developer owns.

## Configure in your MCP client

Claude Desktop or Claude Code, in `.mcp.json`:

```json
{
  "mcpServers": {
    "meta-ads-incrementality": {
      "command": "npx",
      "args": ["-y", "mcp-meta-ads-incrementality"],
      "env": {
        "META_ACCESS_TOKEN": "EAAB..."
      }
    }
  }
}
```

## Tools

Only the 7 read tools are exposed by default: `meta_ads_insights_incrementality`, `meta_ads_list_ads_in_campaign`, `meta_ads_get_ad_url_tags`, `meta_ads_get_campaign`, `meta_ads_get_adset`, `meta_ads_get_ad` and `meta_ads_get_creative`. The other 20 need `META_ADS_MCP_WRITE=true`.

| Tool | What it does |
|---|---|
| **Insights** | |
| `meta_ads_insights_incrementality` | Insights with incrementality as the default attribution window (detailed below) |
| **Campaign build** | |
| `meta_ads_create_campaign` | Create a campaign |
| `meta_ads_create_adset` | Create an ad set inside an existing campaign |
| `meta_ads_create_ad_creative` | Create a single-image ad creative |
| `meta_ads_create_ad` | Create an ad from an ad set + creative |
| `meta_ads_upload_image` | Upload an image, returns `image_hash` + CDN URL |
| `meta_ads_upload_video` | Upload a video, wait until processed, return `video_id` + thumbnail URL |
| **Reads** | |
| `meta_ads_get_campaign` | Read a campaign: status, effective status, budgets, `spend_cap` |
| `meta_ads_get_adset` | Read an ad set: budget, targeting, optimization, `promoted_object`, attribution |
| `meta_ads_get_ad` | Read an ad: status, effective status, creative, review feedback |
| `meta_ads_get_creative` | Read a creative: copy, link, CTA, `url_tags`, image |
| **Audiences & lead forms** | |
| `meta_ads_create_custom_audience` | Create an empty Custom Audience |
| `meta_ads_upload_users_to_audience` | Upload (hashed) user records to a Custom Audience |
| `meta_ads_create_lookalike_audience` | Create a Lookalike seeded from a Custom Audience |
| `meta_ads_create_leadgen_form` | Create a lead-gen Instant Form on a Page |
| `meta_ads_swap_ad_lead_form` | Swap the lead form on an existing ad (rebuild + rebind creative; supports `dry_run`) |
| **URL tags & naming** | |
| `meta_ads_list_ads_in_campaign` | List ads with id, name, status, creative_id — discovery step for tag sweeps |
| `meta_ads_get_ad_url_tags` | Read an ad's current `url_tags` + clickthrough link |
| `meta_ads_update_ad_url_tags` | Update an ad's `url_tags` (supports `dry_run`) |
| `meta_ads_rename_ad` | Rename an ad, validated against naming standards (supports `dry_run`) |
| **Lifecycle & edits** | |
| `meta_ads_update_object_status` | Pause/activate a campaign, ad set, or ad |
| `meta_ads_update_budget` | Update daily/lifetime budget on a campaign or ad set |
| `meta_ads_update_campaign` | Update a campaign's name, `spend_cap`, bid strategy or stop time |
| `meta_ads_update_adset` | Update an ad set's name, targeting, attribution, bid or schedule |
| `meta_ads_rebind_ad_creative` | Point an ad at a different creative (supports `dry_run`) |
| `meta_ads_edit_creative_text` | Edit messages/headlines/descriptions on an ad (supports `dry_run`) |
| `meta_ads_delete_object` | Permanently delete a campaign/ad set/ad/creative/audience |

### `meta_ads_insights_incrementality`

Pull Meta Ads insights for a date range with one or more attribution windows. Returns per-row conversion counts and a summary.

**Inputs:**

| field | required | default | notes |
|---|---|---|---|
| `ad_account_id` | yes | — | with or without `act_` prefix |
| `date_range` | yes | — | `{ since: "YYYY-MM-DD", until: "YYYY-MM-DD" }` |
| `conversion_event_name` | yes | — | e.g. `offsite_conversion.fb_pixel_purchase` |
| `attribution_windows` | no | `["incrementality"]` | array of valid windows |
| `level` | no | `"campaign"` | `account`, `campaign`, `adset`, `ad` |
| `campaign_id` | no | — | restrict to a single campaign |
| `adset_id` | no | — | restrict to a single ad set |
| `breakdowns` | no | — | Meta breakdown fields |

**Valid attribution windows:** `incrementality`, `1d_click`, `7d_click`, `28d_click`, `1d_view`, `1d_ev`, `dda`, `skan_view`, `skan_click`. (Note: `7d_view` and `28d_view` were deprecated by Meta on Jan 12, 2026 and are not accepted.)

**Output shape:**

```jsonc
{
  "meta": {
    "ad_account_id": "act_123",
    "date_range": { "since": "2026-03-01", "until": "2026-03-31" },
    "level": "campaign",
    "conversion_event_name": "offsite_conversion.fb_pixel_purchase",
    "attribution_windows": ["incrementality", "7d_click", "1d_view"]
  },
  "rows": [
    {
      "campaign_id": "...",
      "campaign_name": "Brand",
      "spend": 5000,
      "conversions": { "incrementality": 40, "7d_click": 80, "1d_view": 20 },
      "default_attributed": 100,
      "inflation_factor": 2.5,
      "overstatement_pct": 60
    }
  ],
  "summary": {
    "total_spend": 5000,
    "total_conversions": { "incrementality": 40, "7d_click": 80, "1d_view": 20 },
    "cpa": { "incrementality": 125, "7d_click": 62.5, "1d_view": 250 },
    "inflation_factor": 2.5
  }
}
```

When `incrementality` and at least one of `7d_click` / `1d_view` are both requested, every row gets:

- `default_attributed` — sum of `7d_click` + `1d_view` (the standard agency number)
- `inflation_factor` — `default_attributed / incrementality` (how much larger the reported number is)
- `overstatement_pct` — `(default - incrementality) / default × 100`

## Pitch for agencies

Most agency reports show the default 7d-click + 1d-view conversion number. That number is systematically inflated. Meta's own `incrementality` breakdown is the true incremental count — and if you put both numbers next to each other in a client report, the gap is usually large. The `inflation_factor` field in this MCP's output is the headline metric: "the number you've been reporting is X× the actual incremental impact."

Use this MCP as the data source for your AI-driven reporting workflows. The defaults are set up so that the right number leads.

## Caveats

- The `incrementality` attribution window is referenced in Meta's Breakdowns documentation but is not in the canonical `action_attribution_windows` enum on the Ad Account Insights reference page. We've defaulted to it because it's the right thing to report — but if Meta changes the API, this MCP will need to follow. Pin the version if stability matters more than correctness.
- For agencies running campaigns where true incrementality matters at the dollar level, **Conversion Lift studies** (set up in advance with a randomized holdout group) remain the gold standard. This MCP does not yet expose those — that's on the roadmap.
- Built on `facebook-nodejs-business-sdk` (Meta's official Node SDK). Inherits any quirks of that SDK including a known appsecret_proof pagination bug.

## License

MIT. See [LICENSE](./LICENSE).
