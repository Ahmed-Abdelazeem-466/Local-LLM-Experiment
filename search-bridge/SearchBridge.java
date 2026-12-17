package local.ahmed.lookup;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import java.util.regex.*;
import org.json.*;

/**
 * Local loopback web search bridge (127.0.0.1:8086).
 * Uses Tavily Search API (Google-indexed web, Reddit, docs, news) when
 * /data/local/tmp/v70ai/tavily.key is present on device (never committed to Git),
 * with automatic fallback to key-free Bing News RSS + Google News RSS + Hacker News + Wikipedia.
 */
public final class SearchBridge {
  static final String ORIGIN = "http://127.0.0.1:8080";
  static final int PORT = 8086;
  static final String KEY_FILE = "/data/local/tmp/v70ai/tavily.key";
  static final Pattern ITEM_RE = Pattern.compile("<item>([\\s\\S]*?)</item>", Pattern.CASE_INSENSITIVE);
  static final Pattern TAG_RE = Pattern.compile("<[^>]+>");

  static String readTavilyKey() {
    String env = System.getenv("TAVILY_API_KEY");
    if (env != null && env.trim().startsWith("tvly-")) return env.trim();
    File f = new File(KEY_FILE);
    if (!f.isFile()) return "";
    try (BufferedReader br = new BufferedReader(new InputStreamReader(new FileInputStream(f), StandardCharsets.UTF_8))) {
      String line = br.readLine();
      return line == null ? "" : line.trim();
    } catch (IOException e) {
      return "";
    }
  }

  static String line(InputStream in) throws IOException {
    ByteArrayOutputStream o = new ByteArrayOutputStream();
    for (int i = 0; i < 4096; i++) {
      int b = in.read();
      if (b < 0) throw new EOFException();
      if (b == 10) return o.toString("US-ASCII").trim();
      if (b != 13) o.write(b);
    }
    throw new IOException("header too long");
  }

  static byte[] body(InputStream in, int max) throws IOException {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    byte[] b = new byte[4096];
    for (int n; (n = in.read(b)) >= 0; ) {
      if (out.size() + n > max) break;
      out.write(b, 0, n);
    }
    return out.toByteArray();
  }

  static void send(OutputStream o, int code, String data) throws IOException {
    byte[] b = data.getBytes(StandardCharsets.UTF_8);
    String hdr = "HTTP/1.1 " + code + " Result\r\nConnection: close\r\nCache-Control: no-store\r\n"
        + "Access-Control-Allow-Origin: " + ORIGIN + "\r\nVary: Origin\r\n"
        + "Access-Control-Allow-Headers: Content-Type\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
        + "Content-Type: application/json; charset=utf-8\r\nContent-Length: " + b.length + "\r\n\r\n";
    o.write(hdr.getBytes(StandardCharsets.US_ASCII));
    o.write(b);
    o.flush();
  }

  static String clip(String s, int n) {
    if (s == null) return "";
    return s.length() <= n ? s : s.substring(0, n);
  }

  static String cleanText(String raw, int max) {
    if (raw == null) return "";
    String s = raw.replace("<![CDATA[", "").replace("]]>", "");
    s = TAG_RE.matcher(s).replaceAll(" ");
    s = s.replace("&amp;", "&").replace("&quot;", "\"").replace("&#39;", "'")
         .replace("&apos;", "'").replace("&lt;", "<").replace("&gt;", ">")
         .replace("&nbsp;", " ");
    s = s.replaceAll("[\\x00-\\x1F\\x7F]+", " ").replaceAll("\\s+", " ").trim();
    return clip(s, max);
  }

  static String xmlTag(String block, String tag) {
    Matcher m = Pattern.compile("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">", Pattern.CASE_INSENSITIVE).matcher(block);
    return m.find() ? m.group(1) : "";
  }

  static String unwrapBingUrl(String link) {
    if (link == null) return "";
    String s = link.replace("&amp;", "&").trim();
    int idx = s.indexOf("url=");
    if (idx >= 0) {
      String rest = s.substring(idx + 4);
      int amp = rest.indexOf('&');
      if (amp >= 0) rest = rest.substring(0, amp);
      try {
        String decoded = URLDecoder.decode(rest, "UTF-8");
        if (decoded.startsWith("https://")) return decoded;
        if (decoded.startsWith("http://")) return "https://" + decoded.substring(7);
      } catch (Exception ignored) {}
    }
    return s.startsWith("https://") ? s : "";
  }

  static String domainOf(String url) {
    try {
      String host = new URL(url).getHost().toLowerCase(Locale.ROOT);
      return host.startsWith("www.") ? host.substring(4) : host;
    } catch (Exception e) {
      return "web";
    }
  }

  static String sourceLabelForDomain(String dom) {
    if (dom.contains("reddit.com")) return "Reddit";
    if (dom.contains("github.com")) return "GitHub";
    if (dom.contains("wikipedia.org")) return "Wikipedia";
    if (dom.contains("stackoverflow.com") || dom.contains("stackexchange.com")) return "StackExchange";
    if (dom.contains("youtube.com")) return "YouTube";
    return "Web";
  }

  static class TavilyResponse {
    final String answer;
    final List<JSONObject> items;
    TavilyResponse(String answer, List<JSONObject> items) {
      this.answer = answer;
      this.items = items;
    }
  }

  static TavilyResponse searchTavily(String q, String apiKey, boolean redditOnly) {
    List<JSONObject> out = new ArrayList<>();
    String synthAnswer = "";
    if (apiKey == null || apiKey.length() < 12) return new TavilyResponse("", out);
    HttpURLConnection c = null;
    try {
      c = (HttpURLConnection) new URL("https://api.tavily.com/search").openConnection();
      c.setInstanceFollowRedirects(false);
      c.setUseCaches(false);
      c.setConnectTimeout(5000);
      c.setReadTimeout(8000);
      c.setRequestMethod("POST");
      c.setDoOutput(true);
      c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
      c.setRequestProperty("Authorization", "Bearer " + apiKey);
      c.setRequestProperty("User-Agent", "LocalAssistant/1.0");
      String cleanQ = redditOnly ? q.replaceAll("(?i)\\b(?:on\\s+)?reddit\\b", "").replaceAll("\\s+", " ").trim() : q;
      if (cleanQ.isEmpty()) cleanQ = q;
      JSONObject payload = new JSONObject()
          .put("query", cleanQ)
          .put("search_depth", "basic")
          .put("max_results", 5)
          .put("include_answer", true);
      if (redditOnly) {
        payload.put("include_domains", new JSONArray().put("reddit.com"));
      }
      try (OutputStream w = c.getOutputStream()) {
        w.write(payload.toString().getBytes(StandardCharsets.UTF_8));
      }
      if (c.getResponseCode() != 200) return new TavilyResponse("", out);
      try (InputStream in = c.getInputStream()) {
        JSONObject res = new JSONObject(new String(body(in, 240000), StandardCharsets.UTF_8));
        synthAnswer = cleanText(res.optString("answer", ""), 420);
        JSONArray rows = res.optJSONArray("results");
        if (rows == null) return new TavilyResponse(synthAnswer, out);
        for (int i = 0; i < rows.length() && out.size() < 4; i++) {
          JSONObject r = rows.optJSONObject(i);
          if (r == null) continue;
          String url = r.optString("url", "").trim();
          if (url.startsWith("http://")) url = "https://" + url.substring(7);
          if (!url.startsWith("https://")) continue;
          String title = cleanText(r.optString("title", ""), 140);
          String content = cleanText(r.optString("content", ""), 320);
          if (title.isEmpty() || content.isEmpty()) continue;
          String dom = domainOf(url);
          out.add(new JSONObject()
              .put("title", title)
              .put("url", clip(url, 1500))
              .put("content", content)
              .put("source", sourceLabelForDomain(dom))
              .put("domain", dom));
        }
      }
    } catch (Exception ignored) {
    } finally {
      if (c != null) c.disconnect();
    }
    return new TavilyResponse(synthAnswer, out);
  }

  static String fetchUrl(String urlStr, int maxBytes) throws IOException {
    HttpURLConnection c = (HttpURLConnection) new URL(urlStr).openConnection();
    try {
      c.setInstanceFollowRedirects(true);
      c.setUseCaches(false);
      c.setConnectTimeout(4500);
      c.setReadTimeout(6500);
      c.setRequestMethod("GET");
      c.setRequestProperty("User-Agent", "LocalAssistant/1.0");
      c.setRequestProperty("Accept", "*/*");
      if (c.getResponseCode() != 200) return null;
      try (InputStream in = c.getInputStream()) {
        return new String(body(in, maxBytes), StandardCharsets.UTF_8);
      }
    } finally {
      c.disconnect();
    }
  }

  static List<JSONObject> searchBingNews(String q) {
    List<JSONObject> out = new ArrayList<>();
    try {
      String enc = URLEncoder.encode(q, "UTF-8");
      String xml = fetchUrl("https://www.bing.com/news/search?format=rss&mkt=en-US&q=" + enc, 180000);
      if (xml == null) return out;
      Matcher m = ITEM_RE.matcher(xml);
      while (m.find() && out.size() < 3) {
        String item = m.group(1);
        String title = cleanText(xmlTag(item, "title"), 150);
        String url = unwrapBingUrl(xmlTag(item, "link"));
        String desc = cleanText(xmlTag(item, "description"), 500);
        if (title.isEmpty() || url.isEmpty() || desc.isEmpty()) continue;
        out.add(new JSONObject()
            .put("title", title)
            .put("url", clip(url, 1500))
            .put("content", desc)
            .put("source", "Web News")
            .put("domain", domainOf(url)));
      }
    } catch (Exception ignored) {}
    return out;
  }

  static List<JSONObject> searchGoogleNews(String q) {
    List<JSONObject> out = new ArrayList<>();
    try {
      String enc = URLEncoder.encode(q, "UTF-8");
      String xml = fetchUrl("https://news.google.com/rss/search?hl=en-US&gl=US&ceid=US:en&q=" + enc, 180000);
      if (xml == null) return out;
      Matcher m = ITEM_RE.matcher(xml);
      while (m.find() && out.size() < 3) {
        String item = m.group(1);
        String title = cleanText(xmlTag(item, "title"), 150);
        String url = cleanText(xmlTag(item, "link"), 1500);
        String pub = cleanText(xmlTag(item, "source"), 60);
        String date = cleanText(xmlTag(item, "pubDate"), 40);
        if (title.isEmpty() || !url.startsWith("https://")) continue;
        String content = title + (pub.isEmpty() ? "" : " — " + pub) + (date.isEmpty() ? "" : " (" + date + ")");
        out.add(new JSONObject()
            .put("title", title)
            .put("url", url)
            .put("content", clip(content, 400))
            .put("source", pub.isEmpty() ? "Google News" : pub)
            .put("domain", pub.isEmpty() ? "news.google.com" : pub));
      }
    } catch (Exception ignored) {}
    return out;
  }

  static List<JSONObject> searchWikipedia(String q) {
    List<JSONObject> out = new ArrayList<>();
    try {
      String enc = URLEncoder.encode(q, "UTF-8");
      String raw = fetchUrl(
          "https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=" + enc
              + "&gsrnamespace=0&gsrlimit=2&prop=extracts%7Cinfo&exintro=1&explaintext=1&inprop=url&format=json&formatversion=2",
          140000);
      if (raw == null) return out;
      JSONObject query = new JSONObject(raw).optJSONObject("query");
      if (query == null) return out;
      JSONArray pages = query.optJSONArray("pages");
      if (pages == null) return out;
      for (int i = 0; i < pages.length() && out.size() < 2; i++) {
        JSONObject p = pages.optJSONObject(i);
        if (p == null) continue;
        String title = cleanText(p.optString("title", ""), 150);
        String extract = cleanText(p.optString("extract", ""), 650);
        String url = p.optString("fullurl", "");
        if (title.isEmpty() || extract.isEmpty() || !url.startsWith("https://")) continue;
        out.add(new JSONObject()
            .put("title", title)
            .put("url", clip(url, 1500))
            .put("content", extract)
            .put("source", "Wikipedia")
            .put("domain", domainOf(url)));
      }
    } catch (Exception ignored) {}
    return out;
  }

  static List<JSONObject> searchHackerNews(String q) {
    List<JSONObject> out = new ArrayList<>();
    try {
      String enc = URLEncoder.encode(q, "UTF-8");
      String raw = fetchUrl("https://hn.algolia.com/api/v1/search?tags=story&hitsPerPage=3&query=" + enc, 90000);
      if (raw == null) return out;
      JSONArray hits = new JSONObject(raw).optJSONArray("hits");
      if (hits == null) return out;
      for (int i = 0; i < hits.length() && out.size() < 2; i++) {
        JSONObject h = hits.optJSONObject(i);
        if (h == null) continue;
        String title = cleanText(h.optString("title", ""), 150);
        String url = h.optString("url", "");
        if (!url.startsWith("https://")) {
          String id = h.optString("objectID", "");
          if (!id.isEmpty()) url = "https://news.ycombinator.com/item?id=" + id;
        }
        String text = cleanText(h.optString("story_text", ""), 400);
        int pts = h.optInt("points", 0);
        int comments = h.optInt("num_comments", 0);
        String content = text.isEmpty()
            ? (title + " (Hacker News discussion: " + pts + " points, " + comments + " comments)")
            : text;
        if (title.isEmpty() || !url.startsWith("https://")) continue;
        out.add(new JSONObject()
            .put("title", title)
            .put("url", clip(url, 1500))
            .put("content", content)
            .put("source", "Community")
            .put("domain", domainOf(url)));
      }
    } catch (Exception ignored) {}
    return out;
  }

  static final ExecutorService FETCH_POOL = Executors.newFixedThreadPool(4);

  static JSONObject multiSourceSearch(String q) throws JSONException {
    String tavilyKey = readTavilyKey();
    if (!tavilyKey.isEmpty()) {
      boolean wantsReddit = q.toLowerCase(Locale.ROOT).matches(".*(\\breddit\\b|\\br/[a-z0-9_]+).*");
      List<JSONObject> tavily = new ArrayList<>();
      String answer = "";
      if (wantsReddit) {
        TavilyResponse tr = searchTavily(q, tavilyKey, true);
        answer = tr.answer;
        tavily.addAll(tr.items);
      }
      if (tavily.size() < 4) {
        TavilyResponse tr = searchTavily(q, tavilyKey, false);
        if (answer.isEmpty()) answer = tr.answer;
        tavily.addAll(tr.items);
      }
      if (!tavily.isEmpty()) {
        JSONArray arr = new JSONArray();
        Set<String> seen = new HashSet<>();
        for (JSONObject item : tavily) {
          String u = item.optString("url", "");
          if (u.startsWith("https://") && seen.add(u)) arr.put(item);
          if (arr.length() >= 4) break;
        }
        if (arr.length() > 0) {
          return new JSONObject().put("answer", answer).put("results", arr);
        }
      }
    }
    Future<List<JSONObject>> fNews = FETCH_POOL.submit(() -> searchBingNews(q));
    Future<List<JSONObject>> fGNews = FETCH_POOL.submit(() -> searchGoogleNews(q));
    Future<List<JSONObject>> fWiki = FETCH_POOL.submit(() -> searchWikipedia(q));
    Future<List<JSONObject>> fHn = FETCH_POOL.submit(() -> searchHackerNews(q));
    List<JSONObject> merged = new ArrayList<>();
    List<JSONObject> news = getQuiet(fNews);
    List<JSONObject> gnews = getQuiet(fGNews);
    List<JSONObject> wiki = getQuiet(fWiki);
    List<JSONObject> hn = getQuiet(fHn);
    for (int i = 0; i < 3; i++) {
      if (i < news.size()) merged.add(news.get(i));
      if (i < gnews.size()) merged.add(gnews.get(i));
      if (i < wiki.size()) merged.add(wiki.get(i));
      if (i < hn.size()) merged.add(hn.get(i));
    }
    JSONArray safe = new JSONArray();
    Set<String> seenUrls = new HashSet<>();
    for (JSONObject item : merged) {
      String u = item.optString("url", "");
      if (!u.startsWith("https://") || !seenUrls.add(u)) continue;
      safe.put(item);
      if (safe.length() >= 4) break;
    }
    return new JSONObject().put("answer", "").put("results", safe);
  }

  static List<JSONObject> getQuiet(Future<List<JSONObject>> f) {
    try {
      return f.get(7500, TimeUnit.MILLISECONDS);
    } catch (Exception e) {
      f.cancel(true);
      return Collections.emptyList();
    }
  }

  static void serve(Socket socket) {
    try (Socket s = socket) {
      s.setSoTimeout(10000);
      InputStream in = new BufferedInputStream(s.getInputStream());
      OutputStream o = s.getOutputStream();
      String[] request = line(in).split(" ");
      if (request.length != 3) return;
      Map<String, String> h = new HashMap<>();
      for (int i = 0; i < 40; i++) {
        String v = line(in);
        if (v.isEmpty()) break;
        int k = v.indexOf(':');
        if (k <= 0 || i == 39) return;
        h.put(v.substring(0, k).toLowerCase(Locale.ROOT), v.substring(k + 1).trim());
      }
      if (request[0].equals("GET") && request[1].equals("/health")) {
        boolean hasTavily = !readTavilyKey().isEmpty();
        send(o, 200, "{\"ok\":true,\"mode\":\"" + (hasTavily ? "tavily-web" : "multi-source-open-web") + "\",\"tavilyConfigured\":" + hasTavily + "}");
        return;
      }
      if (!ORIGIN.equals(h.get("origin")) || !request[1].equals("/search")) {
        send(o, 403, "{}");
        return;
      }
      if (request[0].equals("OPTIONS")) {
        send(o, 204, "");
        return;
      }
      if (!request[0].equals("POST") || !h.getOrDefault("content-type", "").startsWith("application/json")) {
        send(o, 415, "{}");
        return;
      }
      int length = Integer.parseInt(h.getOrDefault("content-length", "0"));
      if (length < 2 || length > 4096) {
        send(o, 413, "{}");
        return;
      }
      byte[] buf = new byte[length];
      new DataInputStream(in).readFully(buf);
      JSONObject j = new JSONObject(new String(buf, StandardCharsets.UTF_8));
      String q = j.optString("query", "").trim();
      if (q.isEmpty() || q.length() > 240) {
        send(o, 400, "{\"error\":\"Query must be 1 to 240 characters.\"}");
        return;
      }
      JSONObject searchOut = multiSourceSearch(q);
      send(o, 200, searchOut.toString());
    } catch (Exception ignored) {}
  }

  public static void main(String[] args) throws Exception {
    ThreadPoolExecutor ex = new ThreadPoolExecutor(2, 4, 30, TimeUnit.SECONDS, new ArrayBlockingQueue<>(6));
    try (ServerSocket server = new ServerSocket(PORT, 8, InetAddress.getByName("127.0.0.1"))) {
      while (true) {
        Socket client = server.accept();
        try {
          ex.execute(() -> serve(client));
        } catch (RejectedExecutionException busy) {
          client.close();
        }
      }
    }
  }
}
