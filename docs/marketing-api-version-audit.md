# Marketing API version audit

What changed in each Marketing API version this server crossed, checked against the
fields and endpoints it uses. Extend this file before changing `GRAPH_VERSION`.

`GRAPH_VERSION` (`src/lib/graph.ts`) and the `facebook-nodejs-business-sdk` major must
name the same version. Insights go through the SDK; every other call uses `GRAPH_VERSION`.

## What the server calls

- **Reads:** account `/insights` (`spend`, `actions`, `action_values`,
  `action_attribution_windows`, `use_unified_attribution_setting`, `filtering`, optional
  caller-supplied `breakdowns`); campaign, ad set, ad and creative nodes; `/{campaign}/ads`;
  Page `access_token`; `me/permissions`; ad video `status` and thumbnails.
- **Writes:** `/campaigns`, `/adsets`, `/adcreatives`, `/ads`, `/adimages`, `/advideos`,
  `/customaudiences`, `/{audience}/users`, `/{page}/leadgen_forms`; updates and deletes on
  campaign, ad set and ad nodes.

## v22.0 to v24.0

Audited earlier, when the pin moved to v24.0: no change to any field then in use.

## v24.0 to v27.0 (audited 2026-12-29)

Sources, on developers.facebook.com:

- Marketing API changelogs: `/documentation/ads-commerce/marketing-api/marketing-api-changelog/`
  `version25.0`, `version26.0`, `version27.0`
- Out-of-cycle changes: `/documentation/ads-commerce/marketing-api/out-of-cycle-changes/`
  `occ-2025` (October on) and `occ-2026`
- Graph API changelogs: `/docs/graph-api/changelog/version25.0` and `version26.0`. The
  v27.0 page returned 404, so Graph v27.0 was read from Meta's release post,
  `/blog/post/2026/11/04/introducing-graph-api-v27-and-marketing-api-v27`

### Attribution and incrementality

No changelog entry from v25.0 to v27.0 changes the `incrementality` window, any other
window this server offers, or `use_unified_attribution_setting`. No entry changes
`is_incremental_attribution_enabled` or `attribution_spec` on ad sets.

Between SDK 24.0.1 and 27.0.1, `incrementality` was added to the `AdsInsights`
attribution-window enum, along with `incrementality_all_conversions` and
`incrementality_first_conversion`. The changelogs do not mention the two new windows,
and this server does not offer them.

### Breaking for this server

| Version | Change | Action |
| --- | --- | --- |
| v26.0, v27.0 | `lookalike_spec.country` and `location_spec`: ignored from v26.0, rejected from v27.0. Lookalikes deliver to the locations in the ad set's targeting. | `meta_ads_create_lookalike_audience` no longer takes or sends `country`. Passing either field is refused before any call to Meta. |

### New defaults on objects this server creates

No request changes, but Meta may now do something the caller did not ask for.

| Version | Change | To opt out |
| --- | --- | --- |
| v27.0 | A creative that does not set `product_extensions` may have catalog products turned on when Meta finds a high-confidence product set match. | `creative_features_spec: {"product_extensions": {"enroll_status": "OPT_OUT"}}` on `meta_ads_create_ad_creative`. The tools that rebuild a creative for an existing ad do not send this setting. |
| v27.0 | A new Sales ad set targeting `user_device` or `user_os` may also deliver to other mobile devices. | `targeting.targeting_automation.individual_setting.device: 0` |
| v26.0 | An eligible Shops Ads creative defaults to `WEBSITE_AND_SHOP`. | Not exposed by this server. |

### Reaches this server only through caller-supplied values

- **v26.0:** `advantage_audience` must be explicit on constrained ad sets in Housing, Employment
  and Financial campaigns. Instagram Explore Feed and Messenger Stories placements are gone.
- **v27.0:** `meta_moment_maker_spec` is refused on ad sets and no longer readable.
- **All versions:** the `dma` insights breakdown became `comscore_market` (2026-06-22).
  `impression_device`, `hourly_stats_aggregated_by_audience_time_zone` and `frequency_value`
  may return nothing until enabled for the account (2026-08-06).

### Not used here

- **v25.0:** Advantage+ Shopping and App campaign creation, async report error fields, Page, post
  and video insights metrics, `metadata=1`, webhook certificates.
- **v26.0:** poll ads, `applink_treatment`, delivery estimate fields, WhatsApp Status identity,
  Commerce orders, Rights Manager owner fields, legacy Page fields, and the `pretty`, `debug`,
  `date_format`, root `ids` and `ETag` protocol features.
- **v27.0:** Catalog Batch API, optional lead form phone verification, `is_ai_generated` on
  posts, `total_video_consumption_rate`.
