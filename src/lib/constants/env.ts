const production = "https://bedrock.dev";
const target =
  import.meta.env.PUBLIC_VERCEL_TARGET_ENV ??
  import.meta.env.PUBLIC_VERCEL_ENV ??
  process.env.VERCEL_ENV;
const preview =
  process.env.VERCEL_URL ??
  import.meta.env.PUBLIC_VERCEL_URL ??
  import.meta.env.PUBLIC_VERCEL_BRANCH_URL;

export const LIVE_URL =
  target === "production" || !preview ? production : `https://${preview}`;
