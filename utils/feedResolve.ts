// Pure helpers for turning a YouTube channel or a website into its feed address. No imports,
// so scripts/test-feeds.js can run them directly.

function decode(s: string): string {
  return s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").trim();
}

/** Channel id hiding in a YouTube page, with no API key: canonical link, rss link, or the page data. */
export function youtubeChannelIdFromHtml(html: string): string | null {
  const patterns = [
    /feeds\/videos\.xml\?channel_id=(UC[\w-]{20,})/,
    /"channelId"\s*:\s*"(UC[\w-]{20,})"/,
    /"externalId"\s*:\s*"(UC[\w-]{20,})"/,
    /youtube\.com\/channel\/(UC[\w-]{20,})/,
    /"browseId"\s*:\s*"(UC[\w-]{20,})"/,
  ];
  for (const re of patterns) {
    const m = re.exec(html);
    if (m) return m[1];
  }
  return null;
}

/** RSS/Atom address a web page advertises about itself, resolved against the page address. */
export function feedLinkFromHtml(html: string, pageUrl: string): string | null {
  const linkTags = html.match(/<link\s[^>]*>/gi) ?? [];
  for (const tag of linkTags) {
    if (!/rel=["'][^"']*alternate/i.test(tag)) continue;
    if (!/type=["']application\/(rss|atom)\+xml/i.test(tag)) continue;
    const href = /href=["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href) continue;
    try {
      return new URL(decode(href), pageUrl).toString();
    } catch {
      continue;
    }
  }
  return null;
}

