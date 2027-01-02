import Storage from 'expo-sqlite/kv-store';
import { countNewFromStored, setFeedsNewCount } from './feedsBadge';
import { LinkRefused, guardedFetch, readCapped } from './guardedFetch.ts';
import { feedLinkFromHtml, youtubeChannelIdFromHtml } from './feedResolve';

export { feedLinkFromHtml, youtubeChannelIdFromHtml } from './feedResolve';

export { badgeLabel, countNewFromStored, getFeedsNewCount, setFeedsNewCount, useFeedsNewCount } from './feedsBadge';

export type FeedKind = 'rss' | 'youtube' | 'website';

export interface Feed {
  id: string;
  name: string;
  /** The actual RSS/Atom address that is fetched. */
  url: string;
  kind?: FeedKind;
  /** What the user pasted (a YouTube channel or a website), when it differs from url. */
  sourceUrl?: string;
}

export interface FeedItem {
  /** Stable per feed: guid, link or title+date. */
  id: string;
  feedId: string;
  title: string;
  /** Magnet link or .torrent URL; null when the entry carries no torrent. */
  source: string | null;
  /** The entry's web page (a YouTube watch page, a post), when the feed carries one. */
  link: string | null;
  /** Lowercase hex info-hash when the source is a magnet, else null. */
  infoHash: string | null;
  sizeBytes: number | null;
  publishedAt: number | null;
}

const FEEDS_KEY = 'maglev.feeds.list.v1';
const SEEN_KEY = 'maglev.feeds.seen.v1';
const SEEN_CAP = 300;
const FETCH_TIMEOUT_MS = 10_000;
// The same cap as the background feed check, so a feed that reads here also reads there.
const MAX_FEED_BYTES = 2 * 1024 * 1024;

let memFeeds: Feed[] | null = null;
let memSeen: Record<string, string[]> | null = null;

export function loadFeeds(): Feed[] {
  try {
    const raw = Storage.getItemSync(FEEDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((f) => f && typeof f.id === 'string' && typeof f.url === 'string' && typeof f.name === 'string');
      }
    }
  } catch {
    // fall through to memory
  }
  return memFeeds ?? [];
}

export function saveFeeds(feeds: Feed[]): void {
  memFeeds = feeds;
  try {
    Storage.setItemSync(FEEDS_KEY, JSON.stringify(feeds));
  } catch {
    // memory only
  }
}

const SELECTED_KEY = 'maglev.feeds.selected.v1';
let memSelected: string | null = null;

/** Which feed the Feeds tab last showed ('all' or a feed id), so the switch stays put between visits. */
export function loadSelectedFeed(): string {
  try {
    return Storage.getItemSync(SELECTED_KEY) ?? memSelected ?? 'all';
  } catch {
    return memSelected ?? 'all';
  }
}

export function saveSelectedFeed(id: string): void {
  memSelected = id;
  try {
    Storage.setItemSync(SELECTED_KEY, id);
  } catch {
    // memory only
  }
}

/** Ids of items the user has already seen, per feed id. */
export function loadSeen(): Record<string, string[]> {
  try {
    const raw = Storage.getItemSync(SEEN_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed as Record<string, string[]>;
    }
  } catch {
    // fall through
  }
  return memSeen ?? {};
}

/**
 * Keeps every id still in its feed (as last stored by saveFeedItemIds, so store those first) and the last SEEN_CAP of
 * the others. A plain cap forgot the newest items of a feed longer than it, and they came back as new.
 */
export function saveSeen(seen: Record<string, string[]>): void {
  const inFeeds = loadFeedItemIds();
  const trimmed: Record<string, string[]> = {};
  for (const k of Object.keys(seen)) {
    const still = new Set(inFeeds[k] ?? []);
    trimmed[k] = seen[k].filter((id, i) => i >= seen[k].length - SEEN_CAP || still.has(id));
  }
  memSeen = trimmed;
  try {
    Storage.setItemSync(SEEN_KEY, JSON.stringify(trimmed));
  } catch {
    // memory only
  }
}

const IDS_KEY = 'maglev.feeds.lastids.v1';
let memIds: Record<string, string[]> | null = null;

/** Item ids last fetched for each feed. Lets the tab badge count new items before the network is touched. */
export function loadFeedItemIds(): Record<string, string[]> {
  try {
    const raw = Storage.getItemSync(IDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed as Record<string, string[]>;
    }
  } catch {
    // fall through
  }
  return memIds ?? {};
}

export function saveFeedItemIds(ids: Record<string, string[]>): void {
  memIds = ids;
  try {
    Storage.setItemSync(IDS_KEY, JSON.stringify(ids));
  } catch {
    // memory only
  }
}

/** Recompute the badge from stored feeds, last fetched ids and seen ids. No network. */
export function refreshFeedsNewCountFromStorage(): void {
  setFeedsNewCount(countNewFromStored(loadFeeds(), loadFeedItemIds(), loadSeen()));
}

/** Call once at app start: sets the badge now and again whenever the app returns to the foreground. */

/** Returns an http(s) URL string or null. */
export function normalizeFeedUrl(input: string): string | null {
  const t = input.trim();
  if (!/^https?:\/\//i.test(t)) return null;
  try {
    const u = new URL(t);
    return u.host ? u.toString() : null;
  } catch {
    return null;
  }
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function infoHashFromMagnet(magnet: string): string | null {
  const m = /xt=urn:btih:([0-9a-zA-Z]+)/i.exec(magnet);
  if (!m) return null;
  const h = m[1];
  return /^[0-9a-fA-F]{40}$/.test(h) ? h.toLowerCase() : null;
}

export function relativeTime(ts: number | null, now: number = Date.now()): string {
  if (ts === null) return '';
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} d ago`;
  const mo = Math.floor(d / 30);
  if (mo < 12) return `${mo} mo ago`;
  return `${Math.floor(mo / 12)} y ago`;
}

function decode(s: string): string {
  return s
    .replace(/^\s*<!\[CDATA\[/, '')
    .replace(/\]\]>\s*$/, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

function tagText(block: string, name: string): string | null {
  const n = name.replace(':', '\\:');
  const m = new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, 'i').exec(block);
  return m ? decode(m[1]) : null;
}

function attrValues(block: string, tag: string, attr: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<${tag}\\s[^>]*?${attr}=["']([^"']+)["'][^>]*>`, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(block))) out.push(decode(m[1]));
  return out;
}

function parseSize(text: string | null): number | null {
  if (!text) return null;
  const m = /^([\d.]+)\s*([KMGT]?i?B)?$/i.exec(text.trim());
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (!isFinite(n)) return null;
  const unit = (m[2] || 'B').toUpperCase();
  const pow = { B: 0, KB: 1, KIB: 1, MB: 2, MIB: 2, GB: 3, GIB: 3, TB: 4, TIB: 4 }[unit] ?? 0;
  return Math.round(n * Math.pow(1024, pow));
}

function pickSource(block: string, title: string): string | null {
  const candidates = [
    tagText(block, 'torrent:magnetURI'),
    ...attrValues(block, 'enclosure', 'url'),
    ...attrValues(block, 'link', 'href'),
    tagText(block, 'link'),
    tagText(block, 'guid'),
  ].filter((c): c is string => !!c);
  const magnet = candidates.find((c) => /^magnet:\?/i.test(c));
  if (magnet) return magnet;
  const hash = tagText(block, 'nyaa:infoHash') ?? tagText(block, 'torrent:infoHash');
  if (hash && /^[0-9a-fA-F]{40}$/.test(hash)) {
    return `magnet:?xt=urn:btih:${hash}&dn=${encodeURIComponent(title)}`;
  }
  const file = candidates.find((c) => /^https?:\/\/\S+/i.test(c) && /\.torrent(\?|$)/i.test(c));
  return file ?? null;
}

export interface ParsedFeed {
  title: string;
  items: Omit<FeedItem, 'feedId'>[];
}

/** Lightweight RSS 2.0 / Atom parser. Throws when the text is not a feed. */
export function parseFeed(xml: string): ParsedFeed {
  if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(xml)) throw new Error('This address is not an RSS or Atom feed.');
  const blocks = xml.split(/<item[\s>]|<entry[\s>]/i).slice(1);
  const head = xml.split(/<item[\s>]|<entry[\s>]/i)[0];
  const feedTitle = tagText(head, 'title') ?? '';
  const items: Omit<FeedItem, 'feedId'>[] = [];
  for (const raw of blocks) {
    const end = raw.search(/<\/item>|<\/entry>/i);
    const block = end === -1 ? raw : raw.slice(0, end);
    const title = tagText(block, 'title');
    if (!title) continue;
    const dateText = tagText(block, 'pubDate') ?? tagText(block, 'published') ?? tagText(block, 'updated') ?? tagText(block, 'dc:date');
    const t = dateText ? Date.parse(dateText) : NaN;
    const source = pickSource(block, title);
    const enclosureLen = attrValues(block, 'enclosure', 'length')[0];
    const size =
      (enclosureLen && parseInt(enclosureLen, 10) > 0 ? parseInt(enclosureLen, 10) : null) ??
      parseSize(tagText(block, 'nyaa:size')) ??
      (tagText(block, 'torrent:contentLength') ? parseInt(tagText(block, 'torrent:contentLength') as string, 10) || null : null);
    const guid = tagText(block, 'guid') ?? tagText(block, 'id') ?? tagText(block, 'link') ?? `${title}|${dateText ?? ''}`;
    const link =
      attrValues(block, 'link', 'href').find((h) => /^https?:\/\//i.test(h)) ??
      (tagText(block, 'link') && /^https?:\/\//i.test(tagText(block, 'link') as string) ? tagText(block, 'link') : null);
    items.push({
      id: guid,
      title,
      source,
      link,
      infoHash: source && /^magnet:/i.test(source) ? infoHashFromMagnet(source) : null,
      sizeBytes: size,
      publishedAt: isNaN(t) ? null : t,
    });
  }
  return { title: feedTitle, items };
}

/**
 * Fetches and parses one feed. Throws Error with a plain message (timeout, HTTP status, not a feed). [opts.allowOwnStart]
 * is for a feed the user added or is adding (one on a NAS at home may be read); a feed address One Downloader made up itself
 * leaves it off.
 */
export async function fetchFeed(url: string, opts: { allowOwnStart?: boolean } = {}): Promise<ParsedFeed> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    // No cookies, as the background feed check sends none: a feed that needs them would fail there anyway.
    const res = await guardedFetch(url, { signal: controller.signal, credentials: 'omit', allowOwnStart: opts.allowOwnStart === true });
    if (!res.ok) throw new Error(`The feed server answered ${res.status}.`);
    const bytes = await readCapped(res, MAX_FEED_BYTES);
    if (!bytes) throw new Error('The feed is too large to read.');
    return parseFeed(new TextDecoder().decode(bytes));
  } catch (e) {
    if (controller.signal.aborted) throw new Error('The feed took too long to respond.');
    if (e instanceof LinkRefused) throw new Error(e.message);
    if (e instanceof Error && /answered|not an RSS|too large/.test(e.message)) throw e;
    throw new Error('Could not reach the feed. Check your connection.');
  } finally {
    clearTimeout(timer);
  }
}

export interface ResolvedFeed {
  /** The RSS/Atom address to store and fetch. */
  url: string;
  kind: FeedKind;
  /** What the user pasted, when it is not the feed address itself. */
  sourceUrl?: string;
  parsed: ParsedFeed;
}

const YOUTUBE_FEED = 'https://www.youtube.com/feeds/videos.xml';
const CHANNEL_ID = /^UC[\w-]{20,}$/;

function youtubeFeedUrl(channelId: string): string {
  return `${YOUTUBE_FEED}?channel_id=${encodeURIComponent(channelId)}`;
}

async function fetchPageText(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await guardedFetch(url, { signal: controller.signal, credentials: 'omit', allowOwnStart: true });
    if (!res.ok) throw new Error(`The site answered ${res.status}.`);
    const bytes = await readCapped(res, MAX_FEED_BYTES);
    if (!bytes) throw new Error('That page is too large to read.');
    return new TextDecoder().decode(bytes);
  } catch (e) {
    if (controller.signal.aborted) throw new Error('That page took too long to respond.');
    if (e instanceof LinkRefused) throw new Error(e.message);
    if (e instanceof Error && /answered|too large/.test(e.message)) throw e;
    throw new Error('Could not reach that address. Check your connection.');
  } finally {
    clearTimeout(timer);
  }
}

function isYouTubeHost(host: string): boolean {
  return /(^|\.)youtube\.com$/i.test(host) || host.toLowerCase() === 'youtu.be';
}

/**
 * Turns what the user pasted into a feed: a direct RSS/Atom address, a YouTube channel
 * (URL, @handle or channel id), a YouTube playlist, or any website whose page advertises
 * a feed (falling back to the usual /feed and /rss paths). Throws a plain message.
 */
export async function resolveFeedInput(input: string): Promise<ResolvedFeed> {
  const raw = input.trim();
  if (!raw) throw new Error('Paste a YouTube channel, a website, or an RSS feed address.');

  // A bare @handle or channel id is a YouTube channel.
  if (/^@[\w.-]+$/.test(raw) || CHANNEL_ID.test(raw)) {
    const channelId = CHANNEL_ID.test(raw)
      ? raw
      : youtubeChannelIdFromHtml(await fetchPageText(`https://www.youtube.com/${raw}`));
    if (!channelId) throw new Error('Could not find that YouTube channel. Paste the channel link instead.');
    const url = youtubeFeedUrl(channelId);
    return { url, kind: 'youtube', sourceUrl: CHANNEL_ID.test(raw) ? url : `https://www.youtube.com/${raw}`, parsed: await fetchFeed(url, { allowOwnStart: true }) };
  }

  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let u: URL;
  try {
    u = new URL(withScheme);
    if (!u.host || !u.host.includes('.')) throw new Error('bad host');
  } catch {
    throw new Error('Enter a YouTube channel, a website, or an RSS feed address.');
  }
  const pageUrl = u.toString();

  if (isYouTubeHost(u.hostname)) {
    const playlist = u.searchParams.get('list');
    const channelPath = /^\/channel\/(UC[\w-]{20,})/.exec(u.pathname);
    if (channelPath) {
      const url = youtubeFeedUrl(channelPath[1]);
      return { url, kind: 'youtube', sourceUrl: pageUrl, parsed: await fetchFeed(url, { allowOwnStart: true }) };
    }
    if (playlist && /^\/playlist/.test(u.pathname)) {
      const url = `${YOUTUBE_FEED}?playlist_id=${encodeURIComponent(playlist)}`;
      return { url, kind: 'youtube', sourceUrl: pageUrl, parsed: await fetchFeed(url, { allowOwnStart: true }) };
    }
    // @handle, /c/name, /user/name, a watch page: the channel id is in the page itself.
    const channelId = youtubeChannelIdFromHtml(await fetchPageText(pageUrl));
    if (!channelId) throw new Error('Could not find that YouTube channel. Paste the channel link instead.');
    const url = youtubeFeedUrl(channelId);
    return { url, kind: 'youtube', sourceUrl: pageUrl, parsed: await fetchFeed(url, { allowOwnStart: true }) };
  }

  // A direct feed address first, so RSS/Atom links keep working exactly as before.
  try {
    return { url: pageUrl, kind: 'rss', parsed: await fetchFeed(pageUrl, { allowOwnStart: true }) };
  } catch (e) {
    if (!(e instanceof Error) || !/not an RSS/.test(e.message)) throw e;
  }

  // A website: the feed it advertises, else the usual paths.
  const html = await fetchPageText(pageUrl);
  const advertised = feedLinkFromHtml(html, pageUrl);
  const candidates = [
    advertised,
    ...['/feed', '/rss', '/feed.xml', '/rss.xml', '/atom.xml'].map((path) => new URL(path, u.origin).toString()),
  ].filter((c, i, all): c is string => !!c && all.indexOf(c) === i && c !== pageUrl);
  for (const candidate of candidates) {
    try {
      return { url: candidate, kind: 'website', sourceUrl: pageUrl, parsed: await fetchFeed(candidate, { allowOwnStart: true }) };
    } catch {
      // try the next usual path
    }
  }
  throw new Error('No RSS or Atom feed found on that website. Paste the feed address itself if you have it.');
}
