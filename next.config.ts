import type { NextConfig } from "next";
const config: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  // Keep the OAuth callback identical to the origin used by Auth.js Server Actions.
  // NextURL otherwise rewrites 127.0.0.1 to localhost during the code exchange.
  skipProxyUrlNormalize: process.env.AUTH_URL?.startsWith("http://127.0.0.1:") === true,
};
export default config;
