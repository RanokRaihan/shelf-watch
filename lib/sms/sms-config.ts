// Limits for the daily pull text. The cap is for the whole app, in Twilio billing segments.
export const MONTHLY_SEGMENT_LIMIT = 500;

// A text more than this late (cron down) is skipped for the day.
export const SEND_WINDOW_MINUTES = 180;

export const TIME_STEP_MINUTES = 15;

export const LAST_SEND_MINUTE = 24 * 60 - TIME_STEP_MINUTES;
