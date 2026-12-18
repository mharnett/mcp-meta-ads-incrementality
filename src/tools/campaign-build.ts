/**
 * Tier 1 write tools: campaign / ad set / ad creative / ad / image upload.
 *
 * Every object is created PAUSED so MCP callers can build a full campaign
 * hierarchy without going live. Any other status on create is refused (see
 * lib/create-status); callers enable objects separately, after review, with
 * meta_ads_update_object_status or in Ads Manager.
 *
 * Image uploads use Meta's `bytes` form field (base64-encoded image data) —
 * keeps everything on the standard form-urlencoded POST shape used by lib/graph.
 */
import { graphGet, graphPost, graphPostMultipart } from '../lib/graph.js';
import { pausedCreateStatus } from '../lib/create-status.js';

function normalizeAccountId(accountId: string): string {
  return accountId.startsWith('act_') ? accountId : `act_${accountId}`;
}

/* ------------------------------------------------------------------------- */
/* createCampaign                                                             */
/* ------------------------------------------------------------------------- */

export interface CreateCampaignInput {
  account_id: string;
  name: string;
  objective: string;
  /** Must be PAUSED (the default); anything else is refused. */
  status?: string;
  special_ad_categories?: string[];
  buying_type?: 'AUCTION' | 'RESERVED';
  daily_budget?: number;
  lifetime_budget?: number;
  /**
   * Whether ad sets in this campaign can share up to 20% of each other's budget.
   * Meta requires this to be explicitly true/false whenever the campaign itself
   * has no daily_budget/lifetime_budget (ABO) — omitting it 400s with subcode
   * 4834011. Defaults to false (no sharing) for ABO campaigns when not passed;
   * omitted entirely for CBO campaigns unless explicitly set.
   */
  is_adset_budget_sharing_enabled?: boolean;
}

export interface CreateCampaignResult {
  campaign_id: string;
  account_id: string;
  name: string;
  status: string;
}

export async function createCampaign(
  input: CreateCampaignInput,
  accessToken: string,
): Promise<CreateCampaignResult> {
  const status = pausedCreateStatus('meta_ads_create_campaign', input.status);
  const account = normalizeAccountId(input.account_id);
  const body: Record<string, string> = {
    name: input.name,
    objective: input.objective,
    status,
    special_ad_categories: JSON.stringify(input.special_ad_categories ?? []),
    buying_type: input.buying_type ?? 'AUCTION',
  };
  if (input.daily_budget !== undefined) body.daily_budget = String(input.daily_budget);
  if (input.lifetime_budget !== undefined) body.lifetime_budget = String(input.lifetime_budget);

  const isCbo = input.daily_budget !== undefined || input.lifetime_budget !== undefined;
  if (input.is_adset_budget_sharing_enabled !== undefined) {
    body.is_adset_budget_sharing_enabled = String(input.is_adset_budget_sharing_enabled);
  } else if (!isCbo) {
    body.is_adset_budget_sharing_enabled = 'false';
  }

  const res = await graphPost<{ id: string }>(`${account}/campaigns`, accessToken, body);
  return { campaign_id: res.id, account_id: account, name: input.name, status };
}

/* ------------------------------------------------------------------------- */
/* createAdSet                                                                */
/* ------------------------------------------------------------------------- */

export interface CreateAdSetInput {
  account_id: string;
  campaign_id: string;
  name: string;
  optimization_goal: string;
  billing_event: 'IMPRESSIONS' | 'LINK_CLICKS' | 'POST_ENGAGEMENT' | 'THRUPLAY';
  bid_strategy?: 'LOWEST_COST_WITHOUT_CAP' | 'LOWEST_COST_WITH_BID_CAP' | 'COST_CAP';
  bid_amount?: number;
  targeting: Record<string, unknown>;
  /** Must be PAUSED (the default); anything else is refused. */
  status?: string;
  daily_budget?: number;
  lifetime_budget?: number;
  promoted_object?: Record<string, unknown>;
  destination_type?: string;
  attribution_spec?: Array<{ event_type: string; window_days: number }>;
  is_incremental_attribution_enabled?: boolean;
  start_time?: string;
  end_time?: string;
}

export interface CreateAdSetResult {
  adset_id: string;
  account_id: string;
  campaign_id: string;
  name: string;
  status: string;
}

/**
 * Conversion goals that get Meta's Incremental attribution unless the caller passes
 * is_incremental_attribution_enabled explicitly. Other goals (on-ad lead forms, reach,
 * clicks) send no flag, so Meta keeps its own default for them.
 */
const INCREMENTAL_ATTRIBUTION_DEFAULT_GOALS: ReadonlySet<string> = new Set([
  'OFFSITE_CONVERSIONS',
  'VALUE',
]);

export async function createAdSet(
  input: CreateAdSetInput,
  accessToken: string,
): Promise<CreateAdSetResult> {
  const status = pausedCreateStatus('meta_ads_create_adset', input.status);
  if (input.daily_budget !== undefined && input.lifetime_budget !== undefined) {
    throw new Error('createAdSet: pass daily_budget OR lifetime_budget, not both.');
  }
  if (input.daily_budget === undefined && input.lifetime_budget === undefined) {
    throw new Error(
      'createAdSet: budget required. Pass daily_budget or lifetime_budget, or set the budget on the parent campaign (CBO).',
    );
  }

  const account = normalizeAccountId(input.account_id);
  const body: Record<string, string> = {
    name: input.name,
    campaign_id: input.campaign_id,
    optimization_goal: input.optimization_goal,
    billing_event: input.billing_event,
    bid_strategy: input.bid_strategy ?? 'LOWEST_COST_WITHOUT_CAP',
    targeting: JSON.stringify(input.targeting),
    status,
  };
  if (input.daily_budget !== undefined) body.daily_budget = String(input.daily_budget);
  if (input.lifetime_budget !== undefined) body.lifetime_budget = String(input.lifetime_budget);
  if (input.bid_amount !== undefined) body.bid_amount = String(input.bid_amount);
  if (input.promoted_object) body.promoted_object = JSON.stringify(input.promoted_object);
  if (input.destination_type) body.destination_type = input.destination_type;
  if (input.attribution_spec) body.attribution_spec = JSON.stringify(input.attribution_spec);
  const incremental =
    input.is_incremental_attribution_enabled ??
    (INCREMENTAL_ATTRIBUTION_DEFAULT_GOALS.has(input.optimization_goal) ? true : undefined);
  if (incremental !== undefined) {
    body.is_incremental_attribution_enabled = String(incremental);
  }
  if (input.start_time) body.start_time = input.start_time;
  if (input.end_time) body.end_time = input.end_time;

  const res = await graphPost<{ id: string }>(`${account}/adsets`, accessToken, body);
  return {
    adset_id: res.id,
    account_id: account,
    campaign_id: input.campaign_id,
    name: input.name,
    status,
  };
}

/* ------------------------------------------------------------------------- */
/* createAdCreative                                                            */
/* ------------------------------------------------------------------------- */

export interface CallToAction {
  type: string;
  value?: { link?: string; lead_gen_form_id?: string };
}

export interface PlacementImages {
  /** 4:5 (or 1:1) image for Facebook/Instagram Feed and profile feed. */
  feed_image_hash: string;
  /** 9:16 image for Stories (and Reels, unless include_reels is false). */
  vertical_image_hash: string;
  /** Default true: the 9:16 image also serves Facebook and Instagram Reels. */
  include_reels?: boolean;
}

export interface CreateAdCreativeInput {
  account_id: string;
  name: string;
  page_id: string;
  image_hash?: string;
  /**
   * Per-placement images: Feed gets feed_image_hash, Stories/Reels get
   * vertical_image_hash. Builds a PLACEMENT asset_feed_spec (the shape Ads
   * Manager writes for "customize media per placement"), with the lead form in
   * asset_feed_spec.call_to_actions. Single text variant only; not combinable
   * with image_hash or video_id.
   */
  placement_images?: PlacementImages;
  /** Ad-account video library id (from meta_ads_upload_video or Ads Manager). Routes the creative through object_story_spec.video_data instead of link_data. */
  video_id?: string;
  /** Optional thumbnail override for a video creative; Meta auto-generates one if omitted. */
  thumbnail_url?: string;
  link: string;
  /** Single primary text. Mutually exclusive with `messages`. */
  message?: string;
  /** Up to 5 primary texts (Flexible Ads / asset_feed_spec). */
  messages?: string[];
  /** Single headline. Mutually exclusive with `headlines`. */
  headline?: string;
  /** Up to 5 headlines. */
  headlines?: string[];
  /** Single description. Mutually exclusive with `descriptions`. */
  description?: string;
  /** Up to 5 descriptions. */
  descriptions?: string[];
  call_to_action?: CallToAction;
  /** Shortcut: builds call_to_action={type:'SIGN_UP', value:{lead_gen_form_id}}. */
  lead_gen_form_id?: string;
  url_tags?: string;
  /**
   * Optional Instagram account id for cross-posting. Sent as
   * `object_story_spec.instagram_user_id`, the field Graph v22+ accepts.
   */
  instagram_user_id?: string;
  /**
   * @deprecated Meta rejects `instagram_actor_id` from Graph v22 ("must be a
   * valid Instagram account id"). Still accepted here as an alias: it is sent
   * as `instagram_user_id`, never under its own name.
   */
  instagram_actor_id?: string;
  /**
   * Advantage+ creative enhancements, feature name -> {enroll_status}. Sent as
   * the top-level `degrees_of_freedom_spec={creative_features_spec}` field on
   * the create. Meta only honours it at create time and silently drops OPT_IN
   * features the creative isn't eligible for, so the creative is read back.
   */
  creative_features_spec?: CreativeFeaturesSpec;
}

export type CreativeEnrollStatus = 'OPT_IN' | 'OPT_OUT';
export type CreativeFeaturesSpec = Record<string, { enroll_status: CreativeEnrollStatus }>;

export interface CreateAdCreativeResult {
  creative_id: string;
  account_id: string;
  name: string;
  /** Whether the creative used asset_feed_spec (multi-variant) or legacy object_story_spec. */
  mode: 'asset_feed_spec' | 'object_story_spec' | 'placement';
  /**
   * Present only when an IG identity was requested: the instagram_user_id the
   * creative carries on read-back, or null when the read showed none or failed.
   */
  instagram_user_id?: string | null;
  /**
   * Present only when creative_features_spec was requested: each feature's
   * stored enroll_status on read-back (null when missing or the read failed).
   */
  creative_features_spec?: Record<string, string | null>;
  /** Present only when the read-back found a problem. The creative exists either way. */
  warnings?: string[];
}

/**
 * The IG identity to send, from `instagram_user_id` or its deprecated alias.
 * Refuses when both are given and differ, so a typo can't pick an account.
 */
function resolveInstagramUserId(input: CreateAdCreativeInput): string | undefined {
  const { instagram_user_id: userId, instagram_actor_id: actorId } = input;
  if (userId && actorId && userId !== actorId) {
    throw new Error(
      `createAdCreative: instagram_user_id (${userId}) and the deprecated instagram_actor_id ` +
        `(${actorId}) disagree. Pass only instagram_user_id. Nothing was created.`,
    );
  }
  return userId || actorId || undefined;
}

/**
 * Read the new creative back and check it kept the IG identity. Never throws:
 * the creative already exists, so a problem becomes a warning in the result.
 */
async function readBackInstagramIdentity(
  creativeId: string,
  sent: string,
  accessToken: string,
): Promise<{ instagram_user_id: string | null; warnings: string[] }> {
  try {
    const r = await graphGet<{ instagram_user_id?: string }>(creativeId, accessToken, {
      fields: 'id,instagram_user_id',
    });
    const got = r.instagram_user_id ?? null;
    if (got === sent) return { instagram_user_id: got, warnings: [] };
    return {
      instagram_user_id: got,
      warnings: [
        got
          ? `Creative ${creativeId} reads back Instagram identity ${got}, not the ${sent} that was sent. ` +
            `Check the creative in Ads Manager before attaching it to an ad.`
          : `Creative ${creativeId} reads back with no Instagram identity, although ${sent} was sent. ` +
            `Its ads may run on Instagram as the Page instead of the IG account. Check the creative ` +
            `in Ads Manager before attaching it to an ad.`,
      ],
    };
  } catch (e) {
    return {
      instagram_user_id: null,
      warnings: [
        `Creative ${creativeId} was created, but could not read it back to confirm its Instagram ` +
          `identity (${sent}): ${e instanceof Error ? e.message : String(e)}. Check it in Ads Manager.`,
      ],
    };
  }
}

const ENROLL_STATUSES: readonly string[] = ['OPT_IN', 'OPT_OUT'];

/** Refuses a malformed creative_features_spec before anything is created. */
function validateCreativeFeatures(spec: unknown): void {
  const fail = (why: string): never => {
    throw new Error(`createAdCreative: creative_features_spec ${why}. Nothing was created.`);
  };
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    fail('must be an object of feature name -> {enroll_status: OPT_IN|OPT_OUT}');
  }
  for (const [feature, value] of Object.entries(spec as Record<string, unknown>)) {
    if (!feature.trim()) fail('has an empty feature name');
    const status = (value as { enroll_status?: unknown } | null)?.enroll_status;
    if (typeof status !== 'string' || !ENROLL_STATUSES.includes(status)) {
      fail(`feature ${feature} has enroll_status ${JSON.stringify(status ?? null)}; use OPT_IN or OPT_OUT`);
    }
  }
}

interface CreativeFeaturesReadBack {
  degrees_of_freedom_spec?: {
    creative_features_spec?: Record<string, { enroll_status?: string } | undefined>;
  };
  asset_feed_spec?: { optimization_type?: string };
}

/**
 * Compare the requested features with a creative read-back. Every requested
 * feature whose stored status differs or is missing is a warning; a
 * DEGREES_OF_FREEDOM asset_feed_spec is flagged too, since ads on it may be
 * swapped onto AI-written copy on activation.
 */
function checkCreativeFeatures(
  creativeId: string,
  requested: CreativeFeaturesSpec,
  rb: CreativeFeaturesReadBack,
): { creative_features_spec: Record<string, string | null>; warnings: string[] } {
  const stored = rb.degrees_of_freedom_spec?.creative_features_spec ?? {};
  const out: Record<string, string | null> = {};
  for (const [feature, v] of Object.entries(stored)) out[feature] = v?.enroll_status ?? null;
  const warnings: string[] = [];
  for (const [feature, { enroll_status: want }] of Object.entries(requested)) {
    const got = out[feature] ?? null;
    out[feature] = got;
    if (got !== want) {
      warnings.push(
        `Creative ${creativeId}: feature ${feature} requested ${want}, stored ${got ?? 'none'}. ` +
          `Meta drops features the creative isn't eligible for, and they can't be changed after create; ` +
          `rebuild the creative if this matters.`,
      );
    }
  }
  if (rb.asset_feed_spec?.optimization_type === 'DEGREES_OF_FREEDOM') {
    warnings.push(
      `Creative ${creativeId} reads back asset_feed_spec optimization_type DEGREES_OF_FREEDOM: ads on it ` +
        `may be swapped onto AI-written copy when activated. Check the ad's text in Ads Manager after it goes live.`,
    );
  }
  return { creative_features_spec: out, warnings };
}

/**
 * Read the new creative's features back. Never throws: the creative already
 * exists, so a failed read becomes a warning and every requested feature null.
 */
async function readBackCreativeFeatures(
  creativeId: string,
  requested: CreativeFeaturesSpec,
  accessToken: string,
): Promise<{ creative_features_spec: Record<string, string | null>; warnings: string[] }> {
  try {
    const rb = await graphGet<CreativeFeaturesReadBack>(creativeId, accessToken, {
      fields: 'id,degrees_of_freedom_spec,asset_feed_spec',
    });
    return checkCreativeFeatures(creativeId, requested, rb);
  } catch (e) {
    return {
      creative_features_spec: Object.fromEntries(Object.keys(requested).map((k) => [k, null])),
      warnings: [
        `Creative ${creativeId} was created, but could not read it back to confirm its ` +
          `creative_features_spec: ${e instanceof Error ? e.message : String(e)}. Check its ` +
          `Advantage+ enhancements in Ads Manager.`,
      ],
    };
  }
}

const FEED_LABEL = 'placement_feed';
const VERTICAL_LABEL = 'placement_vertical';

/**
 * Per-placement image creative. Shape read back on 2026-12-08 from an Ads
 * Manager-built lead-form ad with "customize media per placement" (creative
 * 1024591760690307): images carry adlabels, each asset_customization_rule
 * points at one by image_label, and the lead form lives in
 * asset_feed_spec.call_to_actions — not in object_story_spec, which carries
 * only the Page and IG identity. Dropping call_to_actions is the bug that
 * shipped lead-form-less creatives from the Python meta-ads-mcp.
 */
async function createPlacementCreative(
  input: CreateAdCreativeInput,
  account: string,
  instagramUserId: string | undefined,
  callToAction: CallToAction | undefined,
  text: { message: string[]; headline: string[]; description: string[] },
  accessToken: string,
): Promise<CreateAdCreativeResult> {
  const p = input.placement_images!;
  if (input.image_hash || input.video_id) {
    throw new Error(
      'createAdCreative: placement_images replaces image_hash and cannot be combined with video_id. Nothing was created.',
    );
  }
  if (text.message.length > 1 || text.headline.length > 1 || text.description.length > 1) {
    throw new Error(
      'createAdCreative: placement_images takes one primary text, headline and description. Nothing was created.',
    );
  }
  if (!p.feed_image_hash) throw new Error('createAdCreative: placement_images.feed_image_hash is required.');
  if (!p.vertical_image_hash) throw new Error('createAdCreative: placement_images.vertical_image_hash is required.');

  const includeReels = p.include_reels !== false;
  const platforms = ['facebook', 'instagram'];
  const cta = callToAction ?? { type: 'LEARN_MORE' };

  const assetFeedSpec: Record<string, unknown> = {
    images: [
      { hash: p.feed_image_hash, adlabels: [{ name: FEED_LABEL }] },
      { hash: p.vertical_image_hash, adlabels: [{ name: VERTICAL_LABEL }] },
    ],
    bodies: text.message.map((t) => ({ text: t })),
    link_urls: [{ website_url: input.link }],
    call_to_action_types: [cta.type],
    ad_formats: ['SINGLE_IMAGE'],
    optimization_type: 'PLACEMENT',
    asset_customization_rules: [
      {
        customization_spec: {
          publisher_platforms: platforms,
          facebook_positions: ['feed', 'profile_feed'],
          instagram_positions: ['stream', 'profile_feed'],
        },
        image_label: { name: FEED_LABEL },
        priority: 1,
      },
      {
        customization_spec: {
          publisher_platforms: platforms,
          facebook_positions: includeReels ? ['story', 'facebook_reels'] : ['story'],
          instagram_positions: includeReels ? ['story', 'reels'] : ['story'],
        },
        image_label: { name: VERTICAL_LABEL },
        priority: 2,
      },
    ],
  };
  if (cta.value) assetFeedSpec.call_to_actions = [cta];
  if (text.headline.length) assetFeedSpec.titles = text.headline.map((t) => ({ text: t }));
  if (text.description.length) assetFeedSpec.descriptions = text.description.map((t) => ({ text: t }));

  const objectStorySpec: Record<string, unknown> = { page_id: input.page_id };
  if (instagramUserId) objectStorySpec.instagram_user_id = instagramUserId;

  const body: Record<string, string> = {
    name: input.name,
    object_story_spec: JSON.stringify(objectStorySpec),
    asset_feed_spec: JSON.stringify(assetFeedSpec),
  };
  if (input.url_tags) body.url_tags = input.url_tags;
  const features = input.creative_features_spec;
  if (features) body.degrees_of_freedom_spec = JSON.stringify({ creative_features_spec: features });

  const res = await graphPost<{ id: string }>(`${account}/adcreatives`, accessToken, body);
  const result: CreateAdCreativeResult = {
    creative_id: res.id,
    account_id: account,
    name: input.name,
    mode: 'placement',
  };

  const formId = cta.value?.lead_gen_form_id;
  const warnings: string[] = [];
  try {
    const rb = await graphGet<{
      instagram_user_id?: string;
      degrees_of_freedom_spec?: CreativeFeaturesReadBack['degrees_of_freedom_spec'];
      asset_feed_spec?: {
        optimization_type?: string;
        call_to_actions?: Array<{ value?: { lead_gen_form_id?: string } }>;
        asset_customization_rules?: unknown[];
      };
    }>(res.id, accessToken, {
      fields: features
        ? 'id,instagram_user_id,asset_feed_spec,degrees_of_freedom_spec'
        : 'id,instagram_user_id,asset_feed_spec',
    });
    if (instagramUserId) {
      result.instagram_user_id = rb.instagram_user_id ?? null;
      if (rb.instagram_user_id !== instagramUserId) {
        warnings.push(
          `Creative ${res.id} reads back Instagram identity ${rb.instagram_user_id ?? 'none'}, not ${instagramUserId}. ` +
            `Check it in Ads Manager before attaching it to an ad.`,
        );
      }
    }
    const afs = rb.asset_feed_spec ?? {};
    if (formId && !(afs.call_to_actions ?? []).some((c) => c.value?.lead_gen_form_id === formId)) {
      warnings.push(
        `Creative ${res.id} reads back without lead form ${formId}. Do not attach it to a lead ad.`,
      );
    }
    if ((afs.asset_customization_rules ?? []).length < 2) {
      warnings.push(
        `Creative ${res.id} reads back without both placement rules; Stories/Reels may show the feed image.`,
      );
    }
    if (features) {
      const check = checkCreativeFeatures(res.id, features, rb);
      result.creative_features_spec = check.creative_features_spec;
      warnings.push(...check.warnings);
    }
  } catch (e) {
    if (features) {
      result.creative_features_spec = Object.fromEntries(Object.keys(features).map((k) => [k, null]));
    }
    warnings.push(
      `Creative ${res.id} was created, but the read-back failed: ${e instanceof Error ? e.message : String(e)}. ` +
        `Check its lead form, IG identity, placement rules` +
        (features ? ' and creative_features_spec' : '') +
        ` in Ads Manager.`,
    );
  }
  if (warnings.length) result.warnings = warnings;
  return result;
}

function collectVariants(single?: string, multi?: string[]): string[] {
  const out: string[] = [];
  if (multi && multi.length) out.push(...multi);
  else if (single) out.push(single);
  return out;
}

export async function createAdCreative(
  input: CreateAdCreativeInput,
  accessToken: string,
): Promise<CreateAdCreativeResult> {
  const account = normalizeAccountId(input.account_id);
  const instagramUserId = resolveInstagramUserId(input);
  if (input.creative_features_spec !== undefined) validateCreativeFeatures(input.creative_features_spec);

  const messages = collectVariants(input.message, input.messages);
  const headlines = collectVariants(input.headline, input.headlines);
  const descriptions = collectVariants(input.description, input.descriptions);

  if (messages.length === 0) {
    throw new Error('createAdCreative: provide message or messages[].');
  }
  if (messages.length > 5 || headlines.length > 5 || descriptions.length > 5) {
    throw new Error('createAdCreative: Meta caps primary texts / headlines / descriptions at 5 each.');
  }

  const callToAction: CallToAction | undefined = input.call_to_action ??
    (input.lead_gen_form_id
      ? { type: 'SIGN_UP', value: { lead_gen_form_id: input.lead_gen_form_id } }
      : undefined);

  if (input.placement_images) {
    return createPlacementCreative(input, account, instagramUserId, callToAction, {
      message: messages,
      headline: headlines,
      description: descriptions,
    }, accessToken);
  }

  const useAssetFeedSpec =
    messages.length > 1 || headlines.length > 1 || descriptions.length > 1;

  const body: Record<string, string> = { name: input.name };
  if (input.url_tags) body.url_tags = input.url_tags;
  const features = input.creative_features_spec;
  if (features) body.degrees_of_freedom_spec = JSON.stringify({ creative_features_spec: features });

  if (useAssetFeedSpec) {
    // Meta "Flexible Ads" / multi-variant mode (optimization_type=DEGREES_OF_FREEDOM).
    // Shape learned from a UI-built ad on 2026-05-14:
    //   - image_hash + CTA + link live in object_story_spec.link_data (NOT in asset_feed_spec)
    //   - asset_feed_spec contains ONLY bodies/titles/descriptions + optimization_type
    //   - No images[], link_urls, call_to_action_types, call_to_actions, ad_formats in asset_feed_spec
    if (!input.image_hash) {
      throw new Error('createAdCreative: asset_feed_spec (multi-variant) mode requires image_hash.');
    }

    const linkData: Record<string, unknown> = {
      link: input.link,
      image_hash: input.image_hash,
    };
    if (callToAction) linkData.call_to_action = callToAction;

    const objectStorySpec: Record<string, unknown> = {
      page_id: input.page_id,
      link_data: linkData,
    };
    if (instagramUserId) objectStorySpec.instagram_user_id = instagramUserId;

    const assetFeedSpec: Record<string, unknown> = {
      bodies: messages.map((text) => ({ text })),
      optimization_type: 'DEGREES_OF_FREEDOM',
    };
    if (headlines.length) assetFeedSpec.titles = headlines.map((text) => ({ text }));
    if (descriptions.length) assetFeedSpec.descriptions = descriptions.map((text) => ({ text }));

    body.object_story_spec = JSON.stringify(objectStorySpec);
    body.asset_feed_spec = JSON.stringify(assetFeedSpec);
  } else {
    const objectStorySpec: Record<string, unknown> = { page_id: input.page_id };
    if (instagramUserId) objectStorySpec.instagram_user_id = instagramUserId;

    if (input.video_id) {
      // Plain object_story_spec.video_data — deliberately never routed through
      // asset_feed_spec. Combining video_id with a `description` field there
      // forces Meta to classify the creative as Dynamic Creative, which requires
      // is_dynamic_creative on the ad set (immutable after creation) and then
      // caps that ad set at one active ad. So: message + title only, no
      // description, for every video creative. Learned from a live client
      // campaign build incident.
      const videoData: Record<string, unknown> = {
        video_id: input.video_id,
        message: messages[0],
      };
      if (headlines.length) videoData.title = headlines[0];
      if (input.thumbnail_url) videoData.image_url = input.thumbnail_url;
      videoData.call_to_action = callToAction ?? { type: 'LEARN_MORE', value: { link: input.link } };
      objectStorySpec.video_data = videoData;
    } else {
      const linkData: Record<string, unknown> = {
        link: input.link,
        message: messages[0],
      };
      if (input.image_hash) linkData.image_hash = input.image_hash;
      if (headlines.length) linkData.name = headlines[0];
      if (descriptions.length) linkData.description = descriptions[0];
      if (callToAction) linkData.call_to_action = callToAction;
      objectStorySpec.link_data = linkData;
    }

    body.object_story_spec = JSON.stringify(objectStorySpec);
  }

  const res = await graphPost<{ id: string }>(`${account}/adcreatives`, accessToken, body);
  const result: CreateAdCreativeResult = {
    creative_id: res.id,
    account_id: account,
    name: input.name,
    mode: useAssetFeedSpec ? 'asset_feed_spec' : 'object_story_spec',
  };
  const warnings: string[] = [];
  if (instagramUserId) {
    const check = await readBackInstagramIdentity(res.id, instagramUserId, accessToken);
    result.instagram_user_id = check.instagram_user_id;
    warnings.push(...check.warnings);
  }
  if (features) {
    const check = await readBackCreativeFeatures(res.id, features, accessToken);
    result.creative_features_spec = check.creative_features_spec;
    warnings.push(...check.warnings);
  }
  if (warnings.length) result.warnings = warnings;
  return result;
}

/* ------------------------------------------------------------------------- */
/* createAd                                                                   */
/* ------------------------------------------------------------------------- */

export interface CreateAdInput {
  account_id: string;
  name: string;
  adset_id: string;
  creative_id: string;
  /** Must be PAUSED (the default); anything else is refused. */
  status?: string;
}

export interface CreateAdResult {
  ad_id: string;
  account_id: string;
  adset_id: string;
  creative_id: string;
  name: string;
  status: string;
}

export async function createAd(
  input: CreateAdInput,
  accessToken: string,
): Promise<CreateAdResult> {
  const status = pausedCreateStatus('meta_ads_create_ad', input.status);
  const account = normalizeAccountId(input.account_id);
  const body: Record<string, string> = {
    name: input.name,
    adset_id: input.adset_id,
    creative: JSON.stringify({ creative_id: input.creative_id }),
    status,
  };
  const res = await graphPost<{ id: string }>(`${account}/ads`, accessToken, body);
  return {
    ad_id: res.id,
    account_id: account,
    adset_id: input.adset_id,
    creative_id: input.creative_id,
    name: input.name,
    status,
  };
}

/* ------------------------------------------------------------------------- */
/* uploadImage                                                                */
/* ------------------------------------------------------------------------- */

export interface UploadImageInput {
  account_id: string;
  /** Base64-encoded image bytes. Prefer for tests / when caller already has bytes. */
  image_bytes?: string;
  /** Local file path. If provided, the file is read and base64-encoded. */
  image_path?: string;
}

export interface UploadImageResult {
  image_hash: string;
  url: string;
  account_id: string;
}

interface AdImagesResponse {
  images?: Record<string, { hash: string; url: string }>;
}

export async function uploadImage(
  input: UploadImageInput,
  accessToken: string,
): Promise<UploadImageResult> {
  let bytes = input.image_bytes;
  if (!bytes && input.image_path) {
    const { readFileSync } = await import('node:fs');
    bytes = readFileSync(input.image_path).toString('base64');
  }
  if (!bytes) {
    throw new Error('uploadImage: provide image_bytes (base64) or image_path.');
  }

  const account = normalizeAccountId(input.account_id);
  const res = await graphPost<AdImagesResponse>(`${account}/adimages`, accessToken, {
    bytes,
  });
  const first = res.images ? Object.values(res.images)[0] : undefined;
  if (!first) {
    throw new Error('uploadImage: response missing images.bytes — Graph returned no hash.');
  }
  return { image_hash: first.hash, url: first.url, account_id: account };
}

/* ------------------------------------------------------------------------- */
/* uploadVideo                                                                */
/* ------------------------------------------------------------------------- */

export interface UploadVideoInput {
  account_id: string;
  /** Local file path to the video (mp4/mov). */
  video_path: string;
  /** Optional title for the video in the ad account library. */
  name?: string;
  /** Default true: poll until Meta finishes processing, then return the thumbnail. */
  wait_until_ready?: boolean;
  /** How long to wait for processing. Default 300 seconds. */
  timeout_seconds?: number;
}

export interface UploadVideoResult {
  video_id: string;
  account_id: string;
  /** 'ready' after a completed wait; 'uploaded' when wait_until_ready=false. */
  video_status: string;
  /** Meta's preferred auto-generated thumbnail. Pass it as thumbnail_url to create_ad_creative. */
  thumbnail_url?: string;
}

export interface UploadVideoOptions {
  sleep?: (ms: number) => Promise<void>;
  pollIntervalMs?: number;
}

/**
 * Upload a video to the ad account library (POST /act_X/advideos, multipart
 * `source`) and, by default, wait until Meta has processed it. A creative
 * built on a video that is still processing fails or sticks in review, so
 * this times out loudly rather than returning a half-ready id.
 */
export async function uploadVideo(
  input: UploadVideoInput,
  accessToken: string,
  opts: UploadVideoOptions = {},
): Promise<UploadVideoResult> {
  if (!input.video_path) {
    throw new Error('uploadVideo: video_path is required.');
  }
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const pollIntervalMs = opts.pollIntervalMs ?? 5000;
  const timeoutMs = (input.timeout_seconds ?? 300) * 1000;

  const { readFileSync } = await import('node:fs');
  const { basename } = await import('node:path');
  const bytes = readFileSync(input.video_path);

  const account = normalizeAccountId(input.account_id);
  const form = new FormData();
  form.set('source', new Blob([bytes], { type: 'video/mp4' }), basename(input.video_path));
  if (input.name) form.set('name', input.name);
  const up = await graphPostMultipart<{ id: string }>(`${account}/advideos`, accessToken, form);
  const videoId = up.id;

  if (input.wait_until_ready === false) {
    return { video_id: videoId, account_id: account, video_status: 'uploaded' };
  }

  let waited = 0;
  for (;;) {
    const s = await graphGet<{ status?: { video_status?: string } }>(videoId, accessToken, {
      fields: 'status',
    });
    const status = s.status?.video_status ?? 'unknown';
    if (status === 'ready') break;
    if (status === 'error') {
      throw new Error(`uploadVideo: video ${videoId} failed processing (status error). Re-export and upload again.`);
    }
    if (waited >= timeoutMs) {
      throw new Error(
        `uploadVideo: video ${videoId} not ready after ${Math.round(waited / 1000)}s (status ${status}). ` +
          `It is uploaded; check it in Ads Manager or retry later before building a creative.`,
      );
    }
    await sleep(pollIntervalMs);
    waited += pollIntervalMs;
  }

  const thumbs = await graphGet<{ data?: Array<{ uri: string; is_preferred?: boolean }> }>(
    `${videoId}/thumbnails`,
    accessToken,
  );
  const list = thumbs.data ?? [];
  const preferred = list.find((t) => t.is_preferred) ?? list[0];
  const result: UploadVideoResult = { video_id: videoId, account_id: account, video_status: 'ready' };
  if (preferred) result.thumbnail_url = preferred.uri;
  return result;
}
