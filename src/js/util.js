const getStartedAtTime = (startTime) => {
  const options = {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hour12: true,
  };

  const formattedTime = new Intl.DateTimeFormat('en-US', options)
    .format(new Date(startTime))
    // .replace(',', '');

  return formattedTime;
};

const getTimePassed = (startTime) => {
  let elapsedTime = Date.now() - Date.parse(startTime);
  const hours = Math.floor(elapsedTime / 3600000);
  const minutes = Math.floor((elapsedTime % 3600000) / 60000);
  const seconds = Math.floor((elapsedTime % 60000) / 1000);

  const format = (s) => (s < 10 ? `0${s}` : s);

  const formattedHours = hours > 0 ? `${hours}:` : '';
  const formattedMinutes = hours > 0 || minutes >= 10 ? format(minutes) : minutes;
  const formattedSeconds = `${format(seconds)}`;

  return `${formattedHours}${formattedMinutes}:${formattedSeconds}`;
};

// Normalize one raw Helix stream (or a mock stream) into the shape the
// popup renders. Null-guards every field so one null game_name /
// thumbnail_url / title can no longer throw and blank the whole render.
const normalizeStream = (raw) => {
  const stream = raw || {};
  const startedAt = stream.started_at || stream.startedAt || stream.startedAtISO || null;
  return {
    gameName: stream.game_name ?? stream.gameName ?? "",
    thumbnail: stream.thumbnail_url ?? stream.thumbnail ?? "",
    title: stream.title ?? "",
    channelName: stream.user_name ?? stream.channelName ?? "",
    viewerCount: stream.viewer_count ?? stream.viewerCount ?? 0,
    liveTime: startedAt ? getTimePassed(startedAt) : "",
    startedAt: startedAt,
    startedAtDisplay: startedAt ? getStartedAtTime(startedAt) : "",
    startedAtISO: startedAt,
  };
};

// Escape HTML tags. Escapes &, <, >, " and ' (">" was missing before).
// Non-strings (null/undefined/numbers) return "" instead of throwing.
const escapeHTML = (unsafe) => {
  if (typeof unsafe !== "string") return "";
  return unsafe.replace(/[&<>"']/g, (match) => {
    switch (match) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#039;";
      default:
        return match;
    }
  });
};

// Format viewer count with comma-separated thousands.
const formatViewerCount = (count) => {
  return (count ?? 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
};

// Pure sort: returns a new array, never mutates the input. `filter` is one
// of the popup's sort names ("Broadcaster", "Category",
// "Viewers (High to Low)", "Viewers (Low to High)", "Recently Started",
// "Longest Running"). Unknown filters return the input order unchanged.
// Uses localeCompare for text sorts so equal values compare as 0.
const sortStreams = (streams, filter) => {
  const sorted = [...(streams || [])];
  const startedMs = (s) => new Date(s.startedAtISO || s.startedAt).getTime() || 0;
  switch (filter) {
    case "Broadcaster":
      sorted.sort((a, b) => (a.channelName ?? "").localeCompare(b.channelName ?? ""));
      break;
    case "Category":
      sorted.sort((a, b) => (a.gameName ?? "").localeCompare(b.gameName ?? ""));
      break;
    case "Viewers (High to Low)":
      sorted.sort((a, b) => (b.viewerCount ?? 0) - (a.viewerCount ?? 0));
      break;
    case "Viewers (Low to High)":
      sorted.sort((a, b) => (a.viewerCount ?? 0) - (b.viewerCount ?? 0));
      break;
    case "Recently Started":
      sorted.sort((a, b) => startedMs(b) - startedMs(a));
      break;
    case "Longest Running":
      sorted.sort((a, b) => startedMs(a) - startedMs(b));
      break;
    default:
      break;
  }
  return sorted;
};

// Pure filter: matches channel / title / game, case-insensitive, with
// null-guards on every field.
const filterStreams = (streams, query) => {
  const q = (query || "").toLowerCase();
  if (!q) return [...(streams || [])];
  return (streams || []).filter(
    (stream) =>
      (stream.channelName ?? "").toLowerCase().includes(q) ||
      (stream.title ?? "").toLowerCase().includes(q) ||
      (stream.gameName ?? "").toLowerCase().includes(q)
  );
};

// Best-effort Twitch category slug: strip diacritics, lowercase, spaces /
// underscores to dashes, drop other punctuation, collapse dashes.
// Limitation: Twitch slugs don't follow one documented rule, so unusual
// names (e.g. with "&" or non-Latin scripts) may still not match.
const slugifyCategory = (name) => {
  return (name || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
};

// Exposed for zero-dependency unit tests (node --test test/).
// Inert in the browser: `module` is undefined in classic extension scripts.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    getTimePassed, getStartedAtTime, normalizeStream, escapeHTML,
    formatViewerCount, sortStreams, filterStreams, slugifyCategory,
  };
}
