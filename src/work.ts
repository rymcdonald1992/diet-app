// The Work tab opens one website (your practice management system) inside My Diet, which is never locked.
// Only that site loads: links to anywhere else are blocked, apart from Google / Microsoft / Apple sign-in pages.

const SSO = ['accounts.google.com', 'login.microsoftonline.com', 'login.live.com', 'login.microsoft.com', 'appleid.apple.com'];
const TWO_PART = /^(co|com|org|net|gov|ac|edu)$/;

/** Turn what you typed into an https address, or null if it doesn't look like one. */
export function normalizeSite(input: string): string | null {
  let t = input.trim();
  if (!t) return null;
  if (!/^https?:\/\//i.test(t)) t = `https://${t}`;
  try {
    const u = new URL(t);
    if (!u.hostname.includes('.')) return null;
    return `https://${u.hostname.toLowerCase()}${u.pathname === '/' ? '' : u.pathname}`;
  } catch {
    return null;
  }
}

/** The site's own domain, e.g. app.karbonhq.com → karbonhq.com (example.co.uk keeps three parts). */
export function siteDomain(site: string): string {
  const host = hostOf(site);
  const parts = host.split('.');
  const n = parts.length > 2 && parts[parts.length - 1].length === 2 && TWO_PART.test(parts[parts.length - 2]) ? 3 : 2;
  return parts.slice(-n).join('.');
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

/** Whether a page may load in the Work tab. */
export function allowedUrl(url: string, site: string): boolean {
  if (/^(about:blank|blob:|data:)/.test(url)) return true;
  if (!/^https?:\/\//i.test(url)) return false;
  const host = hostOf(url);
  const base = siteDomain(site);
  return host === base || host.endsWith(`.${base}`) || SSO.includes(host);
}
