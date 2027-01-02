function neonHost(url: string | undefined): string | null {
  if (!url || !URL.canParse(url)) return null;
  const { hostname } = new URL(url);
  return hostname.endsWith(".neon.tech") ? hostname : null;
}

const isPooledHost = (host: string) => host.split(".")[0].endsWith("-pooler");

export function isPooledNeonUrl(url: string | undefined): boolean {
  const host = neonHost(url);
  return host !== null && isPooledHost(host);
}

export function isDirectNeonUrl(url: string | undefined): boolean {
  const host = neonHost(url);
  return host !== null && !isPooledHost(host);
}
