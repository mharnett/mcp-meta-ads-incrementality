/**
 * Tool definitions (JSONSchema) for mcp-meta-ads-incrementality.
 *
 * Pure data — no side effects — so tests (writeGate.test.ts) can import the
 * full tool list without triggering the server entrypoint in index.ts
 * (credential resolution, SDK init, stdio transport).
 */

import { ALL_KNOWN_WINDOWS } from './lib/attribution.js';

const TOOL_INSIGHTS_INCREMENTALITY = {
  name: 'meta_ads_insights_incrementality',
  description:
    'Pull Meta Ads insights with a focus on incremental conversions. By default this returns ' +
    'Meta\'s "incrementality" attribution window — the actual incremental conversion count — ' +
    'rather than the default 7d-click + 1d-view number that systematically overstates ad impact. ' +
    'When both incrementality and default windows are requested in the same call, the response ' +
    'includes inflation_factor and overstatement_pct so an agency can quantify the gap between ' +
    'reported and incremental performance.',
  inputSchema: {
    type: 'object',
    properties: {
      ad_account_id: {
        type: 'string',
        description: 'Meta ad account id (with or without the act_ prefix).',
      },
      date_range: {
        type: 'object',
        properties: {
          since: { type: 'string', description: 'YYYY-MM-DD start date (inclusive)' },
          until: { type: 'string', description: 'YYYY-MM-DD end date (inclusive)' },
        },
        required: ['since', 'until'],
      },
      conversion_event_name: {
        type: 'string',
        description:
          'The action_type to extract, e.g. "offsite_conversion.fb_pixel_purchase", ' +
          '"omni_purchase", or a custom conversion name.',
      },
      attribution_windows: {
        type: 'array',
        items: { type: 'string', enum: [...ALL_KNOWN_WINDOWS] },
        description:
          'Which attribution windows to fetch. Defaults to ["incrementality"]. Pass ' +
          '["incrementality", "7d_click", "1d_view"] for the headline incrementality-vs-default ' +
          'comparison. Add "dda" to also include Meta\'s data-driven attribution number.',
      },
      level: {
        type: 'string',
        enum: ['account', 'campaign', 'adset', 'ad'],
        description: 'Aggregation level. Defaults to "campaign".',
      },
      campaign_id: { type: 'string', description: 'Optional: restrict to a single campaign.' },
      adset_id: { type: 'string', description: 'Optional: restrict to a single ad set.' },
      breakdowns: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional Meta breakdowns, e.g. ["publisher_platform", "age"].',
      },
    },
    required: ['ad_account_id', 'date_range', 'conversion_event_name'],
  },
} as const;

const TOOL_LIST_ADS_IN_CAMPAIGN = {
  name: 'meta_ads_list_ads_in_campaign',
  description:
    'List all ads in a Meta campaign with their id, name, status, and current creative_id. ' +
    'Use as the discovery step before reading or updating url_tags across a campaign.',
  inputSchema: {
    type: 'object',
    properties: {
      campaign_id: { type: 'string', description: 'Meta campaign id (numeric).' },
    },
    required: ['campaign_id'],
  },
} as const;

const TOOL_GET_AD_URL_TAGS = {
  name: 'meta_ads_get_ad_url_tags',
  description:
    'Read the current url_tags (URL parameters) on a single Meta ad, plus the underlying ' +
    'clickthrough link and creative_id. Use to inspect what utm tagging is in place today ' +
    'before updating it.',
  inputSchema: {
    type: 'object',
    properties: {
      ad_id: { type: 'string', description: 'Meta ad id (numeric).' },
    },
    required: ['ad_id'],
  },
} as const;

const TOOL_UPDATE_AD_URL_TAGS = {
  name: 'meta_ads_update_ad_url_tags',
  description:
    'Update the url_tags (URL parameters) on a single Meta ad. The value should be a query-' +
    'string fragment WITHOUT a leading ?, e.g. "utm_source=facebook&utm_campaign=foo&' +
    'campaignid={{campaign.id}}". Note Meta uses double-brace macros ({{campaign.id}}, ' +
    '{{ad.id}}, {{ad.name}}, etc.), not Google-Ads-style single braces. ' +
    'Mechanism: creates a new creative on the same Page post with the new url_tags, then ' +
    'rebinds the ad to it, keeping the ad_id stable. SAFETY: runs the same placement-rule ' +
    'check as meta_ads_rebind_ad_creative and refuses when the ad\'s per-placement image rules ' +
    '(asset_customization_rules) can\'t be read, or when the ad has any: whether a creative ' +
    'built from the Page post carries them over is unverified. The check runs before the ' +
    'new creative is created, so a refused call creates and changes nothing. Pass dry_run=true ' +
    'to preview: it runs the same check without writing and returns would_refuse, the refusal ' +
    'the real call would give, or null if it would go ahead. ' +
    'Recommend testing on a PAUSED ad before touching active ones — Meta may briefly re-review.',
  inputSchema: {
    type: 'object',
    properties: {
      ad_id: { type: 'string', description: 'Meta ad id (numeric).' },
      url_tags: {
        type: 'string',
        description:
          'New url_tags value. Query-string fragment, no leading ?. Use {{campaign.id}} / ' +
          '{{ad.id}} / {{ad.name}} for Meta dynamic macros.',
      },
      dry_run: {
        type: 'boolean',
        description:
          'If true, run the placement-rule check and return the diff without writing: ' +
          'would_refuse is the refusal the real call would give, or null if it would go ahead. ' +
          'Default false.',
      },
    },
    required: ['ad_id', 'url_tags'],
  },
} as const;

const TOOL_RENAME_AD = {
  name: 'meta_ads_rename_ad',
  description:
    'Rename a Meta ad. Useful before applying url_tags with the {{ad.name}} macro — ad ' +
    'names with spaces produce literal spaces or %20 in the resulting URL. The new name is ' +
    'validated against shared naming standards (no spaces or URL-special characters); ' +
    'violations block the write unless allow_naming_violations=true. Pass dry_run=true ' +
    'to preview without writing.',
  inputSchema: {
    type: 'object',
    properties: {
      ad_id: { type: 'string', description: 'Meta ad id (numeric).' },
      new_name: { type: 'string', description: 'New ad name.' },
      dry_run: {
        type: 'boolean',
        description: 'If true, return a diff without writing. Default false.',
      },
      allow_naming_violations: {
        type: 'boolean',
        description: 'If true, bypass the naming-standards check. Default false.',
      },
    },
    required: ['ad_id', 'new_name'],
  },
} as const;

/* ------------------------------------------------------------------------- */
/* Tier 1 — campaign / ad set / creative / ad / image                        */
/* ------------------------------------------------------------------------- */

const TOOL_CREATE_CAMPAIGN = {
  name: 'meta_ads_create_campaign',
  description:
    'Create a Meta ad campaign. Always created PAUSED so the MCP cannot take spend live; any ' +
    'other status is refused. Enable it afterwards with meta_ads_update_object_status. ' +
    'Set buying_type=AUCTION (default) for the standard auction model. CBO callers ' +
    'pass daily_budget at the campaign level; ABO callers omit it and budget at the ad set level.',
  inputSchema: {
    type: 'object',
    properties: {
      account_id: { type: 'string', description: 'Ad account id (with or without act_ prefix).' },
      name: { type: 'string' },
      objective: {
        type: 'string',
        description: 'Meta objective enum, e.g. OUTCOME_LEADS, OUTCOME_TRAFFIC, OUTCOME_SALES.',
      },
      status: { type: 'string', enum: ['PAUSED'], description: 'Must be PAUSED (the default).' },
      special_ad_categories: {
        type: 'array',
        items: { type: 'string' },
        description: 'e.g. ["HOUSING"]. Default [].',
      },
      buying_type: { type: 'string', enum: ['AUCTION', 'RESERVED'], description: 'Default AUCTION.' },
      daily_budget: { type: 'number', description: 'Cents. Set only for CBO campaigns.' },
      lifetime_budget: { type: 'number', description: 'Cents. Alternative to daily_budget.' },
      is_adset_budget_sharing_enabled: {
        type: 'boolean',
        description:
          'Whether ad sets can share up to 20% of each other\'s budget. Meta requires this ' +
          'explicitly when the campaign has no daily_budget/lifetime_budget (ABO) — defaults ' +
          'to false automatically for ABO campaigns if omitted.',
      },
    },
    required: ['account_id', 'name', 'objective'],
  },
} as const;

const TOOL_CREATE_ADSET = {
  name: 'meta_ads_create_adset',
  description:
    'Create a Meta ad set inside an existing campaign. Always created PAUSED; any other status is ' +
    'refused (enable with meta_ads_update_object_status). For ON_AD lead-gen ' +
    'ad sets, pass destination_type="ON_AD" and promoted_object={page_id}. For OFFSITE ' +
    'conversions, promoted_object={page_id, pixel_id, custom_event_type}. OFFSITE_CONVERSIONS and ' +
    'VALUE ad sets default to Meta\'s Incremental attribution (is_incremental_attribution_enabled=' +
    'true); pass false to opt out. Other goals send no flag unless you pass one. Budget required: daily_budget OR lifetime_budget (not both, not neither ' +
    'unless inheriting from a CBO campaign).',
  inputSchema: {
    type: 'object',
    properties: {
      account_id: { type: 'string' },
      campaign_id: { type: 'string' },
      name: { type: 'string' },
      optimization_goal: {
        type: 'string',
        description: 'e.g. LEAD_GENERATION, OFFSITE_CONVERSIONS, LINK_CLICKS, REACH.',
      },
      billing_event: {
        type: 'string',
        enum: ['IMPRESSIONS', 'LINK_CLICKS', 'POST_ENGAGEMENT', 'THRUPLAY'],
      },
      bid_strategy: {
        type: 'string',
        enum: ['LOWEST_COST_WITHOUT_CAP', 'LOWEST_COST_WITH_BID_CAP', 'COST_CAP'],
        description: 'Default LOWEST_COST_WITHOUT_CAP (Highest volume).',
      },
      bid_amount: { type: 'number', description: 'Cents. Required for COST_CAP / WITH_BID_CAP.' },
      targeting: { type: 'object', description: 'Full Meta targeting spec.' },
      status: { type: 'string', enum: ['PAUSED'], description: 'Must be PAUSED (the default).' },
      daily_budget: { type: 'number', description: 'Cents.' },
      lifetime_budget: { type: 'number', description: 'Cents.' },
      promoted_object: { type: 'object' },
      destination_type: { type: 'string', description: 'e.g. ON_AD, WEBSITE, APP, MESSENGER.' },
      attribution_spec: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            event_type: { type: 'string' },
            window_days: { type: 'number' },
          },
          required: ['event_type', 'window_days'],
        },
      },
      is_incremental_attribution_enabled: { type: 'boolean' },
      start_time: { type: 'string' },
      end_time: { type: 'string' },
    },
    required: ['account_id', 'campaign_id', 'name', 'optimization_goal', 'billing_event', 'targeting'],
  },
} as const;

const TOOL_CREATE_AD_CREATIVE = {
  name: 'meta_ads_create_ad_creative',
  description:
    'Create a Meta ad creative (image or video). Modes: (1) legacy object_story_spec.link_data ' +
    'when image_hash is set and message/headline/description are single strings; (2) ' +
    'object_story_spec.video_data when video_id is set — message + title only, deliberately no ' +
    'description field, to avoid Meta forcing Dynamic Creative classification; (3) asset_feed_spec ' +
    '/ Flexible Ads (image only) when any of messages[]/headlines[]/descriptions[] has >1 entry — ' +
    'Meta then mix-and-matches variants per impression (cap 5 each). Pass lead_gen_form_id to ' +
    'auto-wire the SIGN_UP CTA. Pair with meta_ads_upload_image for image_hash. (4) placement_images: ' +
    'one 4:5 image for Feed and one 9:16 for Stories + Reels (PLACEMENT asset_feed_spec, lead form ' +
    'kept in call_to_actions); read back, with warnings if Meta dropped the form or the rules. For ' +
    'video, upload with meta_ads_upload_video and pass video_id + its thumbnail_url. ' +
    'creative_features_spec sets Advantage+ enhancements (OPT_IN/OPT_OUT per feature) at create time ' +
    'and is read back, with warnings for any feature Meta changed or dropped.',
  inputSchema: {
    type: 'object',
    properties: {
      account_id: { type: 'string' },
      name: { type: 'string' },
      page_id: { type: 'string' },
      image_hash: { type: 'string', description: 'From meta_ads_upload_image. Required for both single and asset_feed_spec image modes.' },
      placement_images: {
        type: 'object',
        description:
          'Per-placement images instead of image_hash: feed_image_hash (4:5) serves FB/IG Feed and ' +
          'profile feed; vertical_image_hash (9:16) serves Stories and, unless include_reels is false, ' +
          'Reels. One primary text/headline/description only; not combinable with image_hash or video_id.',
        properties: {
          feed_image_hash: { type: 'string' },
          vertical_image_hash: { type: 'string' },
          include_reels: { type: 'boolean', description: 'Default true.' },
        },
        required: ['feed_image_hash', 'vertical_image_hash'],
      },
      video_id: { type: 'string', description: 'Ad-account video library id. Routes the creative through object_story_spec.video_data instead of link_data. Mutually exclusive with asset_feed_spec (multi-variant) mode.' },
      thumbnail_url: { type: 'string', description: 'Optional thumbnail override for a video creative; Meta auto-generates one if omitted.' },
      link: { type: 'string', description: 'Clickthrough URL.' },
      message: { type: 'string', description: 'Single primary text. Mutually exclusive with messages[].' },
      messages: {
        type: 'array',
        items: { type: 'string' },
        description: 'Up to 5 primary text variants. Triggers asset_feed_spec mode if >1.',
      },
      headline: { type: 'string', description: 'Single headline below the image.' },
      headlines: {
        type: 'array',
        items: { type: 'string' },
        description: 'Up to 5 headline variants. Triggers asset_feed_spec mode if >1.',
      },
      description: { type: 'string', description: 'Single sub-description.' },
      descriptions: {
        type: 'array',
        items: { type: 'string' },
        description: 'Up to 5 description variants. Triggers asset_feed_spec mode if >1.',
      },
      call_to_action: {
        type: 'object',
        properties: {
          type: { type: 'string', description: 'e.g. SIGN_UP, DOWNLOAD, LEARN_MORE, SHOP_NOW.' },
          value: {
            type: 'object',
            properties: {
              link: { type: 'string' },
              lead_gen_form_id: { type: 'string' },
            },
          },
        },
        required: ['type'],
      },
      lead_gen_form_id: {
        type: 'string',
        description: 'Shortcut: builds CTA={type:SIGN_UP, value:{lead_gen_form_id}}.',
      },
      url_tags: {
        type: 'string',
        description: 'Query-string fragment for tracking, no leading ?. Use {{ad.name}} macros.',
      },
      instagram_user_id: {
        type: 'string',
        description:
          'Optional Instagram account id for cross-posting, sent as ' +
          'object_story_spec.instagram_user_id. After the create the creative is read back; the ' +
          'result reports the instagram_user_id it carries and a warning if it was dropped.',
      },
      instagram_actor_id: {
        type: 'string',
        description:
          'DEPRECATED: Meta rejects instagram_actor_id from Graph v22. Use instagram_user_id. ' +
          'Still accepted as an alias and sent as instagram_user_id; refused if both are given ' +
          'and differ.',
      },
      creative_features_spec: {
        type: 'object',
        description:
          'Optional Advantage+ creative enhancements: feature name -> {enroll_status: OPT_IN|OPT_OUT}, ' +
          'e.g. {"image_touchups":{"enroll_status":"OPT_IN"},"text_generation":{"enroll_status":"OPT_OUT"}}. ' +
          'Sent as degrees_of_freedom_spec.creative_features_spec in every mode. Set at create time only; ' +
          'it cannot be changed on an existing creative. Catalog-only features such as ' +
          'image_background_gen fail on non-catalog ads with "No catalog selected". Text features ' +
          '(text_generation, text_optimizations) set to OPT_IN can swap the ad onto an AI-copy ' +
          'DEGREES_OF_FREEDOM creative on activation. The creative is read back: the result reports each ' +
          'feature\'s stored enroll_status and warns on any requested feature Meta changed or dropped.',
        additionalProperties: {
          type: 'object',
          properties: {
            enroll_status: { type: 'string', enum: ['OPT_IN', 'OPT_OUT'] },
          },
          required: ['enroll_status'],
        },
      },
    },
    required: ['account_id', 'name', 'page_id', 'link'],
  },
} as const;

const TOOL_CREATE_AD = {
  name: 'meta_ads_create_ad',
  description:
    'Create a Meta ad attached to an ad set and creative. Always created PAUSED; any other ' +
    'status is refused (enable with meta_ads_update_object_status).',
  inputSchema: {
    type: 'object',
    properties: {
      account_id: { type: 'string' },
      name: { type: 'string' },
      adset_id: { type: 'string' },
      creative_id: { type: 'string' },
      status: { type: 'string', enum: ['PAUSED'], description: 'Must be PAUSED (the default).' },
    },
    required: ['account_id', 'name', 'adset_id', 'creative_id'],
  },
} as const;

const TOOL_UPLOAD_IMAGE = {
  name: 'meta_ads_upload_image',
  description:
    'Upload an image to an ad account and return its image_hash + CDN URL. Pass either ' +
    'image_bytes (base64-encoded) or image_path (local file path; this MCP reads + encodes it).',
  inputSchema: {
    type: 'object',
    properties: {
      account_id: { type: 'string' },
      image_bytes: { type: 'string', description: 'Base64-encoded image data.' },
      image_path: { type: 'string', description: 'Local file path to read.' },
    },
    required: ['account_id'],
  },
} as const;

const TOOL_UPLOAD_VIDEO = {
  name: 'meta_ads_upload_video',
  description:
    'Upload a local video file to the ad account library and wait (default) until Meta finishes ' +
    'processing it. Returns video_id and the preferred thumbnail_url; pass both to ' +
    'meta_ads_create_ad_creative. Times out with an error naming the video id rather than ' +
    'returning one that is still processing.',
  inputSchema: {
    type: 'object',
    properties: {
      account_id: { type: 'string' },
      video_path: { type: 'string', description: 'Local file path (mp4/mov).' },
      name: { type: 'string', description: 'Optional title in the video library.' },
      wait_until_ready: { type: 'boolean', description: 'Default true.' },
      timeout_seconds: { type: 'number', description: 'Default 300.' },
    },
    required: ['account_id', 'video_path'],
  },
} as const;

/* ------------------------------------------------------------------------- */
/* Tier 2 — audiences + lead forms                                            */
/* ------------------------------------------------------------------------- */

const TOOL_CREATE_LEADGEN_FORM = {
  name: 'meta_ads_create_leadgen_form',
  description:
    'Create a Meta lead-gen Instant Form on a Facebook Page. The tool exchanges the configured ' +
    'token for the Page access token first (the token\'s user needs the ADVERTISE task on the Page ' +
    'and pages_manage_ads, pages_read_engagement, pages_show_list); if that fails the error lists ' +
    'the token\'s granted permissions. Graph code 3 after the exchange means app access ' +
    '(pages_manage_ads Advanced Access, verified business), not client code. form_type ' +
    'HIGHER_INTENT adds the review-and-confirm step. custom_disclaimer carries consent checkboxes, ' +
    'each required or optional (is_required). Published forms cannot be edited: copy and swap. ' +
    'Requires the Page to have accepted the Lead Generation Terms (subcode 1815089 if not).',
  inputSchema: {
    type: 'object',
    properties: {
      page_id: { type: 'string' },
      name: { type: 'string' },
      locale: { type: 'string', description: 'Default en_US.' },
      form_type: { type: 'string', enum: ['MORE_VOLUME', 'HIGHER_INTENT'] },
      block_display_for_non_targeted_viewer: { type: 'boolean' },
      privacy_policy: {
        type: 'object',
        properties: { url: { type: 'string' }, link_text: { type: 'string' } },
        required: ['url'],
      },
      context_card: {
        type: 'object',
        properties: {
          style: { type: 'string', enum: ['PARAGRAPH_STYLE', 'LIST_STYLE'] },
          title: { type: 'string' },
          content: { type: 'array', items: { type: 'string' } },
          button_text: { type: 'string' },
        },
        required: ['style', 'title', 'content'],
      },
      questions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string' },
            key: { type: 'string' },
            label: { type: 'string' },
            options: {
              type: 'array',
              items: {
                type: 'object',
                properties: { value: { type: 'string' }, key: { type: 'string' } },
                required: ['value', 'key'],
              },
            },
          },
          required: ['type'],
        },
      },
      thank_you_page: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          body: { type: 'string' },
          button_text: { type: 'string' },
          button_type: { type: 'string', enum: ['VIEW_WEBSITE', 'CALL_BUSINESS', 'MESSAGE_BUSINESS'] },
          website_url: { type: 'string' },
        },
        required: ['title', 'body', 'button_text', 'button_type'],
      },
      follow_up_action_url: { type: 'string' },
      custom_disclaimer: {
        type: 'object',
        description: 'Inline custom disclaimer shown before submit, with optional consent checkboxes.',
        properties: {
          title: { type: 'string' },
          body: {
            type: 'object',
            properties: {
              text: { type: 'string' },
              url_entities: { type: 'array', items: { type: 'object' } },
            },
            required: ['text'],
          },
          checkboxes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                key: { type: 'string' },
                text: { type: 'string' },
                is_required: { type: 'boolean', description: 'Meta default true; pass false for an optional checkbox.' },
                is_checked_by_default: { type: 'boolean' },
              },
              required: ['text'],
            },
          },
        },
        required: ['body'],
      },
      tracking_parameters: {
        type: 'object',
        description: 'Key/value pairs Meta attaches to each lead (e.g. a lead source).',
        additionalProperties: { type: 'string' },
      },
      question_page_custom_headline: { type: 'string' },
    },
    required: ['page_id', 'name', 'privacy_policy', 'questions', 'thank_you_page'],
  },
} as const;

const TOOL_CREATE_CUSTOM_AUDIENCE = {
  name: 'meta_ads_create_custom_audience',
  description:
    'Create an empty Custom Audience on an ad account, ready to receive records via ' +
    'meta_ads_upload_users_to_audience. Returns audience_id. Not usable in ad sets until at ' +
    'least one user batch is uploaded and processed.',
  inputSchema: {
    type: 'object',
    properties: {
      account_id: { type: 'string' },
      name: { type: 'string' },
      description: { type: 'string' },
      customer_file_source: {
        type: 'string',
        enum: ['USER_PROVIDED_ONLY', 'PARTNER_PROVIDED_ONLY', 'BOTH_USER_AND_PARTNER_PROVIDED'],
      },
    },
    required: ['account_id', 'name'],
  },
} as const;

const TOOL_UPLOAD_USERS_TO_AUDIENCE = {
  name: 'meta_ads_upload_users_to_audience',
  description:
    'Upload user records to a Custom Audience. Records are SHA-256 hashed locally before send ' +
    '(emails lowercased+trimmed; phones stripped to digits; names normalized to alphanumeric) — ' +
    'pass plaintext, do not pre-hash. Schema is inferred from the first record (EMAIL or PHONE) ' +
    'if not specified. Returns num_received and num_invalid_entries.',
  inputSchema: {
    type: 'object',
    properties: {
      audience_id: { type: 'string' },
      users: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            email: { type: 'string' },
            phone: { type: 'string' },
            first_name: { type: 'string' },
            last_name: { type: 'string' },
            country: { type: 'string' },
            zip: { type: 'string' },
            city: { type: 'string' },
            state: { type: 'string' },
          },
        },
      },
      schema: {
        type: 'array',
        items: {
          type: 'string',
          enum: ['EMAIL', 'PHONE', 'FN', 'LN', 'COUNTRY', 'ZIP', 'CT', 'ST', 'DOBY', 'GEN', 'MADID'],
        },
      },
      session_id: { type: 'number' },
      batch_size: { type: 'number', description: 'Default 1000, max 10000.' },
    },
    required: ['audience_id', 'users'],
  },
} as const;

const TOOL_CREATE_LOOKALIKE_AUDIENCE = {
  name: 'meta_ads_create_lookalike_audience',
  description:
    'Create a Lookalike Audience seeded by an existing Custom Audience. Ratio sets its size ' +
    '(0.01 = top 1%, highest similarity / smallest reach; 0.10 = broader). ' +
    'Default 0.01. Range 0.01–0.20. Location is not set here: the audience delivers to the ' +
    'locations in the targeting of each ad set that uses it.',
  inputSchema: {
    type: 'object',
    properties: {
      account_id: { type: 'string' },
      name: { type: 'string' },
      origin_audience_id: { type: 'string' },
      ratio: { type: 'number' },
      description: { type: 'string' },
    },
    required: ['account_id', 'name', 'origin_audience_id'],
  },
} as const;

/* ------------------------------------------------------------------------- */
/* Tier 3 + 4 — lifecycle                                                     */
/* ------------------------------------------------------------------------- */

const TOOL_UPDATE_OBJECT_STATUS = {
  name: 'meta_ads_update_object_status',
  description:
    'Toggle the status of a campaign, ad set, or ad. Pass object_id of any of those types. ' +
    'PAUSED stops spend; ACTIVE resumes; ARCHIVED removes from active views without deleting.',
  inputSchema: {
    type: 'object',
    properties: {
      object_id: { type: 'string', description: 'Campaign, ad set, or ad id.' },
      status: { type: 'string', enum: ['PAUSED', 'ACTIVE', 'ARCHIVED'] },
    },
    required: ['object_id', 'status'],
  },
} as const;

const TOOL_UPDATE_BUDGET = {
  name: 'meta_ads_update_budget',
  description:
    'Update the daily or lifetime budget on a campaign or ad set. Pass exactly one of ' +
    'daily_budget or lifetime_budget (in cents). For CBO campaigns, set on the campaign; for ' +
    'ABO ad sets, set on each ad set.',
  inputSchema: {
    type: 'object',
    properties: {
      object_id: { type: 'string', description: 'Campaign or ad set id.' },
      daily_budget: { type: 'number', description: 'Cents.' },
      lifetime_budget: { type: 'number', description: 'Cents.' },
    },
    required: ['object_id'],
  },
} as const;

const TOOL_DELETE_OBJECT = {
  name: 'meta_ads_delete_object',
  description:
    'Permanently delete a Meta object (campaign, ad set, ad, creative, custom audience). ' +
    'Irreversible — prefer meta_ads_update_object_status with status=ARCHIVED unless you truly ' +
    'want to remove the object and its history.',
  inputSchema: {
    type: 'object',
    properties: { object_id: { type: 'string' } },
    required: ['object_id'],
  },
} as const;

const TOOL_SWAP_AD_LEAD_FORM = {
  name: 'meta_ads_swap_ad_lead_form',
  description:
    'Swap the lead form on an existing Meta ad by rebuilding its creative with a new ' +
    'lead_gen_form_id, then rebinding the ad. Ad_id stays stable. Handles both legacy ' +
    'object_story_spec creatives and modern asset_feed_spec (Flexible Ads) creatives — ' +
    'preserves all image/text content and the Instagram identity, only the SIGN_UP CTA ' +
    'form_id changes. Refuses when the creative has no Instagram identity unless ' +
    'allow_drop_ig=true. SAFETY: runs the ' +
    'same placement-rule check as meta_ads_rebind_ad_creative and refuses when the ad\'s ' +
    'per-placement image rules (asset_customization_rules) would be dropped or can\'t be read. ' +
    'The check runs before the new creative is created, so a refused call creates and changes ' +
    'nothing. Pass dry_run=true to preview: it runs the same check without writing and returns ' +
    'would_refuse, the refusal the real call would give, or null if it would go ahead. Meta may ' +
    'briefly re-review the ad after the swap.',
  inputSchema: {
    type: 'object',
    properties: {
      ad_id: { type: 'string', description: 'Meta ad id (numeric).' },
      new_form_id: { type: 'string', description: 'New lead_gen_form_id to bind.' },
      cta_type: {
        type: 'string',
        description:
          'Override the CTA button type (e.g. DOWNLOAD, SIGN_UP, LEARN_MORE, GET_OFFER). ' +
          'If omitted, preserves the existing CTA type from the ad\'s current creative.',
      },
      dry_run: {
        type: 'boolean',
        description:
          'If true, run the placement-rule check and return the diff without writing: ' +
          'would_refuse is the refusal the real call would give, or null if it would go ahead. ' +
          'Default false.',
      },
      allow_drop_ig: {
        type: 'boolean',
        description:
          'The rebuilt creative keeps the ad\'s Instagram identity (instagram_user_id). When the ' +
          'current creative reads back with none, the swap refuses unless this is true. Set it ' +
          'only for Facebook-only ads, or when dropping the IG identity is intended. Default false.',
      },
    },
    required: ['ad_id', 'new_form_id'],
  },
} as const;

const TOOL_REBIND_AD_CREATIVE = {
  name: 'meta_ads_rebind_ad_creative',
  description:
    'Rebind an ad to a different creative_id. ad_id stays stable. Use together with ' +
    'meta_ads_create_ad_creative to do full ad rebuilds (e.g. swap form + rebuild text content) ' +
    'without losing performance history on the ad object. SAFETY: refuses to rebind when the ' +
    'old creative has asset_customization_rules (per-placement image rules) and the new one ' +
    'does not, and also when it cannot read the old creative\'s rules (a failed read is never ' +
    'treated as "no rules") — pass force=true to override. Pass dry_run=true to preview: it runs ' +
    'the same check without writing and returns would_refuse, the refusal the real call would ' +
    'give, or null if it would go ahead.',
  inputSchema: {
    type: 'object',
    properties: {
      ad_id: { type: 'string', description: 'Meta ad id (numeric).' },
      creative_id: { type: 'string', description: 'New creative_id to bind to the ad.' },
      dry_run: {
        type: 'boolean',
        description:
          'If true, run the placement-rule safety check and return the result without writing: ' +
          'would_refuse is the refusal the real call would give, or null if it would go ahead. ' +
          'Default false.',
      },
      force: {
        type: 'boolean',
        description: 'Bypass the asset_customization_rules safety check. Use only when intentionally replacing per-placement image rules.',
      },
    },
    required: ['ad_id', 'creative_id'],
  },
} as const;

const TOOL_EDIT_CREATIVE_TEXT = {
  name: 'meta_ads_edit_creative_text',
  description:
    'Edit the text fields (messages/headlines/descriptions) on an ad\'s creative while ' +
    'PRESERVING images, videos, asset_customization_rules (per-placement image rules set ' +
    'in Ads Manager UI), CTAs, and link_urls. Use this instead of create_ad_creative + ' +
    'rebind_ad_creative when the ad has custom placements-by-image — the create+rebind ' +
    'pattern silently flattens those rules. Refuses if asset_customization_rules reference ' +
    'per-text labels (body_label/title_label/description_label) and the new text count ' +
    'differs from the existing count — pass force=true to override. Multi-variant ads ' +
    '(asset_feed_spec) accept up to 5 entries per field; legacy single-variant ads ' +
    '(object_story_spec) accept ≤1 entry per field. Before creating the new creative it also ' +
    'runs the placement-rule check of meta_ads_rebind_ad_creative, and refuses when the ' +
    'rebuild would drop the ad\'s placement rules or they can\'t be read, so a refused call ' +
    'creates and changes nothing. force=true does not skip that check.',
  inputSchema: {
    type: 'object',
    properties: {
      ad_id: { type: 'string', description: 'Meta ad id (numeric).' },
      messages: {
        type: 'array',
        items: { type: 'string' },
        description: 'Up to 5 primary text variants. Replaces the entire bodies[] array.',
      },
      headlines: {
        type: 'array',
        items: { type: 'string' },
        description: 'Up to 5 headline variants. Replaces the entire titles[] array.',
      },
      descriptions: {
        type: 'array',
        items: { type: 'string' },
        description: 'Up to 5 description variants. Replaces the entire descriptions[] array.',
      },
      dry_run: {
        type: 'boolean',
        description:
          'If true, run the label-orphaning and placement-rule checks and return the diff ' +
          'without writing: would_refuse is the refusal the real call would give, or null if it ' +
          'would go ahead.',
      },
      force: {
        type: 'boolean',
        description:
          'Bypass the label-orphaning safety check (only for DCO-style ads with labeled text). ' +
          'Does not bypass the placement-rule check.',
      },
    },
    required: ['ad_id'],
  },
} as const;

const FIELDS_PARAM = {
  type: 'array',
  items: { type: 'string' },
  description: 'Optional Graph fields to return instead of the default read-back set.',
} as const;

const TOOL_GET_CAMPAIGN = {
  name: 'meta_ads_get_campaign',
  description:
    'Read a Meta campaign: name, objective, status and effective_status, budgets, budget_remaining, ' +
    'spend_cap (cents), bid strategy, special ad categories, start/stop time. Pass fields to override.',
  inputSchema: {
    type: 'object',
    properties: { campaign_id: { type: 'string' }, fields: FIELDS_PARAM },
    required: ['campaign_id'],
  },
} as const;

const TOOL_GET_ADSET = {
  name: 'meta_ads_get_adset',
  description:
    'Read a Meta ad set: status and effective_status, daily/lifetime budget (cents), bid strategy, ' +
    'optimization goal, billing event, promoted_object, destination_type, attribution_spec, full ' +
    'targeting, start/end time. Pass fields to override (e.g. add is_incremental_attribution_enabled).',
  inputSchema: {
    type: 'object',
    properties: { adset_id: { type: 'string' }, fields: FIELDS_PARAM },
    required: ['adset_id'],
  },
} as const;

const TOOL_GET_AD = {
  name: 'meta_ads_get_ad',
  description:
    'Read a Meta ad: status and effective_status, ad set and campaign ids, creative id and name, ' +
    'tracking_specs, issues_info and ad_review_feedback. Pass fields to override.',
  inputSchema: {
    type: 'object',
    properties: { ad_id: { type: 'string' }, fields: FIELDS_PARAM },
    required: ['ad_id'],
  },
} as const;

const TOOL_GET_CREATIVE = {
  name: 'meta_ads_get_creative',
  description:
    'Read a Meta ad creative: object_story_spec (page, link, copy, CTA, Instagram user), ' +
    'asset_feed_spec, url_tags, call_to_action_type, image hash and URL. Pass fields to override.',
  inputSchema: {
    type: 'object',
    properties: { creative_id: { type: 'string' }, fields: FIELDS_PARAM },
    required: ['creative_id'],
  },
} as const;

const TOOL_UPDATE_CAMPAIGN = {
  name: 'meta_ads_update_campaign',
  description:
    'Update campaign fields: name, spend_cap (cents), bid_strategy, stop_time. Sends only the fields ' +
    'given. Refuses status (use meta_ads_update_object_status), budgets (use meta_ads_update_budget) ' +
    'and any other field, before calling Meta.',
  inputSchema: {
    type: 'object',
    properties: {
      campaign_id: { type: 'string' },
      name: { type: 'string' },
      spend_cap: { type: 'number', description: 'Cents.' },
      bid_strategy: {
        type: 'string',
        enum: ['LOWEST_COST_WITHOUT_CAP', 'LOWEST_COST_WITH_BID_CAP', 'COST_CAP', 'LOWEST_COST_WITH_MIN_ROAS'],
      },
      stop_time: { type: 'string', description: 'ISO 8601.' },
    },
    required: ['campaign_id'],
  },
} as const;

const TOOL_UPDATE_ADSET = {
  name: 'meta_ads_update_adset',
  description:
    'Update ad set fields: name, targeting (full spec, replaces the old one), attribution_spec, ' +
    'is_incremental_attribution_enabled, bid_strategy, bid_amount (cents), start_time, end_time. ' +
    'Sends only the fields given. Refuses status and budgets (they have their own tools) and ' +
    'create-time-only fields such as optimization_goal and promoted_object, before calling Meta. ' +
    'Meta may refuse an attribution change once the ad set has delivered.',
  inputSchema: {
    type: 'object',
    properties: {
      adset_id: { type: 'string' },
      name: { type: 'string' },
      targeting: { type: 'object', description: 'Full Meta targeting spec; replaces the current one.' },
      attribution_spec: {
        type: 'array',
        items: {
          type: 'object',
          properties: { event_type: { type: 'string' }, window_days: { type: 'number' } },
          required: ['event_type', 'window_days'],
        },
      },
      is_incremental_attribution_enabled: { type: 'boolean' },
      bid_strategy: {
        type: 'string',
        enum: ['LOWEST_COST_WITHOUT_CAP', 'LOWEST_COST_WITH_BID_CAP', 'COST_CAP'],
      },
      bid_amount: { type: 'number', description: 'Cents.' },
      start_time: { type: 'string' },
      end_time: { type: 'string' },
    },
    required: ['adset_id'],
  },
} as const;

export const TOOLS = [
  TOOL_INSIGHTS_INCREMENTALITY,
  TOOL_LIST_ADS_IN_CAMPAIGN,
  TOOL_GET_AD_URL_TAGS,
  TOOL_UPDATE_AD_URL_TAGS,
  TOOL_RENAME_AD,
  TOOL_SWAP_AD_LEAD_FORM,
  TOOL_REBIND_AD_CREATIVE,
  TOOL_EDIT_CREATIVE_TEXT,
  TOOL_CREATE_CAMPAIGN,
  TOOL_CREATE_ADSET,
  TOOL_CREATE_AD_CREATIVE,
  TOOL_CREATE_AD,
  TOOL_UPLOAD_IMAGE,
  TOOL_UPLOAD_VIDEO,
  TOOL_CREATE_LEADGEN_FORM,
  TOOL_CREATE_CUSTOM_AUDIENCE,
  TOOL_UPLOAD_USERS_TO_AUDIENCE,
  TOOL_CREATE_LOOKALIKE_AUDIENCE,
  TOOL_UPDATE_OBJECT_STATUS,
  TOOL_UPDATE_BUDGET,
  TOOL_DELETE_OBJECT,
  TOOL_GET_CAMPAIGN,
  TOOL_GET_ADSET,
  TOOL_GET_AD,
  TOOL_GET_CREATIVE,
  TOOL_UPDATE_CAMPAIGN,
  TOOL_UPDATE_ADSET,
];
