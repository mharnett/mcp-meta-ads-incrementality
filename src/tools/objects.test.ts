import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  getCampaign,
  getAdSet,
  getAd,
  getCreative,
  updateCampaign,
  updateAdSet,
  CAMPAIGN_FIELDS,
  ADSET_FIELDS,
  AD_FIELDS,
  CREATIVE_FIELDS,
} from './objects.js';

interface CapturedCall {
  url: URL;
  method: string;
  body: URLSearchParams;
}

function setupFetchMock(responses: Array<unknown | { _status: number; _body: unknown }>) {
  const calls: CapturedCall[] = [];
  let i = 0;
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.body ? new URLSearchParams(String(init.body)) : new URLSearchParams();
    calls.push({ url: new URL(url), method: init?.method ?? 'GET', body });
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
const GRAPH_ERROR = {
  _status: 400,
  _body: { error: { message: 'Invalid parameter', code: 100, error_subcode: 1487756 } },
};

/* ------------------------------------------------------------------------- */
/* Reads                                                                       */
/* ------------------------------------------------------------------------- */

const READS = [
  { label: 'getCampaign', fn: getCampaign, fields: CAMPAIGN_FIELDS, must: ['spend_cap', 'effective_status', 'objective'] },
  {
    label: 'getAdSet',
    fn: getAdSet,
    fields: ADSET_FIELDS,
    must: ['targeting', 'attribution_spec', 'promoted_object', 'daily_budget', 'effective_status'],
  },
  { label: 'getAd', fn: getAd, fields: AD_FIELDS, must: ['creative{id,name}', 'effective_status', 'adset_id'] },
  {
    label: 'getCreative',
    fn: getCreative,
    fields: CREATIVE_FIELDS,
    must: ['object_story_spec', 'url_tags', 'call_to_action_type'],
  },
] as const;

describe.each(READS)('$label', ({ fn, fields, must }) => {
  it('GETs /{id} with the default field list', async () => {
    const { calls } = setupFetchMock([{ id: '42', name: 'x' }]);
    await fn({ id: '42' }, TOKEN);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe('GET');
    expect(calls[0]!.url.pathname.endsWith('/42')).toBe(true);
    expect(calls[0]!.url.searchParams.get('fields')).toBe(fields.join(','));
  });

  it(`asks for ${must.join(', ')} by default`, () => {
    for (const f of must) expect(fields).toContain(f);
  });

  it('uses caller fields when given', async () => {
    const { calls } = setupFetchMock([{ id: '42' }]);
    await fn({ id: '42', fields: ['id', 'name'] }, TOKEN);
    expect(calls[0]!.url.searchParams.get('fields')).toBe('id,name');
  });

  it('returns the Graph object as-is', async () => {
    setupFetchMock([{ id: '42', name: 'Thing', status: 'PAUSED' }]);
    expect(await fn({ id: '42' }, TOKEN)).toEqual({ id: '42', name: 'Thing', status: 'PAUSED' });
  });

  it('throws when id is missing', async () => {
    setupFetchMock([]);
    await expect(fn({ id: '' }, TOKEN)).rejects.toThrow(/id is required/);
  });

  it('throws on Graph error', async () => {
    setupFetchMock([GRAPH_ERROR]);
    await expect(fn({ id: '42' }, TOKEN)).rejects.toThrow(/Invalid parameter.*code=100/);
  });
});

/* ------------------------------------------------------------------------- */
/* updateCampaign                                                              */
/* ------------------------------------------------------------------------- */

describe('updateCampaign', () => {
  it('POSTs only the fields given to /{campaign_id}', async () => {
    const { calls } = setupFetchMock([{ success: true }]);
    await updateCampaign({ campaign_id: 'c1', spend_cap: 100000 }, TOKEN);
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.url.pathname.endsWith('/c1')).toBe(true);
    expect(calls[0]!.body.get('spend_cap')).toBe('100000');
    expect(calls[0]!.body.has('name')).toBe(false);
  });

  it('sends name, bid_strategy and stop_time', async () => {
    const { calls } = setupFetchMock([{ success: true }]);
    await updateCampaign(
      { campaign_id: 'c1', name: 'New', bid_strategy: 'COST_CAP', stop_time: '2027-01-31T23:59:00-0800' },
      TOKEN,
    );
    expect(calls[0]!.body.get('name')).toBe('New');
    expect(calls[0]!.body.get('bid_strategy')).toBe('COST_CAP');
    expect(calls[0]!.body.get('stop_time')).toBe('2027-01-31T23:59:00-0800');
  });

  it('returns success and the fields it sent', async () => {
    setupFetchMock([{ success: true }]);
    const r = await updateCampaign({ campaign_id: 'c1', spend_cap: 100000 }, TOKEN);
    expect(r).toEqual({ object_id: 'c1', updated: { spend_cap: '100000' }, success: true });
  });

  it('reports success=false when Graph returns success=false', async () => {
    setupFetchMock([{ success: false }]);
    const r = await updateCampaign({ campaign_id: 'c1', name: 'x' }, TOKEN);
    expect(r.success).toBe(false);
  });

  it('refuses a call with nothing to update, before any Graph request', async () => {
    const { calls } = setupFetchMock([]);
    await expect(updateCampaign({ campaign_id: 'c1' }, TOKEN)).rejects.toThrow(/nothing to update/);
    expect(calls).toHaveLength(0);
  });

  it.each([
    ['status', 'meta_ads_update_object_status'],
    ['daily_budget', 'meta_ads_update_budget'],
    ['lifetime_budget', 'meta_ads_update_budget'],
  ])('refuses %s and points to %s, before any Graph request', async (field, tool) => {
    const { calls } = setupFetchMock([]);
    await expect(
      updateCampaign({ campaign_id: 'c1', [field]: field === 'status' ? 'ACTIVE' : 5000 } as never, TOKEN),
    ).rejects.toThrow(tool);
    expect(calls).toHaveLength(0);
  });

  it('refuses a field it does not know, before any Graph request', async () => {
    const { calls } = setupFetchMock([]);
    await expect(
      updateCampaign({ campaign_id: 'c1', objective: 'OUTCOME_SALES' } as never, TOKEN),
    ).rejects.toThrow(/objective/);
    expect(calls).toHaveLength(0);
  });

  it('throws when campaign_id is missing', async () => {
    setupFetchMock([]);
    await expect(updateCampaign({ campaign_id: '', name: 'x' }, TOKEN)).rejects.toThrow(/campaign_id is required/);
  });

  it('throws on Graph error', async () => {
    setupFetchMock([GRAPH_ERROR]);
    await expect(updateCampaign({ campaign_id: 'c1', name: 'x' }, TOKEN)).rejects.toThrow(/code=100/);
  });
});

/* ------------------------------------------------------------------------- */
/* updateAdSet                                                                 */
/* ------------------------------------------------------------------------- */

describe('updateAdSet', () => {
  it('JSON-serializes targeting and attribution_spec', async () => {
    const { calls } = setupFetchMock([{ success: true }]);
    const targeting = { geo_locations: { countries: ['US'] }, age_min: 22, age_max: 45 };
    const attribution_spec = [{ event_type: 'CLICK_THROUGH', window_days: 1 }];
    await updateAdSet({ adset_id: 'as1', targeting, attribution_spec }, TOKEN);
    expect(calls[0]!.url.pathname.endsWith('/as1')).toBe(true);
    expect(JSON.parse(calls[0]!.body.get('targeting')!)).toEqual(targeting);
    expect(JSON.parse(calls[0]!.body.get('attribution_spec')!)).toEqual(attribution_spec);
  });

  it('sends is_incremental_attribution_enabled as a string, false included', async () => {
    const { calls } = setupFetchMock([{ success: true }, { success: true }]);
    await updateAdSet({ adset_id: 'as1', is_incremental_attribution_enabled: true }, TOKEN);
    await updateAdSet({ adset_id: 'as1', is_incremental_attribution_enabled: false }, TOKEN);
    expect(calls[0]!.body.get('is_incremental_attribution_enabled')).toBe('true');
    expect(calls[1]!.body.get('is_incremental_attribution_enabled')).toBe('false');
  });

  it('sends name, bid_strategy, bid_amount, start_time and end_time', async () => {
    const { calls } = setupFetchMock([{ success: true }]);
    await updateAdSet(
      {
        adset_id: 'as1',
        name: 'AS',
        bid_strategy: 'COST_CAP',
        bid_amount: 2500,
        start_time: '2026-12-16T00:00:00-0800',
        end_time: '2027-01-15T00:00:00-0800',
      },
      TOKEN,
    );
    const b = calls[0]!.body;
    expect(b.get('name')).toBe('AS');
    expect(b.get('bid_strategy')).toBe('COST_CAP');
    expect(b.get('bid_amount')).toBe('2500');
    expect(b.get('start_time')).toBe('2026-12-16T00:00:00-0800');
    expect(b.get('end_time')).toBe('2027-01-15T00:00:00-0800');
  });

  it('sends nothing it was not given', async () => {
    const { calls } = setupFetchMock([{ success: true }]);
    await updateAdSet({ adset_id: 'as1', name: 'AS' }, TOKEN);
    expect([...calls[0]!.body.keys()].filter((k) => k !== 'access_token')).toEqual(['name']);
  });

  it('refuses a call with nothing to update, before any Graph request', async () => {
    const { calls } = setupFetchMock([]);
    await expect(updateAdSet({ adset_id: 'as1' }, TOKEN)).rejects.toThrow(/nothing to update/);
    expect(calls).toHaveLength(0);
  });

  it.each([
    ['status', 'meta_ads_update_object_status'],
    ['daily_budget', 'meta_ads_update_budget'],
    ['lifetime_budget', 'meta_ads_update_budget'],
  ])('refuses %s and points to %s, before any Graph request', async (field, tool) => {
    const { calls } = setupFetchMock([]);
    await expect(
      updateAdSet({ adset_id: 'as1', [field]: field === 'status' ? 'ACTIVE' : 5000 } as never, TOKEN),
    ).rejects.toThrow(tool);
    expect(calls).toHaveLength(0);
  });

  it.each(['optimization_goal', 'promoted_object', 'billing_event', 'destination_type'])(
    'refuses create-time-only %s, before any Graph request',
    async (field) => {
      const { calls } = setupFetchMock([]);
      await expect(updateAdSet({ adset_id: 'as1', [field]: 'X' } as never, TOKEN)).rejects.toThrow(field);
      expect(calls).toHaveLength(0);
    },
  );

  it('throws when adset_id is missing', async () => {
    setupFetchMock([]);
    await expect(updateAdSet({ adset_id: '', name: 'x' }, TOKEN)).rejects.toThrow(/adset_id is required/);
  });

  it('throws on Graph error', async () => {
    setupFetchMock([GRAPH_ERROR]);
    await expect(updateAdSet({ adset_id: 'as1', name: 'x' }, TOKEN)).rejects.toThrow(/code=100/);
  });
});
