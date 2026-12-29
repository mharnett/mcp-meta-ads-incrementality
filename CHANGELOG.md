# Changelog

## [2.0.0](https://github.com/mharnett/mcp-meta-ads-incrementality/compare/mcp-meta-ads-incrementality-v1.0.0...mcp-meta-ads-incrementality-v2.0.0) (2026-12-29)


### ⚠ BREAKING CHANGES

* meta_ads_create_lookalike_audience no longer accepts country. Meta rejects it from v27.0; set locations in the ad set's targeting instead.

### Features

* move to Marketing API v27.0 ([#53](https://github.com/mharnett/mcp-meta-ads-incrementality/issues/53)) ([2325586](https://github.com/mharnett/mcp-meta-ads-incrementality/commit/232558689cb76ed067cadbd804fa8e272d43a1c7))

## [1.0.0](https://github.com/mharnett/mcp-meta-ads-incrementality/compare/mcp-meta-ads-incrementality-v0.6.0...mcp-meta-ads-incrementality-v1.0.0) (2026-12-22)


### ⚠ BREAKING CHANGES

* requires Node 20 or later.

### Features

* **create_ad_creative:** accept creative_features_spec with read-back ([#50](https://github.com/mharnett/mcp-meta-ads-incrementality/issues/50)) ([f4ea748](https://github.com/mharnett/mcp-meta-ads-incrementality/commit/f4ea748485830f80c66b1c4d70230cbb84293b70))
* move to MCP TypeScript SDK v2 (@modelcontextprotocol/server 2.6) and zod 4 ([#52](https://github.com/mharnett/mcp-meta-ads-incrementality/issues/52)) ([e7da0a7](https://github.com/mharnett/mcp-meta-ads-incrementality/commit/e7da0a700dde08f8e745e8c3e381f9028da51504))

## [0.6.0](https://github.com/mharnett/mcp-meta-ads-incrementality/compare/mcp-meta-ads-incrementality-v0.5.0...mcp-meta-ads-incrementality-v0.6.0) (2026-12-16)


### Features

* campaign, ad set, ad and creative reads; campaign and ad set updates ([#45](https://github.com/mharnett/mcp-meta-ads-incrementality/issues/45)) ([7254576](https://github.com/mharnett/mcp-meta-ads-incrementality/commit/7254576380ac95e26859aaddfb5cc28ac8f878a4))
* default conversion ad sets to Meta's Incremental attribution ([#43](https://github.com/mharnett/mcp-meta-ads-incrementality/issues/43)) ([2a9c3cb](https://github.com/mharnett/mcp-meta-ads-incrementality/commit/2a9c3cbe833270010ded2bbb613d4c087dfc51ee))

## [0.5.0](https://github.com/mharnett/mcp-meta-ads-incrementality/compare/mcp-meta-ads-incrementality-v0.4.5...mcp-meta-ads-incrementality-v0.5.0) (2026-12-08)


### Features

* per-placement images and video upload for creatives ([#41](https://github.com/mharnett/mcp-meta-ads-incrementality/issues/41)) ([642d096](https://github.com/mharnett/mcp-meta-ads-incrementality/commit/642d096ee29f279df9ccf3a9a886120e334ffebf))

## [0.4.5](https://github.com/mharnett/mcp-meta-ads-incrementality/compare/mcp-meta-ads-incrementality-v0.4.4...mcp-meta-ads-incrementality-v0.4.5) (2026-12-06)


### Bug Fixes

* send instagram_user_id on creative create and keep it through a lead-form swap ([#39](https://github.com/mharnett/mcp-meta-ads-incrementality/issues/39)) ([4aafe7b](https://github.com/mharnett/mcp-meta-ads-incrementality/commit/4aafe7bff4a633c78e31bf923285c6f014d5dcd6))

## [0.4.4](https://github.com/mharnett/mcp-meta-ads-incrementality/compare/mcp-meta-ads-incrementality-v0.4.3...mcp-meta-ads-incrementality-v0.4.4) (2026-12-02)


### Bug Fixes

* **leadgen:** create forms with the Page access token; add custom_disclaimer ([#37](https://github.com/mharnett/mcp-meta-ads-incrementality/issues/37)) ([aa07a7e](https://github.com/mharnett/mcp-meta-ads-incrementality/commit/aa07a7eb1e7bfe96e4f277543496b3d5cd5613b5))

## [0.4.3](https://github.com/mharnett/mcp-meta-ads-incrementality/compare/mcp-meta-ads-incrementality-v0.4.2...mcp-meta-ads-incrementality-v0.4.3) (2026-11-25)


### Bug Fixes

* edit_creative_text checks placement rules before it creates; add mcpName for the MCP registry ([#31](https://github.com/mharnett/mcp-meta-ads-incrementality/issues/31)) ([0f97448](https://github.com/mharnett/mcp-meta-ads-incrementality/commit/0f97448721118346ac73d91e040abdb8ce501e4d))
* url_tags and lead-form swaps check placement rules before creating the creative ([#30](https://github.com/mharnett/mcp-meta-ads-incrementality/issues/30)) ([570daf9](https://github.com/mharnett/mcp-meta-ads-incrementality/commit/570daf9c029f9511d229ebfe85b52c6ce78f5969))
* url_tags and lead-form swaps rebind through the placement-rule check ([#28](https://github.com/mharnett/mcp-meta-ads-incrementality/issues/28)) ([a2b3798](https://github.com/mharnett/mcp-meta-ads-incrementality/commit/a2b37981d71f4d8d059433ee20989da7eeecf7ba))

## [0.4.2](https://github.com/mharnett/mcp-meta-ads-incrementality/compare/mcp-meta-ads-incrementality-v0.4.1...mcp-meta-ads-incrementality-v0.4.2) (2026-11-22)


### Bug Fixes

* create tools refuse any status but PAUSED, and test the write gate at its call site ([#20](https://github.com/mharnett/mcp-meta-ads-incrementality/issues/20)) ([ad006d4](https://github.com/mharnett/mcp-meta-ads-incrementality/commit/ad006d4da7c59a02954b143751da2d7cea7023d0))
* rebind dry run reports what the real run would refuse ([#25](https://github.com/mharnett/mcp-meta-ads-incrementality/issues/25)) ([12c01ab](https://github.com/mharnett/mcp-meta-ads-incrementality/commit/12c01aba244009ae991921cd8f2a148052649726))
* rebind refuses when it can't read the old creative's placement rules ([#24](https://github.com/mharnett/mcp-meta-ads-incrementality/issues/24)) ([5d9b00b](https://github.com/mharnett/mcp-meta-ads-incrementality/commit/5d9b00b47f82923f5a0e3618a842801ebdf0fbc5))

## [0.4.1](https://github.com/mharnett/mcp-meta-ads-incrementality/compare/mcp-meta-ads-incrementality-v0.4.0...mcp-meta-ads-incrementality-v0.4.1) (2026-11-10)


### Bug Fixes

* remove client name from campaign-build comment (277ed63)

## [0.4.0](https://github.com/mharnett/mcp-meta-ads-incrementality/compare/mcp-meta-ads-incrementality-v0.3.0...mcp-meta-ads-incrementality-v0.4.0) (2026-09-16)


### Features

* is_adset_budget_sharing_enabled default + video ad creative support ([#12](https://github.com/mharnett/mcp-meta-ads-incrementality/issues/12)) ([e4ab9f6](https://github.com/mharnett/mcp-meta-ads-incrementality/commit/e4ab9f6708f7c10473c4abe05890d3b01a6be031))

## [0.3.0](https://github.com/mharnett/mcp-meta-ads-incrementality/compare/mcp-meta-ads-incrementality-v0.2.3...mcp-meta-ads-incrementality-v0.3.0) (2026-09-03)


### Features

* write gate via mcp-write-gate — read-only by default ([4de0b04](https://github.com/mharnett/mcp-meta-ads-incrementality/commit/4de0b04078f569c248322e1b722027772eb12a2b))

## [0.2.3](https://github.com/mharnett/mcp-meta-ads-incrementality/compare/mcp-meta-ads-incrementality-v0.2.2...mcp-meta-ads-incrementality-v0.2.3) (2026-07-09)


### Bug Fixes

* **auth:** unify Meta Graph API version to a single source of truth ([22218ca](https://github.com/mharnett/mcp-meta-ads-incrementality/commit/22218ca14b4d1406834e9ccc19e4026b0d7ffc33))
