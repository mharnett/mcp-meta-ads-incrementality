/**
 * Tier 2 write tools: lead-form creation and audience management.
 *
 * Lead-form creation requires a Page access token. createLeadgenForm exchanges
 * the caller's token for the Page token first; sending the ad-account token
 * directly fails with Graph error code 3 ("Application does not have the
 * capability to make this API call"). If code 3 persists with a Page token,
 * the remaining gate is app-level (pages_manage_ads Advanced Access, verified
 * business), which client code cannot bypass.
 *
 * Customer-list audience uploads are SHA-256 hashed locally before send, per
 * Meta's contract. Hashing happens here — callers pass plaintext.
 */
import { createHash } from 'node:crypto';
import { graphGet, graphPost } from '../lib/graph.js';

/* ------------------------------------------------------------------------- */
/* createLeadgenForm                                                          */
/* ------------------------------------------------------------------------- */

export type LeadFormType = 'MORE_VOLUME' | 'HIGHER_INTENT';

export interface LeadFormQuestionOption {
  value: string;
  key: string;
}

export interface LeadFormQuestion {
  type: string;
  key?: string;
  label?: string;
  options?: LeadFormQuestionOption[];
}

export interface LeadFormContextCard {
  style: 'PARAGRAPH_STYLE' | 'LIST_STYLE';
  title: string;
  content: string[];
  button_text?: string;
}

export interface LeadFormThankYouPage {
  title: string;
  body: string;
  button_text: string;
  button_type: 'VIEW_WEBSITE' | 'CALL_BUSINESS' | 'MESSAGE_BUSINESS';
  website_url?: string;
}

export interface LeadFormPrivacyPolicy {
  url: string;
  link_text?: string;
}

export interface CreateLeadgenFormInput {
  page_id: string;
  name: string;
  locale?: string;
  form_type?: LeadFormType;
  block_display_for_non_targeted_viewer?: boolean;
  privacy_policy: LeadFormPrivacyPolicy;
  context_card?: LeadFormContextCard;
  questions: LeadFormQuestion[];
  thank_you_page: LeadFormThankYouPage;
  follow_up_action_url?: string;
  /** Inline custom disclaimer; each checkbox can be required or optional. */
  custom_disclaimer?: LeadFormCustomDisclaimer;
  /** Extra key/value pairs Meta attaches to each lead's field data. */
  tracking_parameters?: Record<string, string>;
  question_page_custom_headline?: string;
}

export interface LeadFormDisclaimerCheckbox {
  key?: string;
  text: string;
  is_required?: boolean;
  is_checked_by_default?: boolean;
}

export interface LeadFormCustomDisclaimer {
  title?: string;
  body: { text: string; url_entities?: Array<Record<string, unknown>> };
  checkboxes?: LeadFormDisclaimerCheckbox[];
}

export interface CreateLeadgenFormResult {
  form_id: string;
  page_id: string;
  name: string;
}

const PAGE_TOKEN_REQUIREMENT =
  'Lead-form creation needs a Page access token from a user with the ADVERTISE task on the Page, ' +
  'with ads_management, pages_manage_ads, pages_read_engagement and pages_show_list';

/**
 * Exchange the caller's (system user / user) token for the Page's own access
 * token. Meta's lead-form create call requires a Page token; sending the
 * ad-account token fails with code 3. The Page token is never returned or put
 * in an error message.
 */
async function getPageAccessToken(pageId: string, callerToken: string): Promise<string> {
  let pageToken: string | undefined;
  let lookupError = '';
  try {
    const res = await graphGet<{ access_token?: string }>(pageId, callerToken, { fields: 'access_token' });
    pageToken = res.access_token;
  } catch (e) {
    lookupError = ` Lookup error: ${(e as Error).message}.`;
  }
  if (pageToken) return pageToken;

  let perms = 'could not read /me/permissions';
  try {
    const p = await graphGet<{ data?: Array<{ permission: string; status: string }> }>('me/permissions', callerToken);
    const rows = p.data ?? [];
    const granted = rows.filter((x) => x.status === 'granted').map((x) => x.permission);
    const other = rows.filter((x) => x.status !== 'granted').map((x) => `${x.permission} (${x.status})`);
    perms = `granted: ${granted.join(', ') || 'none'}; not granted: ${other.join(', ') || 'none'}`;
  } catch {
    /* keep the fallback text */
  }
  throw new Error(
    `Could not get a Page access token for page ${pageId}. ${PAGE_TOKEN_REQUIREMENT}. ` +
      `Assign the Page to the token's system user with the ADVERTISE task. Token permissions: ${perms}.${lookupError}`,
  );
}

export async function createLeadgenForm(
  input: CreateLeadgenFormInput,
  accessToken: string,
): Promise<CreateLeadgenFormResult> {
  const pageToken = await getPageAccessToken(input.page_id, accessToken);

  const body: Record<string, string> = {
    name: input.name,
    locale: input.locale ?? 'en_US',
    // Higher Intent (review-and-confirm step) is the documented is_optimized_for_quality flag.
    is_optimized_for_quality: String((input.form_type ?? 'MORE_VOLUME') === 'HIGHER_INTENT'),
    block_display_for_non_targeted_viewer: String(
      input.block_display_for_non_targeted_viewer ?? false,
    ),
    privacy_policy: JSON.stringify(input.privacy_policy),
    questions: JSON.stringify(input.questions),
    thank_you_page: JSON.stringify(input.thank_you_page),
  };
  if (input.context_card) body.context_card = JSON.stringify(input.context_card);
  if (input.follow_up_action_url) body.follow_up_action_url = input.follow_up_action_url;
  if (input.custom_disclaimer) body.custom_disclaimer = JSON.stringify(input.custom_disclaimer);
  if (input.tracking_parameters) body.tracking_parameters = JSON.stringify(input.tracking_parameters);
  if (input.question_page_custom_headline) {
    body.question_page_custom_headline = input.question_page_custom_headline;
  }

  let res: { id: string };
  try {
    res = await graphPost<{ id: string }>(`${input.page_id}/leadgen_forms`, pageToken, body);
  } catch (e) {
    const msg = (e as Error).message;
    if (/code=3\b/.test(msg)) {
      throw new Error(
        `${msg} | hint: this call already used a Page access token, so the remaining cause is app access: ` +
          'the app needs pages_manage_ads at Advanced Access and must be owned by a verified business.',
      );
    }
    throw e;
  }
  return { form_id: res.id, page_id: input.page_id, name: input.name };
}

/* ------------------------------------------------------------------------- */
/* createCustomAudience                                                       */
/* ------------------------------------------------------------------------- */

export interface CreateCustomAudienceInput {
  account_id: string;
  name: string;
  description?: string;
  customer_file_source?:
    | 'USER_PROVIDED_ONLY'
    | 'PARTNER_PROVIDED_ONLY'
    | 'BOTH_USER_AND_PARTNER_PROVIDED';
}

export interface CreateCustomAudienceResult {
  audience_id: string;
  account_id: string;
  name: string;
}

function normalizeAccountId(accountId: string): string {
  return accountId.startsWith('act_') ? accountId : `act_${accountId}`;
}

export async function createCustomAudience(
  input: CreateCustomAudienceInput,
  accessToken: string,
): Promise<CreateCustomAudienceResult> {
  const account = normalizeAccountId(input.account_id);
  const body: Record<string, string> = {
    name: input.name,
    subtype: 'CUSTOM',
    customer_file_source: input.customer_file_source ?? 'USER_PROVIDED_ONLY',
  };
  if (input.description) body.description = input.description;

  const res = await graphPost<{ id: string }>(`${account}/customaudiences`, accessToken, body);
  return { audience_id: res.id, account_id: account, name: input.name };
}

/* ------------------------------------------------------------------------- */
/* uploadUsersToAudience                                                      */
/* ------------------------------------------------------------------------- */

export type AudienceSchemaField =
  | 'EMAIL' | 'PHONE' | 'FN' | 'LN' | 'COUNTRY' | 'ZIP' | 'CT' | 'ST'
  | 'DOBY' | 'GEN' | 'MADID';

export interface AudienceUser {
  email?: string;
  phone?: string;
  first_name?: string;
  last_name?: string;
  country?: string;
  zip?: string;
  city?: string;
  state?: string;
}

export interface UploadUsersToAudienceInput {
  audience_id: string;
  users: AudienceUser[];
  schema?: AudienceSchemaField[];
  session_id?: number;
  batch_size?: number;
}

export interface UploadUsersToAudienceResult {
  audience_id: string;
  schema: AudienceSchemaField[];
  records_sent: number;
  batches: number;
  invalid_entry_samples: string[];
  num_received: number;
  num_invalid_entries: number;
}

function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

function normalizeField(field: AudienceSchemaField, value: string): string {
  switch (field) {
    case 'EMAIL':
      return value.toLowerCase().trim();
    case 'PHONE':
      return value.replace(/\D/g, '');
    case 'FN':
    case 'LN':
    case 'CT':
    case 'ST':
    case 'COUNTRY':
      return value.toLowerCase().trim().replace(/[^a-z0-9]/g, '');
    case 'ZIP':
      return (value.toLowerCase().trim().split('-')[0] ?? '');
    default:
      return value.toLowerCase().trim();
  }
}

function userField(user: AudienceUser, field: AudienceSchemaField): string | undefined {
  switch (field) {
    case 'EMAIL': return user.email;
    case 'PHONE': return user.phone;
    case 'FN': return user.first_name;
    case 'LN': return user.last_name;
    case 'CT': return user.city;
    case 'ST': return user.state;
    case 'COUNTRY': return user.country;
    case 'ZIP': return user.zip;
    default: return undefined;
  }
}

function userToRow(user: AudienceUser, schema: AudienceSchemaField[]): string[] {
  return schema.map((field) => {
    const raw = userField(user, field);
    if (!raw) return '';
    return sha256(normalizeField(field, raw));
  });
}

function inferSchema(users: AudienceUser[]): AudienceSchemaField[] {
  const first = users[0];
  if (!first) return ['EMAIL'];
  if (first.email) return ['EMAIL'];
  if (first.phone) return ['PHONE'];
  throw new Error(
    'Could not infer schema: first user has neither email nor phone. Pass schema explicitly.',
  );
}

interface UsersResponse {
  audience_id?: string;
  session_id?: number;
  num_received?: number;
  num_invalid_entries?: number;
  invalid_entry_samples?: string[];
}

export async function uploadUsersToAudience(
  input: UploadUsersToAudienceInput,
  accessToken: string,
): Promise<UploadUsersToAudienceResult> {
  if (input.users.length === 0) {
    throw new Error('uploadUsersToAudience: users array is empty.');
  }
  const schema = input.schema ?? inferSchema(input.users);
  const batchSize = Math.min(Math.max(input.batch_size ?? 1000, 1), 10000);

  let totalReceived = 0;
  let totalInvalid = 0;
  const invalidSamples: string[] = [];
  let batchCount = 0;

  for (let offset = 0; offset < input.users.length; offset += batchSize) {
    const slice = input.users.slice(offset, offset + batchSize);
    const data = slice.map((u) => userToRow(u, schema));
    const payload = { schema, data };
    const res = await graphPost<UsersResponse>(
      `${input.audience_id}/users`,
      accessToken,
      {
        payload: JSON.stringify(payload),
        session_id: String(input.session_id ?? 0),
      },
    );
    batchCount += 1;
    if (typeof res.num_received === 'number') totalReceived += res.num_received;
    if (typeof res.num_invalid_entries === 'number') totalInvalid += res.num_invalid_entries;
    if (Array.isArray(res.invalid_entry_samples)) {
      for (const s of res.invalid_entry_samples) {
        if (invalidSamples.length < 5) invalidSamples.push(s);
      }
    }
  }

  return {
    audience_id: input.audience_id,
    schema,
    records_sent: input.users.length,
    batches: batchCount,
    invalid_entry_samples: invalidSamples,
    num_received: totalReceived,
    num_invalid_entries: totalInvalid,
  };
}

/* ------------------------------------------------------------------------- */
/* createLookalikeAudience                                                    */
/* ------------------------------------------------------------------------- */

export interface CreateLookalikeAudienceInput {
  account_id: string;
  name: string;
  origin_audience_id: string;
  ratio?: number;
  description?: string;
}

export interface CreateLookalikeAudienceResult {
  audience_id: string;
  account_id: string;
  name: string;
  origin_audience_id: string;
  ratio: number;
}

export async function createLookalikeAudience(
  input: CreateLookalikeAudienceInput,
  accessToken: string,
): Promise<CreateLookalikeAudienceResult> {
  // Marketing API v27.0 rejects both fields. Callers written against the older
  // tool still pass country, so say where location targeting went.
  for (const field of ['country', 'location_spec']) {
    if ((input as unknown as Record<string, unknown>)[field] !== undefined) {
      throw new Error(
        `createLookalikeAudience: ${field} is no longer accepted by Meta (Marketing API v27.0). ` +
          `Remove it and set locations in the ad set's targeting. Nothing was created.`,
      );
    }
  }

  const account = normalizeAccountId(input.account_id);
  const ratio = input.ratio ?? 0.01;
  if (ratio < 0.01 || ratio > 0.2) {
    throw new Error(`createLookalikeAudience: ratio ${ratio} out of range [0.01, 0.20].`);
  }
  const lookalikeSpec = { type: 'similarity', ratio };
  const body: Record<string, string> = {
    name: input.name,
    subtype: 'LOOKALIKE',
    origin_audience_id: input.origin_audience_id,
    lookalike_spec: JSON.stringify(lookalikeSpec),
  };
  if (input.description) body.description = input.description;

  const res = await graphPost<{ id: string }>(`${account}/customaudiences`, accessToken, body);
  return {
    audience_id: res.id,
    account_id: account,
    name: input.name,
    origin_audience_id: input.origin_audience_id,
    ratio,
  };
}
