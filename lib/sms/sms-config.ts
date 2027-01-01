// Limits for our texts. The cap is for the whole app, codes included, in Twilio billing segments.
export const MONTHLY_SEGMENT_LIMIT = 500;

// The most of that codes may use, so daily texts always have room (audit A17).
export const MONTHLY_CODE_SEGMENT_LIMIT = 150;

// A text more than this late (cron down) is skipped for the day.
export const SEND_WINDOW_MINUTES = 180;

export const TIME_STEP_MINUTES = 15;

export const LAST_SEND_MINUTE = 24 * 60 - TIME_STEP_MINUTES;

export const PHONE_CODE_TTL_MS = 10 * 60_000;

// Wait before another code goes to the same number.
export const PHONE_CODE_RESEND_MS = 60_000;

export const MAX_PHONE_CODE_ATTEMPTS = 5;
