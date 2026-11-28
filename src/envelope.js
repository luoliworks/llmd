/**
 * Build a success JSON envelope conforming to GDD Section 7.2.
 */
export function buildSuccessEnvelope({
  activeSlot = null,
  lang = "zh",
  hud = null,
  data = null,
  events = [],
  context = null,
  gmHint = null,
  debug = null,
} = {}) {
  return {
    ok: true,
    active_slot: activeSlot,
    lang,
    hud,
    data,
    events,
    context,
    gm_hint: gmHint,
    error: null,
    debug,
  };
}

/**
 * Build a soft-error JSON envelope conforming to GDD Section 7.2 & 7.3.
 */
export function buildErrorEnvelope(
  softError,
  { activeSlot = null, lang = "zh", hud = null, context = null, gmHint = null, debug = null } = {}
) {
  return {
    ok: false,
    active_slot: activeSlot,
    lang,
    hud,
    data: null,
    events: [],
    context,
    gm_hint: gmHint,
    error: {
      code: softError.code,
      reason: softError.reason,
      usage_hint: softError.usageHint ?? null,
    },
    debug,
  };
}

/**
 * Emit compact single-line UTF-8 JSON to stdout.
 */
export function writeEnvelope(envelope) {
  process.stdout.write(`${JSON.stringify(envelope)}\n`);
}
