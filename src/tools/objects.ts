/**
 * Object reads (campaign, ad set, ad, creative) and field updates for campaigns
 * and ad sets.
 *
 * Reads GET /{id} with a default field list chosen for read-back after a build:
 * status and effective_status, budgets and spend_cap, targeting, attribution,
 * the promoted object, and creative copy and URL tags. Callers can pass their
 * own `fields` for anything else.
 *
 * Updates POST /{id} with only the fields given. Status and budgets have their
 * own tools (meta_ads_update_object_status, meta_ads_update_budget) and are
 * refused here, as are fields Meta fixes at create time, so a call never
 * half-applies or is silently dropped.
 */
import { graphGet, graphPost } from '../lib/graph.js';

export const CAMPAIGN_FIELDS = [
  'id',
  'name',
  'objective',
  'status',
  'configured_status',
  'effective_status',
  'buying_type',
  'bid_strategy',
  'daily_budget',
  'lifetime_budget',
  'budget_remaining',
  'spend_cap',
  'special_ad_categories',
  'start_time',
  'stop_time',
  'created_time',
  'updated_time',
] as const;

export const ADSET_FIELDS = [
  'id',
  'name',
  'campaign_id',
  'status',
  'configured_status',
  'effective_status',
  'daily_budget',
  'lifetime_budget',
  'budget_remaining',
  'bid_strategy',
  'bid_amount',
  'optimization_goal',
  'billing_event',
  'promoted_object',
  'destination_type',
  'attribution_spec',
  'targeting',
  'pacing_type',
  'start_time',
  'end_time',
  'created_time',
  'updated_time',
] as const;

export const AD_FIELDS = [
  'id',
  'name',
  'adset_id',
  'campaign_id',
  'status',
  'configured_status',
  'effective_status',
  'creative{id,name}',
  'tracking_specs',
  'issues_info',
  'ad_review_feedback',
  'created_time',
  'updated_time',
] as const;

export const CREATIVE_FIELDS = [
  'id',
  'name',
  'status',
  'object_story_spec',
  'asset_feed_spec',
  'url_tags',
  'call_to_action_type',
  'image_hash',
  'image_url',
  'thumbnail_url',
  'effective_object_story_id',
] as const;

/* ------------------------------------------------------------------------- */
/* Reads                                                                       */
/* ------------------------------------------------------------------------- */

export interface GetObjectInput {
  id: string;
  /** Overrides the default field list. */
  fields?: string[];
}

export type GraphObject = Record<string, unknown>;

async function getObject(
  input: GetObjectInput,
  defaults: readonly string[],
  accessToken: string,
): Promise<GraphObject> {
  if (!input.id) throw new Error('id is required');
  const fields = input.fields && input.fields.length > 0 ? input.fields : defaults;
  return graphGet<GraphObject>(input.id, accessToken, { fields: fields.join(',') });
}

export const getCampaign = (input: GetObjectInput, accessToken: string) =>
  getObject(input, CAMPAIGN_FIELDS, accessToken);
export const getAdSet = (input: GetObjectInput, accessToken: string) =>
  getObject(input, ADSET_FIELDS, accessToken);
export const getAd = (input: GetObjectInput, accessToken: string) =>
  getObject(input, AD_FIELDS, accessToken);
export const getCreative = (input: GetObjectInput, accessToken: string) =>
  getObject(input, CREATIVE_FIELDS, accessToken);

/* ------------------------------------------------------------------------- */
/* Updates                                                                     */
/* ------------------------------------------------------------------------- */

export interface UpdateObjectResult {
  object_id: string;
  /** The fields sent, as Meta received them. */
  updated: Record<string, string>;
  success: boolean;
}

/** Fields with a dedicated tool: refused here with a pointer to it. */
const REDIRECTED: Record<string, string> = {
  status: 'meta_ads_update_object_status',
  daily_budget: 'meta_ads_update_budget',
  lifetime_budget: 'meta_ads_update_budget',
};

type Encoder = (v: unknown) => string;
const asString: Encoder = (v) => String(v);
const asJson: Encoder = (v) => JSON.stringify(v);

async function updateObject(
  tool: string,
  idField: string,
  input: Record<string, unknown>,
  allowed: Record<string, Encoder>,
  accessToken: string,
): Promise<UpdateObjectResult> {
  const id = input[idField];
  if (typeof id !== 'string' || !id) throw new Error(`${tool}: ${idField} is required`);

  const allowedNames = Object.keys(allowed).join(', ');
  const body: Record<string, string> = {};
  for (const [field, value] of Object.entries(input)) {
    if (field === idField || value === undefined) continue;
    const dedicatedTool = REDIRECTED[field];
    if (dedicatedTool) {
      throw new Error(`${tool}: ${field} is not updated here; use ${dedicatedTool}.`);
    }
    const encode = allowed[field];
    if (!encode) {
      throw new Error(`${tool}: ${field} can't be updated by this tool (allowed: ${allowedNames}).`);
    }
    body[field] = encode(value);
  }
  if (Object.keys(body).length === 0) {
    throw new Error(`${tool}: nothing to update. Pass at least one of: ${allowedNames}.`);
  }

  const res = await graphPost<{ success?: boolean }>(id, accessToken, body);
  return { object_id: id, updated: body, success: res.success ?? false };
}

export interface UpdateCampaignInput {
  campaign_id: string;
  name?: string;
  /** Cents. */
  spend_cap?: number;
  bid_strategy?: string;
  stop_time?: string;
}

const CAMPAIGN_UPDATABLE: Record<string, Encoder> = {
  name: asString,
  spend_cap: asString,
  bid_strategy: asString,
  stop_time: asString,
};

export function updateCampaign(input: UpdateCampaignInput, accessToken: string) {
  return updateObject(
    'meta_ads_update_campaign',
    'campaign_id',
    input as unknown as Record<string, unknown>,
    CAMPAIGN_UPDATABLE,
    accessToken,
  );
}

export interface UpdateAdSetInput {
  adset_id: string;
  name?: string;
  targeting?: Record<string, unknown>;
  attribution_spec?: Array<{ event_type: string; window_days: number }>;
  is_incremental_attribution_enabled?: boolean;
  bid_strategy?: string;
  /** Cents. */
  bid_amount?: number;
  start_time?: string;
  end_time?: string;
}

const ADSET_UPDATABLE: Record<string, Encoder> = {
  name: asString,
  targeting: asJson,
  attribution_spec: asJson,
  is_incremental_attribution_enabled: asString,
  bid_strategy: asString,
  bid_amount: asString,
  start_time: asString,
  end_time: asString,
};

export function updateAdSet(input: UpdateAdSetInput, accessToken: string) {
  return updateObject(
    'meta_ads_update_adset',
    'adset_id',
    input as unknown as Record<string, unknown>,
    ADSET_UPDATABLE,
    accessToken,
  );
}
