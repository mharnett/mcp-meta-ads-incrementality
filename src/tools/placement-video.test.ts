import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAdCreative, uploadVideo } from './campaign-build.js';

/* ------------------------------------------------------------------------- */
/* Fetch mocking (handles both urlencoded and multipart bodies)               */
/* ------------------------------------------------------------------------- */

interface CapturedCall {
  url: string;
  method: string;
  form: URLSearchParams;
  multipart: FormData | null;
}

function setupFetchMock(responses: Array<unknown | { _status: number; _body: unknown }>) {
  const calls: CapturedCall[] = [];
  let i = 0;
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const raw = init?.body;
    const multipart = raw instanceof FormData ? raw : null;
    const form = multipart ? new URLSearchParams() : new URLSearchParams(raw ? String(raw) : '');
    calls.push({ url: String(url), method: init?.method ?? 'GET', form, multipart });
    const next = responses[i++] ?? {};
    if (next && typeof next === 'object' && '_status' in next) {
      const r = next as { _status: number; _body: unknown };
      return new Response(JSON.stringify(r._body), { status: r._status });
    }
    return new Response(JSON.stringify(next), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}

beforeEach(() => vi.restoreAllMocks());
afterEach(() => vi.unstubAllGlobals());

const TOKEN = 'TT';

/* ========================================================================= */
/* createAdCreative: placement_images                                        */
/* ========================================================================= */

describe('createAdCreative: placement_images (per-placement 4:5 + 9:16)', () => {
  const base = {
    account_id: 'act_123',
    name: 'Giveaway-CommunityFocus',
    page_id: '111',
    link: 'https://neonone.com/',
    message: 'Primary text',
    headline: 'Headline',
    description: 'Description',
    lead_gen_form_id: 'form_9',
    instagram_user_id: 'ig_9',
    url_tags: 'utm_source=facebook',
    placement_images: { feed_image_hash: 'h_feed', vertical_image_hash: 'h_vert' },
  };

  /** A read-back that matches what was sent: form kept, both rules present. */
  const goodReadBack = {
    id: 'cr_1',
    instagram_user_id: 'ig_9',
    asset_feed_spec: {
      call_to_actions: [{ type: 'SIGN_UP', value: { lead_gen_form_id: 'form_9' } }],
      asset_customization_rules: [{ priority: 1 }, { priority: 2 }],
    },
  };

  function sentSpecs(call: CapturedCall) {
    return {
      oss: JSON.parse(call.form.get('object_story_spec')!),
      afs: JSON.parse(call.form.get('asset_feed_spec')!),
    };
  }

  it('builds a PLACEMENT asset_feed_spec with the lead form in call_to_actions', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_1' }, goodReadBack]);
    const r = await createAdCreative(base, TOKEN);
    const { oss, afs } = sentSpecs(calls[0]!);

    expect(r.mode).toBe('placement');
    expect(afs.optimization_type).toBe('PLACEMENT');
    expect(afs.ad_formats).toEqual(['SINGLE_IMAGE']);
    expect(afs.call_to_action_types).toEqual(['SIGN_UP']);
    expect(afs.call_to_actions).toEqual([{ type: 'SIGN_UP', value: { lead_gen_form_id: 'form_9' } }]);
    expect(afs.link_urls).toEqual([{ website_url: 'https://neonone.com/' }]);
    expect(afs.bodies).toEqual([{ text: 'Primary text' }]);
    expect(afs.titles).toEqual([{ text: 'Headline' }]);
    expect(afs.descriptions).toEqual([{ text: 'Description' }]);
    // object_story_spec carries identity only; the image and link live in the feed spec.
    expect(oss).toEqual({ page_id: '111', instagram_user_id: 'ig_9' });
    expect(calls[0]!.form.get('url_tags')).toBe('utm_source=facebook');
  });

  it('labels both images and keys each rule on its image_label', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_1' }, goodReadBack]);
    await createAdCreative(base, TOKEN);
    const { afs } = sentSpecs(calls[0]!);

    const labelOf = (hash: string) =>
      afs.images.find((i: { hash: string }) => i.hash === hash).adlabels[0].name;
    const feedLabel = labelOf('h_feed');
    const vertLabel = labelOf('h_vert');
    expect(feedLabel).not.toBe(vertLabel);

    const [feedRule, vertRule] = afs.asset_customization_rules;
    expect(feedRule.image_label).toEqual({ name: feedLabel });
    expect(feedRule.priority).toBe(1);
    expect(feedRule.customization_spec.facebook_positions).toEqual(['feed', 'profile_feed']);
    expect(feedRule.customization_spec.instagram_positions).toEqual(['stream', 'profile_feed']);

    expect(vertRule.image_label).toEqual({ name: vertLabel });
    expect(vertRule.priority).toBe(2);
  });

  it('puts Stories AND Reels on the 9:16 image by default', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_1' }, goodReadBack]);
    await createAdCreative(base, TOKEN);
    const vert = sentSpecs(calls[0]!).afs.asset_customization_rules[1].customization_spec;
    expect(vert.publisher_platforms).toEqual(['facebook', 'instagram']);
    expect(vert.facebook_positions).toEqual(['story', 'facebook_reels']);
    expect(vert.instagram_positions).toEqual(['story', 'reels']);
  });

  it('include_reels=false keeps the 9:16 image on Stories only', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_1' }, goodReadBack]);
    await createAdCreative(
      { ...base, placement_images: { ...base.placement_images, include_reels: false } },
      TOKEN,
    );
    const vert = sentSpecs(calls[0]!).afs.asset_customization_rules[1].customization_spec;
    expect(vert.facebook_positions).toEqual(['story']);
    expect(vert.instagram_positions).toEqual(['story']);
  });

  it('a non-form CTA sends call_to_action_types but no lead form', async () => {
    const { calls } = setupFetchMock([{ id: 'cr_1' }, { ...goodReadBack, asset_feed_spec: { asset_customization_rules: [{}, {}] } }]);
    await createAdCreative(
      { ...base, lead_gen_form_id: undefined, call_to_action: { type: 'LEARN_MORE' } },
      TOKEN,
    );
    const { afs } = sentSpecs(calls[0]!);
    expect(afs.call_to_action_types).toEqual(['LEARN_MORE']);
    expect(JSON.stringify(afs)).not.toContain('lead_gen_form_id');
  });

  it('refuses placement_images combined with image_hash or video_id, creating nothing', async () => {
    const { fetchMock } = setupFetchMock([]);
    await expect(createAdCreative({ ...base, image_hash: 'h_x' }, TOKEN)).rejects.toThrow(/placement_images/);
    await expect(createAdCreative({ ...base, video_id: 'v_1' }, TOKEN)).rejects.toThrow(/placement_images/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses placement_images with multiple text variants', async () => {
    const { fetchMock } = setupFetchMock([]);
    await expect(
      createAdCreative({ ...base, message: undefined, messages: ['A', 'B'] }, TOKEN),
    ).rejects.toThrow(/placement_images/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses when either hash is missing', async () => {
    setupFetchMock([]);
    await expect(
      createAdCreative({ ...base, placement_images: { feed_image_hash: 'h_feed' } as never }, TOKEN),
    ).rejects.toThrow(/vertical_image_hash/);
  });

  it('reads back and warns when Meta dropped the lead form', async () => {
    setupFetchMock([
      { id: 'cr_1' },
      { ...goodReadBack, asset_feed_spec: { call_to_action_types: ['SIGN_UP'], asset_customization_rules: [{}, {}] } },
    ]);
    const r = await createAdCreative(base, TOKEN);
    expect(r.warnings?.join(' ')).toMatch(/lead form/i);
    expect(r.warnings?.join(' ')).toContain('form_9');
  });

  it('reads back and warns when placement rules are missing', async () => {
    setupFetchMock([
      { id: 'cr_1' },
      { ...goodReadBack, asset_feed_spec: { call_to_actions: goodReadBack.asset_feed_spec.call_to_actions } },
    ]);
    const r = await createAdCreative(base, TOKEN);
    expect(r.warnings?.join(' ')).toMatch(/placement rules/i);
  });

  it('no warnings when the read-back matches', async () => {
    setupFetchMock([{ id: 'cr_1' }, goodReadBack]);
    const r = await createAdCreative(base, TOKEN);
    expect(r.warnings).toBeUndefined();
    expect(r.instagram_user_id).toBe('ig_9');
  });
});

/* ========================================================================= */
/* uploadVideo                                                                */
/* ========================================================================= */

describe('uploadVideo', () => {
  const noSleep = async () => {};
  let videoPath: string;

  beforeEach(() => {
    const dir = mkdtempSync(join(tmpdir(), 'vid-'));
    videoPath = join(dir, 'clip.mp4');
    writeFileSync(videoPath, Buffer.from('fake-mp4-bytes'));
  });

  it('POSTs the file as multipart `source` to /{account}/advideos', async () => {
    const { calls } = setupFetchMock([
      { id: 'v_1' },
      { status: { video_status: 'ready' } },
      { data: [{ uri: 'https://thumb/1.jpg', is_preferred: true }] },
    ]);
    await uploadVideo({ account_id: '123', video_path: videoPath, name: 'Clip' }, TOKEN, { sleep: noSleep });
    expect(calls[0]!.url).toMatch(/\/act_123\/advideos$/);
    expect(calls[0]!.method).toBe('POST');
    const mp = calls[0]!.multipart!;
    expect(mp).not.toBeNull();
    const src = mp.get('source') as File;
    expect(src).toBeInstanceOf(Blob);
    expect(Buffer.from(await src.arrayBuffer()).toString()).toBe('fake-mp4-bytes');
    expect(mp.get('name')).toBe('Clip');
    expect(mp.get('access_token')).toBe(TOKEN);
  });

  it('polls until ready and returns the preferred thumbnail', async () => {
    const sleep = vi.fn(async () => {});
    const { calls } = setupFetchMock([
      { id: 'v_1' },
      { status: { video_status: 'processing' } },
      { status: { video_status: 'processing' } },
      { status: { video_status: 'ready' } },
      { data: [{ uri: 'https://thumb/a.jpg', is_preferred: false }, { uri: 'https://thumb/b.jpg', is_preferred: true }] },
    ]);
    const r = await uploadVideo({ account_id: 'act_123', video_path: videoPath }, TOKEN, { sleep });
    expect(r).toEqual({
      video_id: 'v_1',
      account_id: 'act_123',
      video_status: 'ready',
      thumbnail_url: 'https://thumb/b.jpg',
    });
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(calls[1]!.url).toContain('/v_1?');
    expect(calls[4]!.url).toContain('/v_1/thumbnails');
  });

  it('throws with the video id when processing errors', async () => {
    setupFetchMock([
      { id: 'v_1' },
      { status: { video_status: 'error', processing_progress: 0 } },
    ]);
    await expect(
      uploadVideo({ account_id: 'act_123', video_path: videoPath }, TOKEN, { sleep: noSleep }),
    ).rejects.toThrow(/v_1.*error/);
  });

  it('times out loudly, naming the video id, instead of returning a half-ready video', async () => {
    const processing = { status: { video_status: 'processing' } };
    setupFetchMock([{ id: 'v_1' }, ...Array(20).fill(processing)]);
    await expect(
      uploadVideo(
        { account_id: 'act_123', video_path: videoPath, timeout_seconds: 3 },
        TOKEN,
        { sleep: noSleep, pollIntervalMs: 1000 },
      ),
    ).rejects.toThrow(/v_1.*not ready/);
  });

  it('wait_until_ready=false returns right after upload', async () => {
    const { calls } = setupFetchMock([{ id: 'v_1' }]);
    const r = await uploadVideo(
      { account_id: 'act_123', video_path: videoPath, wait_until_ready: false },
      TOKEN,
      { sleep: noSleep },
    );
    expect(r.video_id).toBe('v_1');
    expect(r.video_status).toBe('uploaded');
    expect(calls).toHaveLength(1);
  });

  it('throws on a Graph upload error', async () => {
    setupFetchMock([{ _status: 400, _body: { error: { code: 100, message: 'bad video' } } }]);
    await expect(
      uploadVideo({ account_id: 'act_123', video_path: videoPath }, TOKEN, { sleep: noSleep }),
    ).rejects.toThrow(/bad video/);
  });

  it('refuses without a video_path', async () => {
    const { fetchMock } = setupFetchMock([]);
    await expect(uploadVideo({ account_id: 'act_123' } as never, TOKEN)).rejects.toThrow(/video_path/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
