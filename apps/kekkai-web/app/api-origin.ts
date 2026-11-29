/** Resolve one API origin without probing or retrying another service. */
export function resolveApiOrigin(env: { NODE_ENV?: string; API_URL?: string; LOCAL_API_URL?: string }): string {
  const production = env.NODE_ENV === 'production';
  const configured = production ? env.API_URL : env.LOCAL_API_URL || env.API_URL || 'http://localhost:4000';
  if (!configured) throw new Error('API_URL must be configured in production');
  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    throw new Error('API_URL must be an absolute URL');
  }
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      (production && url.protocol !== 'https:') ||
      (production && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname.toLowerCase())) ||
      (!production && !['http:', 'https:'].includes(url.protocol))) {
    throw new Error('API_URL must be a valid HTTP(S) origin; production requires HTTPS');
  }
  return url.origin;
}
