import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  createCampaign,
  createAdSet,
  createAdCreative,
  createAd,
  uploadImage,
} from './campaign-build.js';
import { TOOLS } from '../toolDefinitions.js';

/* ------------------------------------------------------------------------- */
/* Fetch mocking                                                              */
/* ------------------------------------------------------------------------- */

interface CapturedCall {
  url: string;
  method: string;
  body: URLSearchParams;
}

function setupFetchMock(responses: Array<unknown | { _status: number; _body: unknown }>) {
  const calls: CapturedCall[] = [];
  let i = 0;
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.body ? new URLSearchParams(String(init.body)) : new URLSearchParams();
    calls.push({ url, method: init?.method ?? 'GET', body });
    const next = responses[i++] ?? {};
    if (next && typeof next === 'object' && '_status' in next) {
      const r = next as { _status: number; _body: unknown };
      return new Response(JSON.stringify(r._body), {
        status: r._status,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(JSON.stringify(next), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}

beforeEach(() => vi.restoreAllMocks());
afterEach(() => vi.unstubAllGlobals());

const TOKEN = 'TT';

/* ========================================================================= */
/* createCampaign                                                             */
/* ========================================================================= */

describe('createCampaign', () => {
  const base = { account_id: 'act_123', name: 'C1', objective: 'OUTCOME_LEADS' };

  it('returns campaign_id from response', async () => {
    setupFetchMock([{ id: 'cmp_999' }]);
    const r = await createCampaign(base, TOKEN);
    expect(r.campaign_id).toBe('cmp_999');
    expect(r.name).toBe('C1');
  });

  it('POSTs to /{account_id}/campaigns', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createCampaign(base, TOKEN);
    expect(calls[0]?.url).toMatch(/\/act_123\/campaigns$/);
    expect(calls[0]?.method).toBe('POST');
  });

  it('normalizes account_id (adds act_ prefix)', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createCampaign({ ...base, account_id: '999' }, TOKEN);
    expect(calls[0]?.url).toMatch(/\/act_999\/campaigns$/);
  });

  it('defaults status to PAUSED', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createCampaign(base, TOKEN);
    expect(calls[0]?.body.get('status')).toBe('PAUSED');
  });

  it('refuses status=ACTIVE before any request', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await expect(createCampaign({ ...base, status: 'ACTIVE' }, TOKEN)).rejects.toThrow(
      /PAUSED only.*meta_ads_update_object_status/,
    );
    expect(calls).toEqual([]);
  });

  it('defaults special_ad_categories to []', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createCampaign(base, TOKEN);
    expect(calls[0]?.body.get('special_ad_categories')).toBe('[]');
  });

  it('serializes special_ad_categories as JSON', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createCampaign({ ...base, special_ad_categories: ['HOUSING', 'EMPLOYMENT'] }, TOKEN);
    expect(JSON.parse(calls[0]!.body.get('special_ad_categories')!)).toEqual(['HOUSING', 'EMPLOYMENT']);
  });

  it('defaults buying_type to AUCTION', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createCampaign(base, TOKEN);
    expect(calls[0]?.body.get('buying_type')).toBe('AUCTION');
  });

  it('sends objective', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createCampaign(base, TOKEN);
    expect(calls[0]?.body.get('objective')).toBe('OUTCOME_LEADS');
  });

  it('omits daily_budget when not provided (ABO)', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createCampaign(base, TOKEN);
    expect(calls[0]?.body.has('daily_budget')).toBe(false);
  });

  it('passes daily_budget when provided (CBO)', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createCampaign({ ...base, daily_budget: 10000 }, TOKEN);
    expect(calls[0]?.body.get('daily_budget')).toBe('10000');
  });

  it('throws on Graph error', async () => {
    setupFetchMock([{ _status: 400, _body: { error: { code: 100, message: 'oops' } } }]);
    await expect(createCampaign(base, TOKEN)).rejects.toThrow(/oops/);
  });

  it('defaults is_adset_budget_sharing_enabled to false for ABO campaigns (no campaign-level budget)', async () => {
    // Meta rejects campaign creation with subcode 4834011 ("Must specify True or
    // False in is_adset_budget_sharing_enabled") when no daily_budget/lifetime_budget
    // is set at the campaign level. Default to false (no ad-set budget sharing)
    // rather than making every ABO caller remember to pass this.
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createCampaign(base, TOKEN);
    expect(calls[0]?.body.get('is_adset_budget_sharing_enabled')).toBe('false');
  });

  it('omits is_adset_budget_sharing_enabled when daily_budget is provided (CBO)', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createCampaign({ ...base, daily_budget: 10000 }, TOKEN);
    expect(calls[0]?.body.has('is_adset_budget_sharing_enabled')).toBe(false);
  });

  it('honors an explicit is_adset_budget_sharing_enabled override', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createCampaign({ ...base, is_adset_budget_sharing_enabled: true }, TOKEN);
    expect(calls[0]?.body.get('is_adset_budget_sharing_enabled')).toBe('true');
  });
});

/* ========================================================================= */
/* createAdSet                                                                */
/* ========================================================================= */

describe('createAdSet', () => {
  const baseNoBudget = {
    account_id: 'act_123',
    campaign_id: 'cmp_1',
    name: 'AS1',
    optimization_goal: 'LEAD_GENERATION',
    billing_event: 'IMPRESSIONS' as const,
    targeting: { geo_locations: { countries: ['US'] }, age_min: 25, age_max: 55 },
  };
  const base = { ...baseNoBudget, daily_budget: 7500 };

  it('returns adset_id from response', async () => {
    setupFetchMock([{ id: 'as_999' }]);
    const r = await createAdSet(base, TOKEN);
    expect(r.adset_id).toBe('as_999');
  });

  it('POSTs to /{account_id}/adsets', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdSet(base, TOKEN);
    expect(calls[0]?.url).toMatch(/\/act_123\/adsets$/);
  });

  it('normalizes account_id', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdSet({ ...base, account_id: '999' }, TOKEN);
    expect(calls[0]?.url).toMatch(/\/act_999\/adsets$/);
  });

  it('defaults status to PAUSED', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdSet(base, TOKEN);
    expect(calls[0]?.body.get('status')).toBe('PAUSED');
  });

  it('refuses status=ACTIVE before any request', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await expect(createAdSet({ ...base, status: 'ACTIVE' }, TOKEN)).rejects.toThrow(
      /PAUSED only.*meta_ads_update_object_status/,
    );
    expect(calls).toEqual([]);
  });

  it('JSON-serializes targeting', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdSet(base, TOKEN);
    expect(JSON.parse(calls[0]!.body.get('targeting')!)).toEqual(base.targeting);
  });

  it('defaults bid_strategy to LOWEST_COST_WITHOUT_CAP', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdSet(base, TOKEN);
    expect(calls[0]?.body.get('bid_strategy')).toBe('LOWEST_COST_WITHOUT_CAP');
  });

  it('throws when daily_budget and lifetime_budget are both set', async () => {
    setupFetchMock([]);
    await expect(
      createAdSet({ ...base, lifetime_budget: 100000 }, TOKEN),
    ).rejects.toThrow(/both/i);
  });

  it('requires at least one of daily_budget or lifetime_budget when not inherited from CBO', async () => {
    setupFetchMock([]);
    await expect(createAdSet(baseNoBudget, TOKEN)).rejects.toThrow(/budget/i);
  });

  it('accepts daily_budget only', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdSet({ ...base, daily_budget: 7500 }, TOKEN);
    expect(calls[0]?.body.get('daily_budget')).toBe('7500');
    expect(calls[0]?.body.has('lifetime_budget')).toBe(false);
  });

  it('accepts lifetime_budget only', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdSet(
      { ...baseNoBudget, lifetime_budget: 100000, end_time: '2026-12-31T23:59:00-0600' },
      TOKEN,
    );
    expect(calls[0]?.body.get('lifetime_budget')).toBe('100000');
  });

  it('JSON-serializes promoted_object when present', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdSet(
      { ...base, daily_budget: 7500, promoted_object: { page_id: '111' } },
      TOKEN,
    );
    expect(JSON.parse(calls[0]!.body.get('promoted_object')!)).toEqual({ page_id: '111' });
  });

  it('JSON-serializes attribution_spec when present', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdSet(
      {
        ...base,
        daily_budget: 7500,
        attribution_spec: [
          { event_type: 'CLICK_THROUGH', window_days: 7 },
          { event_type: 'VIEW_THROUGH', window_days: 1 },
        ],
      },
      TOKEN,
    );
    expect(JSON.parse(calls[0]!.body.get('attribution_spec')!)).toEqual([
      { event_type: 'CLICK_THROUGH', window_days: 7 },
      { event_type: 'VIEW_THROUGH', window_days: 1 },
    ]);
  });

  it('passes is_incremental_attribution_enabled when true', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdSet({ ...base, daily_budget: 7500, is_incremental_attribution_enabled: true }, TOKEN);
    expect(calls[0]?.body.get('is_incremental_attribution_enabled')).toBe('true');
  });

  it('defaults to incremental attribution for website conversion ad sets', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdSet({ ...base, optimization_goal: 'OFFSITE_CONVERSIONS' }, TOKEN);
    expect(calls[0]?.body.get('is_incremental_attribution_enabled')).toBe('true');
  });

  it('defaults to incremental attribution for VALUE ad sets', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdSet({ ...base, optimization_goal: 'VALUE' }, TOKEN);
    expect(calls[0]?.body.get('is_incremental_attribution_enabled')).toBe('true');
  });

  it('keeps an explicit is_incremental_attribution_enabled=false on a conversion ad set', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdSet(
      { ...base, optimization_goal: 'OFFSITE_CONVERSIONS', is_incremental_attribution_enabled: false },
      TOKEN,
    );
    expect(calls[0]?.body.get('is_incremental_attribution_enabled')).toBe('false');
  });

  it('sends no incremental attribution flag for on-ad lead form ad sets by default', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdSet(base, TOKEN); // LEAD_GENERATION
    expect(calls[0]?.body.has('is_incremental_attribution_enabled')).toBe(false);
  });

  it('passes destination_type for ON_AD lead gen', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdSet({ ...base, daily_budget: 7500, destination_type: 'ON_AD' }, TOKEN);
    expect(calls[0]?.body.get('destination_type')).toBe('ON_AD');
  });

  it('passes start_time and end_time', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdSet(
      { ...base, daily_budget: 7500, start_time: '2026-06-01T00:00:00-0500', end_time: '2026-06-30T23:59:00-0500' },
      TOKEN,
    );
    expect(calls[0]?.body.get('start_time')).toBe('2026-06-01T00:00:00-0500');
    expect(calls[0]?.body.get('end_time')).toBe('2026-06-30T23:59:00-0500');
  });
});

/* ========================================================================= */
/* createAdCreative                                                            */
/* ========================================================================= */

describe('createAdCreative', () => {
  const base = {
    account_id: 'act_123',
    name: 'CR1',
    page_id: '111',
    image_hash: 'hash_abc',
    link: 'https://example.com/lp',
    message: 'Primary text here',
  };

  it('returns creative_id from response', async () => {
    setupFetchMock([{ id: 'cr_999' }]);
    const r = await createAdCreative(base, TOKEN);
    expect(r.creative_id).toBe('cr_999');
  });

  it('POSTs to /{account_id}/adcreatives', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdCreative(base, TOKEN);
    expect(calls[0]?.url).toMatch(/\/act_123\/adcreatives$/);
  });

  it('normalizes account_id', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdCreative({ ...base, account_id: '777' }, TOKEN);
    expect(calls[0]?.url).toMatch(/\/act_777\/adcreatives$/);
  });

  it('builds object_story_spec with page_id and link_data', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdCreative(base, TOKEN);
    const spec = JSON.parse(calls[0]!.body.get('object_story_spec')!);
    expect(spec.page_id).toBe('111');
    expect(spec.link_data.link).toBe('https://example.com/lp');
    expect(spec.link_data.message).toBe('Primary text here');
    expect(spec.link_data.image_hash).toBe('hash_abc');
  });

  it('includes headline and description when provided', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdCreative({ ...base, headline: 'Big headline', description: 'Sub desc' }, TOKEN);
    const spec = JSON.parse(calls[0]!.body.get('object_story_spec')!);
    expect(spec.link_data.name).toBe('Big headline');
    expect(spec.link_data.description).toBe('Sub desc');
  });

  it('builds call_to_action with lead_gen_form_id shortcut', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdCreative({ ...base, lead_gen_form_id: 'form_xyz' }, TOKEN);
    const spec = JSON.parse(calls[0]!.body.get('object_story_spec')!);
    expect(spec.link_data.call_to_action).toEqual({
      type: 'SIGN_UP',
      value: { lead_gen_form_id: 'form_xyz' },
    });
  });

  it('allows explicit call_to_action override', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdCreative(
      { ...base, call_to_action: { type: 'DOWNLOAD', value: { link: 'https://example.com/file.pdf' } } },
      TOKEN,
    );
    const spec = JSON.parse(calls[0]!.body.get('object_story_spec')!);
    expect(spec.link_data.call_to_action.type).toBe('DOWNLOAD');
  });

  it('includes url_tags at top-level (not inside object_story_spec)', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAdCreative(
      { ...base, url_tags: 'utm_source=facebook&utm_campaign=foo' },
      TOKEN,
    );
    expect(calls[0]?.body.get('url_tags')).toBe('utm_source=facebook&utm_campaign=foo');
  });

  it('throws on Graph error', async () => {
    setupFetchMock([{ _status: 400, _body: { error: { code: 100, message: 'bad image' } } }]);
    await expect(createAdCreative(base, TOKEN)).rejects.toThrow(/bad image/);
  });

  it('legacy single-string mode reports mode=object_story_spec', async () => {
    setupFetchMock([{ id: 'cr_legacy' }]);
    const r = await createAdCreative(base, TOKEN);
    expect(r.mode).toBe('object_story_spec');
  });

  it('switches to asset_feed_spec (DEGREES_OF_FREEDOM) when messages[] has >1 entry', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_afs' }]);
    const r = await createAdCreative(
      {
        ...base,
        message: undefined,
        messages: ['Body A', 'Body B', 'Body C'],
        headlines: ['Title X', 'Title Y'],
        descriptions: ['Desc 1', 'Desc 2'],
        lead_gen_form_id: 'form_777',
      } as Parameters<typeof createAdCreative>[0],
      TOKEN,
    );
    expect(r.mode).toBe('asset_feed_spec');
    const body = calls[0]!.body;
    const afs = JSON.parse(body.get('asset_feed_spec')!);
    expect(afs.optimization_type).toBe('DEGREES_OF_FREEDOM');
    expect(afs.bodies).toEqual([{ text: 'Body A' }, { text: 'Body B' }, { text: 'Body C' }]);
    expect(afs.titles).toEqual([{ text: 'Title X' }, { text: 'Title Y' }]);
    expect(afs.descriptions).toEqual([{ text: 'Desc 1' }, { text: 'Desc 2' }]);
    // Per Meta's actual accepted shape (learned from a UI-built ad 2026-05-14):
    // image_hash + CTA + link live in object_story_spec.link_data, not asset_feed_spec.
    expect(afs.images).toBeUndefined();
    expect(afs.link_urls).toBeUndefined();
    expect(afs.call_to_actions).toBeUndefined();
    expect(afs.call_to_action_types).toBeUndefined();
    expect(afs.ad_formats).toBeUndefined();
    const oss = JSON.parse(body.get('object_story_spec')!);
    expect(oss.page_id).toBe('111');
    expect(oss.link_data.link).toBe('https://example.com/lp');
    expect(oss.link_data.image_hash).toBe('hash_abc');
    expect(oss.link_data.call_to_action).toEqual({
      type: 'SIGN_UP',
      value: { lead_gen_form_id: 'form_777' },
    });
  });

  it('rejects asset_feed_spec mode without image_hash', async () => {
    setupFetchMock([{ id: 'x' }]);
    await expect(
      createAdCreative(
        {
          ...base,
          image_hash: undefined,
          message: undefined,
          messages: ['A', 'B'],
        } as Parameters<typeof createAdCreative>[0],
        TOKEN,
      ),
    ).rejects.toThrow(/image_hash/);
  });

  it('builds object_story_spec.video_data when video_id is provided', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_vid' }]);
    await createAdCreative(
      {
        ...base,
        image_hash: undefined,
        video_id: 'vid_123',
        headline: 'Watch this',
      },
      TOKEN,
    );
    const spec = JSON.parse(calls[0]!.body.get('object_story_spec')!);
    expect(spec.page_id).toBe('111');
    expect(spec.video_data.video_id).toBe('vid_123');
    expect(spec.video_data.message).toBe('Primary text here');
    expect(spec.video_data.title).toBe('Watch this');
    expect(spec.video_data.call_to_action).toEqual({
      type: 'LEARN_MORE',
      value: { link: 'https://example.com/lp' },
    });
    expect(spec.link_data).toBeUndefined();
  });

  it('honors explicit call_to_action on a video creative', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_vid' }]);
    await createAdCreative(
      {
        ...base,
        image_hash: undefined,
        video_id: 'vid_123',
        call_to_action: { type: 'SIGN_UP', value: { lead_gen_form_id: 'form_1' } },
      },
      TOKEN,
    );
    const spec = JSON.parse(calls[0]!.body.get('object_story_spec')!);
    expect(spec.video_data.call_to_action).toEqual({
      type: 'SIGN_UP',
      value: { lead_gen_form_id: 'form_1' },
    });
  });

  it('includes thumbnail_url as video_data.image_url when provided', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_vid' }]);
    await createAdCreative(
      { ...base, image_hash: undefined, video_id: 'vid_123', thumbnail_url: 'https://x/thumb.jpg' },
      TOKEN,
    );
    const spec = JSON.parse(calls[0]!.body.get('object_story_spec')!);
    expect(spec.video_data.image_url).toBe('https://x/thumb.jpg');
  });

  it('omits video_data.title when no headline is given for a video ad', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_vid' }]);
    await createAdCreative({ ...base, image_hash: undefined, video_id: 'vid_123' }, TOKEN);
    const spec = JSON.parse(calls[0]!.body.get('object_story_spec')!);
    expect(spec.video_data.title).toBeUndefined();
  });

  it('caps variants at 5', async () => {
    setupFetchMock([{ id: 'x' }]);
    await expect(
      createAdCreative(
        {
          ...base,
          message: undefined,
          messages: ['1', '2', '3', '4', '5', '6'],
        } as Parameters<typeof createAdCreative>[0],
        TOKEN,
      ),
    ).rejects.toThrow(/5/);
  });
});

/* ========================================================================= */
/* createAdCreative: Instagram identity (Graph v22+)                          */
/* ========================================================================= */

/*
 * Meta stopped accepting `instagram_actor_id` (v22+: "must be a valid Instagram
 * account id"), so every creative built with it failed. The create sends
 * `object_story_spec.instagram_user_id`; `instagram_actor_id` is kept only as a
 * deprecated input alias. After the create, the creative is read back so a
 * silently dropped IG identity shows up in the tool output.
 */
describe('createAdCreative: Instagram identity', () => {
  const base = {
    account_id: 'act_123',
    name: 'CR1',
    page_id: '111',
    image_hash: 'hash_abc',
    link: 'https://example.com/lp',
    message: 'Primary text here',
  };

  it('link_data branch: sends object_story_spec.instagram_user_id, never instagram_actor_id', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_1' }, { id: 'cr_1', instagram_user_id: 'ig_9' }]);
    await createAdCreative({ ...base, instagram_user_id: 'ig_9' }, TOKEN);
    const oss = JSON.parse(calls[0]!.body.get('object_story_spec')!);
    expect(oss.instagram_user_id).toBe('ig_9');
    expect(oss).not.toHaveProperty('instagram_actor_id');
    expect(calls[0]!.body.get('instagram_actor_id')).toBeNull();
  });

  it('asset_feed_spec branch: sends object_story_spec.instagram_user_id, never instagram_actor_id', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_1' }, { id: 'cr_1', instagram_user_id: 'ig_9' }]);
    await createAdCreative(
      { ...base, message: undefined, messages: ['A', 'B'], instagram_user_id: 'ig_9' } as Parameters<typeof createAdCreative>[0],
      TOKEN,
    );
    const oss = JSON.parse(calls[0]!.body.get('object_story_spec')!);
    expect(oss.instagram_user_id).toBe('ig_9');
    expect(oss).not.toHaveProperty('instagram_actor_id');
  });

  it('video branch: sends object_story_spec.instagram_user_id', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_1' }, { id: 'cr_1', instagram_user_id: 'ig_9' }]);
    await createAdCreative({ ...base, image_hash: undefined, video_id: 'v_1', instagram_user_id: 'ig_9' }, TOKEN);
    const oss = JSON.parse(calls[0]!.body.get('object_story_spec')!);
    expect(oss.instagram_user_id).toBe('ig_9');
    expect(oss).not.toHaveProperty('instagram_actor_id');
  });

  it('maps the deprecated instagram_actor_id input to instagram_user_id', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_1' }, { id: 'cr_1', instagram_user_id: 'ig_9' }]);
    await createAdCreative({ ...base, instagram_actor_id: 'ig_9' }, TOKEN);
    const oss = JSON.parse(calls[0]!.body.get('object_story_spec')!);
    expect(oss.instagram_user_id).toBe('ig_9');
    expect(oss).not.toHaveProperty('instagram_actor_id');
  });

  it('refuses before any call when the two IG inputs disagree', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_1' }]);
    await expect(
      createAdCreative({ ...base, instagram_user_id: 'ig_9', instagram_actor_id: 'ig_8' }, TOKEN),
    ).rejects.toThrow(/instagram_user_id.*instagram_actor_id/);
    expect(calls).toEqual([]);
  });

  it('reads the creative back and reports the IG identity it carries', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_1' }, { id: 'cr_1', instagram_user_id: 'ig_9' }]);
    const r = await createAdCreative({ ...base, instagram_user_id: 'ig_9' }, TOKEN);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.method).toBe('GET');
    expect(calls[1]!.url).toMatch(/\/cr_1\?/);
    expect(new URL(calls[1]!.url).searchParams.get('fields')).toMatch(/instagram_user_id/);
    expect(r.instagram_user_id).toBe('ig_9');
    expect(r.warnings ?? []).toEqual([]);
  });

  it('warns (does not throw) when the read-back shows no IG identity', async () => {
    setupFetchMock([{ id: 'cr_1' }, { id: 'cr_1' }]);
    const r = await createAdCreative({ ...base, instagram_user_id: 'ig_9' }, TOKEN);
    expect(r.creative_id).toBe('cr_1');
    expect(r.instagram_user_id).toBeNull();
    expect(r.warnings?.join(' ')).toMatch(/Instagram identity.*ig_9/);
  });

  it('warns (does not throw) when the read-back itself fails', async () => {
    setupFetchMock([{ id: 'cr_1' }, { _status: 500, _body: { error: { code: 2, message: 'temporary' } } }]);
    const r = await createAdCreative({ ...base, instagram_user_id: 'ig_9' }, TOKEN);
    expect(r.creative_id).toBe('cr_1');
    expect(r.warnings?.join(' ')).toMatch(/could not read.*temporary/i);
  });

  it('does no read-back when no IG identity was requested', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_1' }]);
    const r = await createAdCreative(base, TOKEN);
    expect(calls).toHaveLength(1);
    expect(r).not.toHaveProperty('warnings');
  });
});

/* ========================================================================= */
/* createAdCreative: creative_features_spec                                   */
/* ========================================================================= */

/**
 * Advantage+ creative enhancements. Meta takes them as a top-level
 * `degrees_of_freedom_spec` form field on act_N/adcreatives (a sibling of
 * object_story_spec / asset_feed_spec), settable at create time only, and
 * silently drops ineligible OPT_IN features — hence the read-back.
 */
describe('createAdCreative: creative_features_spec', () => {
  const base = {
    account_id: 'act_123',
    name: 'CR1',
    page_id: '111',
    image_hash: 'hash_abc',
    link: 'https://example.com/lp',
    message: 'Primary text here',
  };
  const SPEC = {
    image_touchups: { enroll_status: 'OPT_IN' as const },
    text_generation: { enroll_status: 'OPT_OUT' as const },
  };
  const matchingReadBack = {
    id: 'cr_1',
    degrees_of_freedom_spec: { creative_features_spec: SPEC },
  };
  type Input = Parameters<typeof createAdCreative>[0];

  const modes: Array<{ mode: string; input: Input; readBack: Record<string, unknown> }> = [
    { mode: 'link_data', input: base, readBack: matchingReadBack },
    { mode: 'video_data', input: { ...base, image_hash: undefined, video_id: 'v_1' }, readBack: matchingReadBack },
    {
      mode: 'asset_feed_spec',
      input: { ...base, message: undefined, messages: ['A', 'B'] },
      readBack: matchingReadBack,
    },
    {
      mode: 'placement_images',
      input: {
        ...base,
        image_hash: undefined,
        placement_images: { feed_image_hash: 'h_feed', vertical_image_hash: 'h_vert' },
      },
      readBack: {
        ...matchingReadBack,
        asset_feed_spec: { optimization_type: 'PLACEMENT', asset_customization_rules: [{}, {}] },
      },
    },
  ];

  for (const { mode, input, readBack } of modes) {
    it(`${mode}: sends top-level degrees_of_freedom_spec={creative_features_spec}`, async () => {
      const { calls } = setupFetchMock([{ id: 'cr_1' }, readBack]);
      await createAdCreative({ ...input, creative_features_spec: SPEC }, TOKEN);
      expect(calls[0]!.method).toBe('POST');
      expect(calls[0]!.url).toMatch(/act_123\/adcreatives/);
      const dof = calls[0]!.body.get('degrees_of_freedom_spec');
      expect(dof).not.toBeNull();
      expect(JSON.parse(dof!)).toEqual({ creative_features_spec: SPEC });
      const oss = JSON.parse(calls[0]!.body.get('object_story_spec')!);
      expect(oss).not.toHaveProperty('degrees_of_freedom_spec');
      expect(JSON.stringify(oss)).not.toMatch(/creative_features_spec/);
    });

    it(`${mode}: omits degrees_of_freedom_spec when no spec is given`, async () => {
      const { calls } = setupFetchMock([{ id: 'cr_1' }, readBack]);
      await createAdCreative(input, TOKEN);
      expect(calls[0]!.body.get('degrees_of_freedom_spec')).toBeNull();
      expect(calls[0]!.body.has('degrees_of_freedom_spec')).toBe(false);
    });
  }

  it('does no feature read-back when no spec is given (link_data)', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_1' }]);
    const r = await createAdCreative(base, TOKEN);
    expect(calls).toHaveLength(1);
    expect(r).not.toHaveProperty('creative_features_spec');
    expect(r).not.toHaveProperty('warnings');
  });

  it.each([
    ['an enroll_status outside OPT_IN/OPT_OUT', { image_touchups: { enroll_status: 'ON' } }],
    ['a lower-case enroll_status', { image_touchups: { enroll_status: 'opt_in' } }],
    ['a missing enroll_status', { image_touchups: {} }],
    ['an empty feature name', { '': { enroll_status: 'OPT_IN' } }],
    ['a blank feature name', { '  ': { enroll_status: 'OPT_IN' } }],
    ['a non-object spec', 'image_touchups'],
  ])('rejects %s before any POST', async (_label, spec) => {
    const { calls } = setupFetchMock([{ id: 'cr_1' }]);
    await expect(
      createAdCreative({ ...base, creative_features_spec: spec } as unknown as Input, TOKEN),
    ).rejects.toThrow(/^createAdCreative: .*creative_features_spec.*Nothing was created\.$/s);
    expect(calls).toEqual([]);
  });

  it('rejects an invalid spec in placement_images mode before any POST', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_1' }]);
    await expect(
      createAdCreative(
        {
          ...base,
          image_hash: undefined,
          placement_images: { feed_image_hash: 'h_feed', vertical_image_hash: 'h_vert' },
          creative_features_spec: { image_touchups: { enroll_status: 'MAYBE' } },
        } as unknown as Input,
        TOKEN,
      ),
    ).rejects.toThrow(/Nothing was created\./);
    expect(calls).toEqual([]);
  });

  it('reads back id,degrees_of_freedom_spec,asset_feed_spec and reports stored statuses; no warnings on match', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_1' }, matchingReadBack]);
    const r = await createAdCreative({ ...base, creative_features_spec: SPEC }, TOKEN);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.method).toBe('GET');
    expect(calls[1]!.url).toMatch(/\/cr_1\?/);
    expect(new URL(calls[1]!.url).searchParams.get('fields')).toBe('id,degrees_of_freedom_spec,asset_feed_spec');
    expect(r.creative_id).toBe('cr_1');
    expect(r.creative_features_spec).toEqual({ image_touchups: 'OPT_IN', text_generation: 'OPT_OUT' });
    expect(r).not.toHaveProperty('warnings');
  });

  it('warns, naming feature + requested + stored, when a stored status differs', async () => {
    setupFetchMock([
      { id: 'cr_1' },
      { id: 'cr_1', degrees_of_freedom_spec: { creative_features_spec: { image_touchups: { enroll_status: 'OPT_OUT' } } } },
    ]);
    const r = await createAdCreative(
      { ...base, creative_features_spec: { image_touchups: { enroll_status: 'OPT_IN' } } },
      TOKEN,
    );
    expect(r.creative_id).toBe('cr_1');
    expect(r.creative_features_spec).toEqual({ image_touchups: 'OPT_OUT' });
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings![0]).toMatch(/image_touchups/);
    expect(r.warnings![0]).toMatch(/requested OPT_IN/);
    expect(r.warnings![0]).toMatch(/stored OPT_OUT/);
  });

  it('warns when a requested feature is missing from the read-back (Meta drops ineligible features)', async () => {
    setupFetchMock([
      { id: 'cr_1' },
      { id: 'cr_1', degrees_of_freedom_spec: { creative_features_spec: { image_touchups: { enroll_status: 'OPT_IN' } } } },
    ]);
    const r = await createAdCreative({ ...base, creative_features_spec: SPEC }, TOKEN);
    expect(r.creative_features_spec).toEqual({ image_touchups: 'OPT_IN', text_generation: null });
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings![0]).toMatch(/text_generation/);
    expect(r.warnings![0]).toMatch(/requested OPT_OUT/);
    expect(r.warnings![0]).toMatch(/stored none/);
  });

  it('warns when the read-back has no degrees_of_freedom_spec at all', async () => {
    setupFetchMock([{ id: 'cr_1' }, { id: 'cr_1' }]);
    const r = await createAdCreative({ ...base, creative_features_spec: SPEC }, TOKEN);
    expect(r.creative_features_spec).toEqual({ image_touchups: null, text_generation: null });
    expect(r.warnings).toHaveLength(2);
  });

  it('warns that ads may swap to AI copy when the read-back asset_feed_spec is DEGREES_OF_FREEDOM', async () => {
    setupFetchMock([
      { id: 'cr_1' },
      { ...matchingReadBack, asset_feed_spec: { optimization_type: 'DEGREES_OF_FREEDOM' } },
    ]);
    const r = await createAdCreative(
      { ...base, message: undefined, messages: ['A', 'B'], creative_features_spec: SPEC },
      TOKEN,
    );
    expect(r.creative_features_spec).toEqual({ image_touchups: 'OPT_IN', text_generation: 'OPT_OUT' });
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings![0]).toMatch(/DEGREES_OF_FREEDOM/);
    expect(r.warnings![0]).toMatch(/AI/);
  });

  it('warns (does not throw) when the feature read-back fails', async () => {
    setupFetchMock([{ id: 'cr_1' }, { _status: 500, _body: { error: { code: 2, message: 'temporary' } } }]);
    const r = await createAdCreative({ ...base, creative_features_spec: SPEC }, TOKEN);
    expect(r.creative_id).toBe('cr_1');
    expect(r.creative_features_spec).toEqual({ image_touchups: null, text_generation: null });
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings![0]).toMatch(/cr_1/);
    expect(r.warnings![0]).toMatch(/creative_features_spec/);
    expect(r.warnings![0]).toMatch(/temporary/);
  });

  it('placement_images: reads the features from its read-back and merges mismatch warnings', async () => {
    const { calls } = setupFetchMock([
      { id: 'cr_1' },
      {
        id: 'cr_1',
        asset_feed_spec: { optimization_type: 'PLACEMENT', asset_customization_rules: [{}, {}] },
        degrees_of_freedom_spec: { creative_features_spec: { image_touchups: { enroll_status: 'OPT_OUT' } } },
      },
    ]);
    const r = await createAdCreative(
      {
        ...base,
        image_hash: undefined,
        placement_images: { feed_image_hash: 'h_feed', vertical_image_hash: 'h_vert' },
        creative_features_spec: { image_touchups: { enroll_status: 'OPT_IN' } },
      },
      TOKEN,
    );
    expect(calls).toHaveLength(2);
    expect(new URL(calls[1]!.url).searchParams.get('fields')).toMatch(/degrees_of_freedom_spec/);
    expect(r.mode).toBe('placement');
    expect(r.creative_features_spec).toEqual({ image_touchups: 'OPT_OUT' });
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings![0]).toMatch(/image_touchups.*requested OPT_IN.*stored OPT_OUT/);
  });

  it('merges the Instagram identity warning with the feature warnings', async () => {
    setupFetchMock([
      { id: 'cr_1' },
      { id: 'cr_1' }, // IG read-back: identity dropped
      { id: 'cr_1', degrees_of_freedom_spec: { creative_features_spec: { image_touchups: { enroll_status: 'OPT_OUT' } } } },
    ]);
    const r = await createAdCreative(
      { ...base, instagram_user_id: 'ig_9', creative_features_spec: { image_touchups: { enroll_status: 'OPT_IN' } } },
      TOKEN,
    );
    expect(r.instagram_user_id).toBeNull();
    expect(r.creative_features_spec).toEqual({ image_touchups: 'OPT_OUT' });
    expect(r.warnings).toHaveLength(2);
    expect(r.warnings!.join(' ')).toMatch(/Instagram identity/);
    expect(r.warnings!.join(' ')).toMatch(/image_touchups/);
  });

  it('passes the Graph error through with user_msg and subcode (catalog-only feature)', async () => {
    const { calls } = setupFetchMock([
      {
        _status: 400,
        _body: {
          error: {
            message: 'Invalid parameter',
            code: 100,
            error_subcode: 3858293,
            error_user_msg: 'No catalog selected',
          },
        },
      },
    ]);
    const p = createAdCreative(
      { ...base, creative_features_spec: { image_background_gen: { enroll_status: 'OPT_IN' } } },
      TOKEN,
    );
    await expect(p).rejects.toThrow(/user_msg="No catalog selected"/);
    await expect(p).rejects.toThrow(/subcode=3858293/);
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0]!.body.get('degrees_of_freedom_spec')!)).toEqual({
      creative_features_spec: { image_background_gen: { enroll_status: 'OPT_IN' } },
    });
  });
});

describe('TOOL_CREATE_AD_CREATIVE schema: creative_features_spec', () => {
  it('declares creative_features_spec as a map of feature -> {enroll_status: OPT_IN|OPT_OUT}', () => {
    const tool = TOOLS.find((t) => t.name === 'meta_ads_create_ad_creative')!;
    const props = tool.inputSchema.properties as Record<string, Record<string, unknown>>;
    const cfs = props.creative_features_spec!;
    expect(cfs).toBeDefined();
    expect(cfs.type).toBe('object');
    const value = cfs.additionalProperties as {
      type: string;
      required: string[];
      properties: { enroll_status: { type: string; enum: string[] } };
    };
    expect(value.type).toBe('object');
    expect(value.required).toEqual(['enroll_status']);
    expect(value.properties.enroll_status.enum).toEqual(['OPT_IN', 'OPT_OUT']);
    expect(String(cfs.description)).toMatch(/create time/i);
    expect(String(cfs.description)).toMatch(/No catalog selected/);
    expect(String(cfs.description)).toMatch(/text_generation/);
    expect(tool.inputSchema.required).not.toContain('creative_features_spec');
    expect(tool.description).toMatch(/creative_features_spec/);
  });
});

/* ========================================================================= */
/* createAd                                                                   */
/* ========================================================================= */

describe('createAd', () => {
  const base = {
    account_id: 'act_123',
    name: 'AD1',
    adset_id: 'as_1',
    creative_id: 'cr_1',
  };

  it('returns ad_id from response', async () => {
    setupFetchMock([{ id: 'ad_999' }]);
    const r = await createAd(base, TOKEN);
    expect(r.ad_id).toBe('ad_999');
  });

  it('POSTs to /{account_id}/ads', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAd(base, TOKEN);
    expect(calls[0]?.url).toMatch(/\/act_123\/ads$/);
  });

  it('passes name and adset_id', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAd(base, TOKEN);
    expect(calls[0]?.body.get('name')).toBe('AD1');
    expect(calls[0]?.body.get('adset_id')).toBe('as_1');
  });

  it('JSON-serializes creative ref', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAd(base, TOKEN);
    expect(JSON.parse(calls[0]!.body.get('creative')!)).toEqual({ creative_id: 'cr_1' });
  });

  it('defaults status to PAUSED', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await createAd(base, TOKEN);
    expect(calls[0]?.body.get('status')).toBe('PAUSED');
  });

  it('refuses status=ACTIVE before any request', async () => {
    const { calls } = setupFetchMock([{ id: '1' }]);
    await expect(createAd({ ...base, status: 'ACTIVE' }, TOKEN)).rejects.toThrow(
      /PAUSED only.*meta_ads_update_object_status/,
    );
    expect(calls).toEqual([]);
  });
});

/* ========================================================================= */
/* uploadImage                                                                */
/* ========================================================================= */

describe('uploadImage', () => {
  it('returns image_hash and url from response', async () => {
    setupFetchMock([
      { images: { bytes: { hash: 'abc123', url: 'https://scontent.fb/img.jpg' } } },
    ]);
    const r = await uploadImage(
      { account_id: 'act_123', image_bytes: Buffer.from('fakejpegbytes').toString('base64') },
      TOKEN,
    );
    expect(r.image_hash).toBe('abc123');
    expect(r.url).toBe('https://scontent.fb/img.jpg');
  });

  it('POSTs to /{account_id}/adimages', async () => {
    const { calls } = setupFetchMock([{ images: { bytes: { hash: 'h', url: 'u' } } }]);
    await uploadImage(
      { account_id: 'act_123', image_bytes: Buffer.from('x').toString('base64') },
      TOKEN,
    );
    expect(calls[0]?.url).toMatch(/\/act_123\/adimages$/);
  });

  it('normalizes account_id', async () => {
    const { calls } = setupFetchMock([{ images: { bytes: { hash: 'h', url: 'u' } } }]);
    await uploadImage(
      { account_id: '777', image_bytes: Buffer.from('x').toString('base64') },
      TOKEN,
    );
    expect(calls[0]?.url).toMatch(/\/act_777\/adimages$/);
  });

  it('passes image bytes in the bytes form field', async () => {
    const { calls } = setupFetchMock([{ images: { bytes: { hash: 'h', url: 'u' } } }]);
    const b64 = Buffer.from('jpegpayload').toString('base64');
    await uploadImage({ account_id: 'act_123', image_bytes: b64 }, TOKEN);
    expect(calls[0]?.body.get('bytes')).toBe(b64);
  });

  it('throws on Graph error', async () => {
    setupFetchMock([{ _status: 400, _body: { error: { code: 100, message: 'image too big' } } }]);
    await expect(
      uploadImage({ account_id: 'act_123', image_bytes: 'AAAA' }, TOKEN),
    ).rejects.toThrow(/too big/);
  });

  it('throws when neither image_bytes nor image_path provided', async () => {
    setupFetchMock([]);
    await expect(uploadImage({ account_id: 'act_123' } as never, TOKEN)).rejects.toThrow(/image/i);
  });
});
