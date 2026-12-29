export interface ClientCoords {
  latitude: number;
  longitude: number;
}

export interface LiveContextResult {
  contextText: string;
  needsCityFor?: "weather" | "accommodation";
}

const WMO_WEATHER_CODES: Record<number, string> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Foggy",
  48: "Depositing rime fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  56: "Light freezing drizzle",
  57: "Dense freezing drizzle",
  61: "Slight rain",
  63: "Moderate rain",
  65: "Heavy rain",
  66: "Light freezing rain",
  67: "Heavy freezing rain",
  71: "Slight snowfall",
  73: "Moderate snowfall",
  75: "Heavy snowfall",
  77: "Snow grains",
  80: "Slight rain showers",
  81: "Moderate rain showers",
  82: "Violent rain showers",
  85: "Slight snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm with slight hail",
  99: "Thunderstorm with heavy hail",
};

const WEATHER_QUERY_RE = /\b(weather|temperature|temp|forecast|rain|raining|humidity|wind|sunny|cloudy|hot|cold|climate|monsoon|storm|mausam|garmi|thandi|barish)\b/i;
const NEWS_QUERY_RE = /\b(news|headlines|trending|current events|latest updates|what'?s happening|samachar|breaking)\b/i;
const ACCOMMODATION_QUERY_RE = /\b(accommodation|accomodation|hotel|hotels|hostel|hostels|resort|resorts|guest\s?house|homestay|lodge|motel|stay|stays|places to stay|where to stay|pg|rooms? to stay|lodging|booking|airbnb|oyo)\b/i;

const TRAILING_FILLER_RE = /\b(today|todays|tomorrow|tonight|right\s+now|now|currently|this\s+week|this\s+weekend|weather|forecast|temperature|temp|humidity|rain|raining|climate|mausam|please|pls|plz|bro|elisa|cheap|budget|best|good|top|near\s+me|nearby|like|current|local|outside|live|update|updates|check|show|tell|give|find|get|suggest|recommend|list|some|any|about|what|whats|how|hows|where|when|why|who|is|are|was|were|will|would|can|could|should|do|does|did|the|a|an|me|my|our|your|here|there|it|its|of|in|at|for|to|with)\b/gi;

function cleanLocationCandidate(raw: string): string {
  const cleaned = raw
    .replace(/[?!.,;:()[\]{}"']/g, " ")
    .replace(TRAILING_FILLER_RE, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned || cleaned.length < 2 || cleaned.length > 50) return "";
  if (/^(me|my|here|there|area|city|town|location|today|now|tonight|tomorrow|week|weekend|the|a|an|stay|stays|hotel|hotels|hostel|hostels|resort|resorts|room|rooms|place|places)$/i.test(cleaned)) {
    return "";
  }
  return cleaned;
}

function extractLocation(message: string): string {
  const patterns = [
    /\b(?:in|at|for|near|around|of)\s+([A-Za-z][A-Za-z\s-]{1,40})(?:[?.!,]|$)/i,
    /\b([A-Za-z][A-Za-z\s-]{1,25})\s+(?:weather|temperature|forecast|hotels?|hostels?|resorts?|accommodations?|accomodations?)\b/i,
  ];

  for (const pat of patterns) {
    const match = message.match(pat);
    if (match && match[1]) {
      const candidate = cleanLocationCandidate(match[1]);
      if (candidate) return candidate;
    }
  }
  return "";
}

function isLikelyBareCityReply(message: string): boolean {
  const cleaned = message.replace(/[?!.,]/g, "").trim();
  if (!cleaned || cleaned.length < 2 || cleaned.length > 35) return false;
  if (cleaned.split(/\s+/).length > 3) return false;
  if (/^(hi|hello|hey|ok|okay|yes|no|thanks|thank you|bye|good|great|cool|sure|please|help)$/i.test(cleaned)) {
    return false;
  }
  return /^[A-Za-z][A-Za-z\s-]+$/.test(cleaned);
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[(.*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .trim();
}

async function reverseGeocode(coords: ClientCoords): Promise<string> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(
      coords.latitude
    )}&lon=${encodeURIComponent(coords.longitude)}&zoom=10`;
    const res = await fetch(url, {
      headers: { "User-Agent": "ElisaAI-App/1.0" },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return "";
    const data: any = await res.json();
    const addr = data?.address || {};
    return [addr.city || addr.town || addr.village || addr.county, addr.state, addr.country]
      .filter(Boolean)
      .join(", ");
  } catch {
    return "";
  }
}

async function fetchWeatherText(locationName: string, coords?: ClientCoords): Promise<string | null> {
  try {
    let lat: number;
    let lon: number;
    let resolvedLabel = locationName;

    if (locationName) {
      const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        locationName
      )}&count=1&format=json`;
      const geoRes = await fetch(geoUrl, { signal: AbortSignal.timeout(4500) });
      if (!geoRes.ok) return null;
      const geoData: any = await geoRes.json();
      const first = geoData?.results?.[0];
      if (!first) return null;
      lat = first.latitude;
      lon = first.longitude;
      resolvedLabel = [first.name, first.admin1, first.country].filter(Boolean).join(", ");
    } else if (coords) {
      lat = coords.latitude;
      lon = coords.longitude;
      resolvedLabel = (await reverseGeocode(coords)) || "your current location";
    } else {
      return null;
    }

    const wxUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation&timezone=auto`;
    const wxRes = await fetch(wxUrl, { signal: AbortSignal.timeout(4500) });
    if (!wxRes.ok) return null;
    const wx: any = await wxRes.json();
    const current = wx?.current;
    if (!current) return null;

    const condition = WMO_WEATHER_CODES[current.weather_code] || "Mixed conditions";
    const lines = [
      `[LIVE WEATHER DATA — ${resolvedLabel}]`,
      `Current time (local): ${current.time || "now"}`,
      `Condition: ${condition}`,
      `Temperature: ${current.temperature_2m}°C (feels like ${current.apparent_temperature}°C)`,
      `Humidity: ${current.relative_humidity_2m}%`,
      `Wind speed: ${current.wind_speed_10m} km/h`,
    ];

    if (typeof current.precipitation === "number" && current.precipitation > 0) {
      lines.push(`Current precipitation: ${current.precipitation} mm`);
    }

    return lines.join("\n");
  } catch {
    return null;
  }
}

async function fetchNewsText(queryText?: string): Promise<string | null> {
  try {
    const cleanTopic = (queryText || "")
      .replace(NEWS_QUERY_RE, "")
      .replace(/\b(what|are|is|the|today|todays|today's|in|of|me|tell|give|about|top|latest|please|pls|plz|on|from)\b/gi, " ")
      .replace(/[?!.,]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    const url =
      cleanTopic.length >= 3
        ? `https://news.google.com/rss/search?q=${encodeURIComponent(cleanTopic)}&hl=en-IN&gl=IN&ceid=IN:en`
        : "https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en";

    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const xml = await res.text();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 6);
    if (items.length === 0) return null;

    const lines = [
      cleanTopic.length >= 3
        ? `[LIVE NEWS HEADLINES — Topic: ${cleanTopic}]`
        : "[LIVE NEWS HEADLINES — Top Current News]",
    ];

    for (const match of items) {
      const itemXml = match[1];
      const titleMatch = itemXml.match(/<title>([\s\S]*?)<\/title>/);
      const dateMatch = itemXml.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
      if (titleMatch) {
        const title = decodeXmlEntities(titleMatch[1]);
        const pubDate = dateMatch ? decodeXmlEntities(dateMatch[1]) : "";
        lines.push(`- ${title}${pubDate ? ` (${pubDate})` : ""}`);
      }
    }

    return lines.length > 1 ? lines.join("\n") : null;
  } catch {
    return null;
  }
}

async function fetchAccommodationsText(
  message: string,
  locationName: string,
  coords?: ClientCoords
): Promise<string | null> {
  try {
    let targetLocation = locationName;
    if (!targetLocation && coords) {
      targetLocation = await reverseGeocode(coords);
    }
    if (!targetLocation) return null;

    let kind = "hotel";
    if (/\bhostel/i.test(message)) kind = "hostel";
    else if (/\bresort/i.test(message)) kind = "resort";
    else if (/\bguest\s?house|homestay|lodge/i.test(message)) kind = "guest house";
    else if (/\bapartment|pg|room/i.test(message)) kind = "accommodation";

    const query = `${kind} ${targetLocation}`;
    const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&extratags=1&limit=10&q=${encodeURIComponent(
      query
    )}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "ElisaAI-App/1.0" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const raw: any[] = await res.json();
    if (!Array.isArray(raw) || raw.length === 0) return null;

    const validTypes = new Set([
      "hotel",
      "motel",
      "hostel",
      "guest_house",
      "apartment",
      "chalet",
      "resort",
      "camp_site",
    ]);

    const stays = raw.filter(
      (p) => p && p.name && (p.class === "tourism" || validTypes.has(p.type))
    );
    const chosen = (stays.length > 0 ? stays : raw.filter((p) => p?.name)).slice(0, 6);
    if (chosen.length === 0) return null;

    const lines = [`[LIVE ACCOMMODATION DATA — ${kind} options in ${targetLocation}]`];
    for (const p of chosen) {
      const addr = p.address || {};
      const area = [addr.suburb || addr.neighbourhood || addr.road, addr.city || addr.town || addr.state]
        .filter(Boolean)
        .join(", ");
      const stars = p.extratags?.stars ? `${p.extratags.stars}-star ` : "";
      const typeLabel = typeof p.type === "string" ? p.type.replace(/_/g, " ") : "stay";
      const extras: string[] = [];
      if (p.extratags?.phone || p.extratags?.["contact:phone"]) {
        extras.push(`Phone: ${p.extratags.phone || p.extratags["contact:phone"]}`);
      }
      if (p.extratags?.website || p.extratags?.["contact:website"]) {
        extras.push(`Web: ${p.extratags.website || p.extratags["contact:website"]}`);
      }
      lines.push(
        `- ${p.name} (${stars}${typeLabel})${area ? ` — ${area}` : ""}${
          extras.length ? ` | ${extras.join(", ")}` : ""
        }`
      );
    }

    lines.push(
      "Note: Live room pricing/vacancy changes frequently; share these real locations clearly and remind the user to confirm current rates before booking."
    );
    return lines.join("\n");
  } catch {
    return null;
  }
}

const CURRENT_INFO_RE = /\b(latest|current|currently|recent|recently|today'?s|who\s+won|winner\s+of|score|standings|prime\s+minister|president\s+of|ceo\s+of|price\s+of|gold\s+rate|silver\s+rate|exchange\s+rate|usd\s+to\s+inr|release\s+date|2025|2026|ipl|world\s+cup|olympics|election)\b/i;
const PURE_CODE_RE = /\b(python|javascript|typescript|java|c\+\+|html|css|php|sql|react|node\.?js|debug|syntax\s+error|compile|algorithm|function|class|loop|array)\b|```/i;

async function fetchCurrentWebContext(message: string): Promise<string | null> {
  try {
    const cleanQuery = message
      .replace(/[?!.,]/g, " ")
      .replace(/\b(please|pls|plz|tell\s+me|can\s+you|give\s+me|what\s+is|who\s+is|explain)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (cleanQuery.length < 4 || cleanQuery.length > 140) return null;

    const tasks: Array<Promise<string | null>> = [];

    // 1. Live news/web headlines matching the query
    tasks.push(
      (async () => {
        try {
          const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(cleanQuery)}&hl=en-IN&gl=IN&ceid=IN:en`;
          const res = await fetch(rssUrl, { signal: AbortSignal.timeout(4500) });
          if (!res.ok) return null;
          const xml = await res.text();
          const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 5);
          if (items.length === 0) return null;
          const lines = [`[LIVE CURRENT WEB CONTEXT — Query: ${cleanQuery}]`];
          for (const match of items) {
            const titleMatch = match[1].match(/<title>([\s\S]*?)<\/title>/);
            const dateMatch = match[1].match(/<pubDate>([\s\S]*?)<\/pubDate>/);
            if (titleMatch) {
              const title = decodeXmlEntities(titleMatch[1]);
              const pubDate = dateMatch ? decodeXmlEntities(dateMatch[1]) : "";
              lines.push(`- ${title}${pubDate ? ` (${pubDate})` : ""}`);
            }
          }
          return lines.length > 1 ? lines.join("\n") : null;
        } catch {
          return null;
        }
      })()
    );

    // 2. Concise Wikipedia factual summary if there is a clear entity/topic
    tasks.push(
      (async () => {
        try {
          const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
            cleanQuery
          )}&utf8=&format=json&srlimit=1`;
          const sRes = await fetch(searchUrl, {
            headers: { "User-Agent": "ElisaAI-App/1.0" },
            signal: AbortSignal.timeout(3500),
          });
          if (!sRes.ok) return null;
          const sData: any = await sRes.json();
          const topTitle = sData?.query?.search?.[0]?.title;
          if (!topTitle) return null;

          const sumUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
            topTitle.replace(/\s+/g, "_")
          )}`;
          const sumRes = await fetch(sumUrl, {
            headers: { "User-Agent": "ElisaAI-App/1.0" },
            signal: AbortSignal.timeout(3500),
          });
          if (!sumRes.ok) return null;
          const sumData: any = await sumRes.json();
          if (!sumData?.extract) return null;
          return `[WIKIPEDIA SUMMARY — ${sumData.title}]\n${sumData.extract.slice(0, 700)}`;
        } catch {
          return null;
        }
      })()
    );

    const results = (await Promise.all(tasks)).filter((x): x is string => Boolean(x));
    return results.length > 0 ? results.join("\n\n") : null;
  } catch {
    return null;
  }
}

export async function gatherLiveContext(
  message: string,
  history: Array<{ role: string; content: string }>,
  clientCoords?: ClientCoords,
  defaultCity?: string
): Promise<LiveContextResult> {
  const validCoords =
    clientCoords &&
    typeof clientCoords.latitude === "number" &&
    typeof clientCoords.longitude === "number" &&
    Number.isFinite(clientCoords.latitude) &&
    Number.isFinite(clientCoords.longitude)
      ? clientCoords
      : undefined;

  const fallbackCity = typeof defaultCity === "string" ? defaultCity.trim() : "";

  let wantsWeather = WEATHER_QUERY_RE.test(message);
  let wantsNews = NEWS_QUERY_RE.test(message);
  let wantsAccommodation = ACCOMMODATION_QUERY_RE.test(message);
  let location = extractLocation(message);

  // Handle follow-up replies where Elisa asked "Which city?" and user typed just a city name
  if (!wantsWeather && !wantsNews && !wantsAccommodation && isLikelyBareCityReply(message)) {
    const prevAssistant = [...history].reverse().find((m) => m.role === "assistant")?.content || "";
    const prevUser = [...history].reverse().find((m) => m.role === "user")?.content || "";
    if (/which\s+city|what\s+city|share\s+your\s+city|location/i.test(prevAssistant)) {
      if (WEATHER_QUERY_RE.test(prevUser)) {
        wantsWeather = true;
        location = message.replace(/[?!.,]/g, "").trim();
      } else if (ACCOMMODATION_QUERY_RE.test(prevUser)) {
        wantsAccommodation = true;
        location = message.replace(/[?!.,]/g, "").trim();
      }
    }
  }

  const effectiveLocation = location || (!validCoords ? fallbackCity : "");

  const tasks: Array<Promise<string | null>> = [];
  let needsCityFor: "weather" | "accommodation" | undefined;

  if (wantsWeather) {
    if (effectiveLocation || validCoords) {
      tasks.push(fetchWeatherText(effectiveLocation, validCoords));
    } else {
      needsCityFor = "weather";
    }
  }

  if (wantsNews) {
    tasks.push(fetchNewsText(message));
  }

  if (wantsAccommodation) {
    if (effectiveLocation || validCoords) {
      tasks.push(fetchAccommodationsText(message, effectiveLocation, validCoords));
    } else {
      needsCityFor = needsCityFor || "accommodation";
    }
  }

  // General current-affairs / recent-fact search fallback when not weather/news/accommodation/code
  if (
    !wantsWeather &&
    !wantsNews &&
    !wantsAccommodation &&
    CURRENT_INFO_RE.test(message) &&
    !PURE_CODE_RE.test(message)
  ) {
    tasks.push(fetchCurrentWebContext(message));
  }

  if (tasks.length === 0) {
    return { contextText: "", needsCityFor };
  }

  const results = (await Promise.all(tasks)).filter((item): item is string => Boolean(item));
  return {
    contextText: results.join("\n\n"),
    needsCityFor,
  };
}
