export const secureCookie =
  process.env.NODE_ENV === "production" ||
  process.env.AUTH_URL?.startsWith("https://") === true;
