"""Builds wonderperk's app site from apps.json.

  index.html              every app as a card
  <id>/index.html         an app's page: join the test and install (testing),
                          or a Google Play button (live)
  <id>/privacy/index.html the app's privacy policy (from privacy/<id>.html)
  <id>/<slug>/            extra pages for apps with accounts, each optional:
                          "terms", "delete_account", "child_safety" (see
                          EXTRA_PAGES), e.g. "terms": "terms/<id>.html"

Add an app: put its icon in <id>/icon.png, its privacy text in
privacy/<id>.html, an entry in apps.json, then run `python build.py` and
push. When an app goes public, change its "status" to "live" and rebuild.

Served by GitHub Pages at https://victor-folorunso.github.io/apps/
"""

import html
import json
import re
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).parent
SITE = "https://victor-folorunso.github.io/apps/"

# The pages share the portfolio's look: /theme.css and /pages.css come from the
# victor-folorunso.github.io repo (same site, so the same domain). LEGACY keeps
# the class names the tester steps were tuned on (.button, .short, .step...).
LEGACY = """
h2 { font-size:1.1rem; margin:28px 0 8px; color:var(--ink-accent, var(--accent)); }
.button { display:block; text-align:center; padding:15px; margin-top:12px; border-radius:14px;
          background:var(--accent); color:#1a0f07; font-weight:700; font-size:1.05rem; text-decoration:none; }
.button.secondary { background:transparent; color:var(--text); border:1px solid var(--line); }
.short { background:var(--panel); border:1px solid var(--line); border-radius:12px; padding:16px 20px; margin:16px 0; }
.step { background:var(--panel); border:1px solid var(--line); border-radius:16px; padding:20px; margin:16px 0; }
.step .n { font-weight:700; color:var(--ink-accent, var(--accent)); }
.badge { display:inline-block; font-size:.75rem; padding:2px 8px; border-radius:99px; border:1px solid var(--line); color:var(--dim); margin-left:6px; vertical-align:middle; }
"""

REVEAL = """<script>
(function () {
  var els = document.querySelectorAll(".rv");
  if (!("IntersectionObserver" in window)) { els.forEach(function (e) { e.classList.add("in"); }); return; }
  var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }); }, { rootMargin: "0px 0px -8% 0px" });
  els.forEach(function (e) { io.observe(e); });
})();
</script>"""


ORIGIN = "https://victor-folorunso.github.io"


PORTFOLIO = ORIGIN + "/"
VICTOR = {"@id": PORTFOLIO + "#victor"}
STUDIO = {"@type": "Organization", "@id": SITE + "#wonderperk", "name": "wonderperk", "url": SITE,
          "founder": {"@type": "Person", "@id": PORTFOLIO + "#victor", "name": "Folorunso Victor Wonderful", "url": PORTFOLIO}}


def crumbs(path, *names):
    """Breadcrumb trail for search results: Victor > Apps > <app> > <page>."""
    items = [("Victor Folorunso", PORTFOLIO), ("Apps", SITE)]
    parts = [p for p in path.split("/") if p]
    for i, n in enumerate(names):
        items.append((n, SITE + "/".join(parts[:i + 1]) + "/"))
    return {"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "name": n, "item": u} for i, (n, u) in enumerate(items)]}


def ld_tag(ld, path):
    """Structured data (schema.org JSON-LD): tells search engines what the page is about."""
    graph = list(ld or [])
    if not any(g.get("@type") == "BreadcrumbList" for g in graph):
        graph.append(crumbs(path))
    return ('<script type="application/ld+json">\n'
            + json.dumps({"@context": "https://schema.org", "@graph": graph}, indent=1, ensure_ascii=False).replace("</", "<\\/")
            + "\n</script>")


def blurb(text, limit=158):
    """A search-result description: the first sentences of the about text, cut at a word."""
    text = " ".join(text.split())
    if len(text) <= limit:
        return text
    end = text[:limit].rfind(". ")
    if end >= 70:
        return text[:end + 1]
    cut = text[:limit].rsplit(" ", 1)[0].rstrip(",;:")
    return cut + "..."


APP_CATEGORY = {"contactsync": "SocialNetworkingApplication"}


def app_ld(app, m):
    """What the app is, for Google: a free mobile app or game, on which stores, by whom."""
    play = f"https://play.google.com/store/apps/details?id={app['package']}"
    stores = ([play] if app["status"] == "live" else []) + ([app["app_store"]] if app.get("app_store") else [])
    if app.get("browser_url"):
        stores.append(app["browser_url"])
    systems = ["Android"] + (["iOS"] if app.get("app_store") else [])
    game = "game" in app.get("about", "").lower()
    d = {"@type": ["MobileApplication", "VideoGame"] if game else "MobileApplication",
         "@id": SITE + app["id"] + "/#app", "name": app["name"], "url": SITE + app["id"] + "/",
         "description": " ".join(app.get("about", app["tagline"]).split()),
         "image": ORIGIN + "/apps/" + app["id"] + "/icon.png",
         "applicationCategory": "GameApplication" if game else APP_CATEGORY.get(app["id"], "UtilitiesApplication"),
         "operatingSystem": ", ".join(systems),
         "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
         "author": VICTOR, "publisher": {"@id": STUDIO["@id"]}}
    if app.get("store_name"):  # the longer name on the stores
        d["alternateName"] = app["store_name"]
    if game:
        d["gamePlatform"] = systems
    if stores:
        d["installUrl"] = stores[0]
        d["sameAs"] = stores
    if m["shots"]:
        d["screenshot"] = [ORIGIN + "/apps/" + app["id"] + "/" + s["src"] for s in m["shots"][:4]]
    return d


def share_tags(title, description, path, image):
    """Link preview (WhatsApp, LinkedIn, X, email): a wide banner when there is
    one, else the app icon as a small square card."""
    url = f"{SITE}{path}"
    img = image or "/images/og.jpg"
    wide = not img.endswith("icon.png")
    e = html.escape
    return (f'<link rel="canonical" href="{url}">\n'
            f'<meta property="og:type" content="website">\n<meta property="og:url" content="{url}">\n'
            f'<meta property="og:site_name" content="wonderperk">\n'
            f'<meta property="og:title" content="{e(title)}">\n<meta property="og:description" content="{e(description)}">\n'
            f'<meta property="og:image" content="{ORIGIN}{img}">\n'
            f'<meta name="twitter:card" content="{"summary_large_image" if wide else "summary"}">')


def page(title, description, body, depth, accent="#e0a36a", nav="apps", path="", image=None, ld=None):
    cur = lambda n: ' aria-current="page"' if n == nav else ""
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)}</title>
<meta name="description" content="{html.escape(description)}">
<meta name="theme-color" content="#0a0b12">
<script src="/theme.js"></script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="preload" as="style" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&display=swap" onload="this.onload=null;this.rel='stylesheet'">
<noscript><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&display=swap"></noscript>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/images/touch-icon.png">
{share_tags(title, description, path, image)}
{ld_tag(ld, path)}
<link rel="stylesheet" href="/theme.css">
<link rel="stylesheet" href="/pages.css">
<style>:root {{ --accent:{accent}; }} {LEGACY}</style>
</head>
<body class="pg">
<header class="site-bar">
  <div class="wrap">
    <a class="site-name" href="/">Victor<span class="full"> Folorunso</span></a>
    <div class="bar-end">
    <nav class="site-nav" aria-label="Site">
      <a href="/apps/"{cur("apps")}>Apps</a>
      <a href="/websites/">Websites</a>
      <a href="/blog/">Blog</a>
      <a href="/about/">About</a>
      <a class="nav-contact" href="/#contact">Contact</a>
    </nav>
    <button class="theme-btn" type="button" aria-label="Switch to light theme"><span aria-hidden="true"></span></button>
    </div>
  </div>
</header>
<main class="wrap">
{body}
</main>
<footer class="site-foot">
  <div class="wrap">
    <span><a href="/apps/">All apps</a> &middot; &copy; wonderperk</span>
    <span><a href="/">Home</a> &middot; <a href="/websites/">Websites</a> &middot; <a href="/blog/">Blog</a> &middot; <a href="/about/">About</a></span>
  </div>
</footer>
{REVEAL}
</body>
</html>
"""


# Shown only inside TikTok / Instagram / Facebook's in-app browsers, where
# people aren't signed in to Google, so "Join testers" asks for a Google
# password and the Play link may not open. Opt in per app: "inapp_tip": true.
INAPP_TIP = r"""
<div id="inapp" style="display:none;margin:0 0 18px;padding:18px;border-radius:16px;background:var(--accent);color:#fff;text-align:center">
<div style="font-size:1.15rem;font-weight:800;margin-bottom:6px">First: open this page in your browser</div>
<div style="opacity:.9">You opened it inside TikTok, Instagram or Facebook, where joining the testers
doesn&#39;t work.</div>
<a class="button" id="open-browser" href="#" data-track="open_browser"
style="background:#fff;color:var(--ink-accent, var(--accent));font-size:1.1rem;margin-top:14px">Open in browser</a>
<div style="opacity:.85;font-size:.9rem;margin-top:10px">Not working? Tap <b>&#8942;</b> or <b>&hellip;</b>
at the top right, then <b>Open in browser</b>.</div></div>
<!-- Plain fallback for everyone: the banner above relies on recognising the
     in-app browser, which can fail. Hidden only when the banner shows. -->
<div id="inapp-help" class="short" style="margin:0 0 18px">
<b>Came here from TikTok, Instagram or Facebook?</b> Open this page in your phone&#39;s browser
first, or joining won&#39;t work:
<ol style="margin:8px 0 0;padding-left:22px">
<li>Tap <b>&hellip;</b> or <b>&#8942;</b> at the <b>top right</b> of your screen</li>
<li>Tap <b>Open in browser</b></li></ol>
<div style="margin-top:10px">Can&#39;t find it? Copy this link and paste it into your browser:<br>
<b style="word-break:break-all">%LINK%</b></div>
<a class="button secondary" id="copy-link" href="#" data-track="copy_link">Copy link</a></div>
<script>
(function () {
  var btn = document.getElementById("copy-link");
  btn.addEventListener("click", function (e) {
    e.preventDefault();
    var url = location.href;
    var done = function () { btn.textContent = "Copied! Now paste it in your browser"; };
    var fallback = function () { window.prompt("Copy this link:", url); };
    try { navigator.clipboard.writeText(url).then(done, fallback); } catch (err) { fallback(); }
  });
})();
</script>
<script>
(function () {
  var ua = navigator.userAgent || "";
  if (!/musical_ly|BytedanceWebview|TikTok|Instagram|FBAN|FBAV|FB_IAB/i.test(ua)) return;
  document.getElementById("inapp").style.display = "block";
  document.getElementById("inapp-help").style.display = "none";
  // Keep where the visit came from when it moves to the real browser: the
  // ad's click id (ttclid, fbclid) can get dropped on the way, ?src= is ours.
  var q = new URLSearchParams(location.search);
  if (!q.get("src")) {
    q.set("src", q.get("ttclid") ? "tiktok_ad" : q.get("fbclid") ? "facebook_ad"
      : /Instagram/i.test(ua) ? "instagram" : /FBAN|FBAV|FB_IAB/i.test(ua) ? "facebook" : "tiktok");
    // Also covers the in-app browser's own "Open in browser" menu, which uses the current URL.
    try { history.replaceState(null, "", location.pathname + "?" + q.toString() + location.hash); } catch (e) {}
  }
  // No package: Android hands it to the person's default browser.
  var toBrowser = function (href) { return "intent://" + href.replace(/^https?:\/\//, "") + "#Intent;scheme=https;end"; };
  document.getElementById("open-browser").href = toBrowser(location.href);
  // The step buttons too: Google sign-in only works in the real browser.
  // (They come later in the page, so wait for it to load.)
  if (/android/i.test(ua)) document.addEventListener("DOMContentLoaded", function () {
    var buttons = document.querySelectorAll("a.button[data-track='join'], a.button[data-track='get']");
    for (var i = 0; i < buttons.length; i++) buttons[i].href = toBrowser(buttons[i].href);
  });
})();
</script>"""


# Between steps 1 and 2: Google needs a few minutes to add a new group member
# to the test. Opt in per app: "wait_tip": true.
WAIT_TIP = """
<div class="short" style="border-style:dashed;text-align:center">&#9203; <b>Wait about 5&ndash;10 minutes</b>
before step 2. Google takes a little while to add you to the testers. If step 2
says you&#39;re not a tester yet, wait a bit longer and try again.</div>"""


# Anonymous step counts (page opened, "Join testers", "Get <app>", "Open in
# browser") sent to the app's own backend. No cookies or personal data: only
# the step, Android/iPhone/other, which in-app browser if any, and ?src= from
# the link. Opt in per app: "track_url": "<endpoint>". Buttons carry
# data-track names; the endpoint must accept them (ContactSync: Supabase
# function `track`, table site_events).
TRACK = r"""
<script>
(function () {
  var url = "%(url)s", app = "%(app)s";
  var ua = navigator.userAgent || "";
  var platform = /android/i.test(ua) ? "android" : /iphone|ipad|ipod/i.test(ua) ? "ios" : "other";
  var browser = /musical_ly|BytedanceWebview|TikTok/i.test(ua) ? "tiktok"
    : /Instagram/i.test(ua) ? "instagram" : /FBAN|FBAV|FB_IAB/i.test(ua) ? "facebook" : "browser";
  // ?src= wins; otherwise the click IDs ad platforms add to ad links.
  var q = new URLSearchParams(location.search);
  var source = (q.get("src") || (q.get("ttclid") ? "tiktok_ad" : (q.get("gclid") || q.get("gbraid") || q.get("wbraid")) ? "google_ad"
    : q.get("fbclid") ? "facebook" : "")).slice(0, 20);
  function send(event) {
    var body = JSON.stringify({ app: app, event: event, platform: platform, browser: browser, source: source });
    try { if (navigator.sendBeacon(url, new Blob([body], { type: "text/plain" }))) return; } catch (e) {}
    fetch(url, { method: "POST", body: body, keepalive: true, headers: { "Content-Type": "text/plain" } });
  }
  send("page_view");
  // Live apps: pass the source (and an invite code) to Google Play as the
  // install referrer, which the app reads on first launch.
  var play = document.querySelector("[data-play]");
  if (play) {
    var ref = (q.get("ref") || "").toUpperCase();
    var referrer = "utm_source=" + (source || "site") + "&utm_medium=web";
    if (/^[A-HJ-KM-NP-Z2-9]{7}$/.test(ref)) {
      referrer += "&ref=" + ref;
      var box = document.getElementById("ref-box");
      if (box) { document.getElementById("ref-code").textContent = ref; box.style.display = "block"; }
    }
    play.href += "&referrer=" + encodeURIComponent(referrer);
  }
  document.addEventListener("click", function (e) {
    var el = e.target.closest && e.target.closest("[data-track]");
    if (el) send(el.getAttribute("data-track"));
  });
})();
</script>"""


# A checklist for people who've never joined a test: one big numbered card per
# step, the current one highlighted, finished ones ticked, and a live countdown
# for the wait (Google takes minutes to add a new group member). Progress is
# kept in this browser so coming back from Google Groups or Play picks up where
# they were. Opt in per app: "guided_steps": true ("after_install" sets step 4).
GUIDED_STYLE = """
.flow-head { font-size:1.35rem; font-weight:800; margin:28px 0 2px; }
.gstep { display:flex; gap:14px; background:var(--panel); border:2px solid var(--line);
         border-radius:18px; padding:18px; margin:14px 0; transition:opacity .2s, border-color .2s; }
.gstep .num { flex:none; width:44px; height:44px; border-radius:50%; display:flex; align-items:center;
              justify-content:center; font-weight:800; font-size:1.3rem; background:var(--line); color:var(--text); }
.gstep .gbody { flex:1; min-width:0; }
.gstep .gtitle { font-size:1.2rem; font-weight:800; line-height:1.3; margin-top:8px; }
.gstep .gtext { color:var(--dim); margin-top:4px; }
.gstep[data-state="now"] { border-color:var(--accent); }
.gstep[data-state="now"] .num { background:var(--accent); color:#1a0f07; }
.gstep[data-state="later"] { opacity:.6; }
.gstep[data-state="done"] { opacity:.8; }
.gstep[data-state="done"] .num { background:#3aa76d; color:#fff; font-size:0; }
.gstep[data-state="done"] .num::after { content:"✓"; font-size:1.4rem; }
.gstep[data-state="done"] .timer, .gstep[data-state="done"] .here { display:none; }
.gstep .here { display:none; font-size:.8rem; font-weight:800; letter-spacing:.08em; color:var(--ink-accent, var(--accent)); }
.gstep[data-state="now"] .here { display:block; }
.timer { margin-top:12px; }
.timer .clock { font-size:2.2rem; font-weight:800; font-variant-numeric:tabular-nums; }
.timer .bar { height:8px; border-radius:8px; background:var(--line); overflow:hidden; margin-top:6px; }
.timer .bar i { display:block; height:100%; width:0; background:var(--accent); transition:width 1s linear; }
.skip { display:inline-block; margin:10px 16px 0 0; font-size:.95rem; }
.flow-head { margin-top:6px; }
.inapp-help { margin-top:12px; font-size:.9rem; color:var(--dim); }
.inapp-help .row { display:flex; gap:8px; margin-top:8px; }
.inapp-help .button { flex:1; margin-top:0; padding:10px; font-size:.95rem; }
.inapp-help.detected { color:var(--text); border-left:3px solid var(--accent); padding-left:10px; }
"""

GUIDED_SCRIPT = """
<script>
(function () {
  var WAIT = 5 * 60 * 1000, KEY = "wp-steps-%(id)s";
  var ua = navigator.userAgent || "";
  var iosNote = document.getElementById("ios-note");
  if (iosNote && /iphone|ipad|ipod/i.test(ua)) iosNote.style.display = "block";
  var load = function () { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  var save = function (s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} };
  var st = load();
  var set = function (id, state) { document.getElementById(id).setAttribute("data-state", state); };
  var timer, last;
  function render() {
    var left = st.joined ? Math.max(0, st.joined + WAIT - Date.now()) : WAIT;
    var step = st.got ? 4 : !st.joined ? 1 : left > 0 ? 2 : 3;
    ["g1", "g2", "g3", "g4"].forEach(function (id, i) {
      set(id, i + 1 < step ? "done" : i + 1 === step ? "now" : "later");
    });
    document.getElementById("g-skip").style.display = step === 1 ? "inline-block" : "none";
    document.getElementById("g-reset").style.display = step > 1 ? "inline-block" : "none";
    document.getElementById("g-timer").style.display = step === 2 ? "block" : "none";
    if (step === 2) {
      var sec = Math.ceil(left / 1000);
      document.getElementById("g-clock").textContent = Math.floor(sec / 60) + ":" + ("0" + (sec %% 60)).slice(-2);
      document.getElementById("g-bar").style.width = (100 - (left / WAIT) * 100) + "%%";
      if (!timer) timer = setInterval(render, 1000);
    } else if (timer) { clearInterval(timer); timer = null; }
    // Moving on to a new step: bring it into view.
    if (last && last !== step) document.getElementById("g" + step).scrollIntoView({ behavior: "smooth", block: "center" });
    last = step;
  }
  document.getElementById("g-join").addEventListener("click", function () {
    if (!st.joined) { st.joined = Date.now(); save(st); }
    setTimeout(render, 300);
  });
  document.getElementById("g-get").addEventListener("click", function () {
    if (!st.joined) st.joined = Date.now() - WAIT;
    st.got = Date.now(); save(st); setTimeout(render, 300);
  });
  document.getElementById("g-skip").addEventListener("click", function (e) {
    e.preventDefault(); st.joined = Date.now() - WAIT; save(st); render();
  });
  document.getElementById("g-reset").addEventListener("click", function (e) {
    e.preventDefault(); st = {}; save(st); render();
  });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) render(); });

  // Inside TikTok / Instagram / Facebook: Google sign-in (joining the group)
  // doesn't work there. Keep where the visit came from (?src=, which survives
  // the move), send the step buttons to the real browser on Android, and offer
  // Open in browser. The plain how-to and Copy link show for everyone, in case
  // the in-app browser isn't recognised.
  var inapp = /musical_ly|BytedanceWebview|TikTok|Instagram|FBAN|FBAV|FB_IAB/i.test(ua);
  var q = new URLSearchParams(location.search);
  if (inapp && !q.get("src")) {
    q.set("src", q.get("ttclid") ? "tiktok_ad" : q.get("fbclid") ? "facebook_ad"
      : /Instagram/i.test(ua) ? "instagram" : /FBAN|FBAV|FB_IAB/i.test(ua) ? "facebook" : "tiktok");
    try { history.replaceState(null, "", location.pathname + "?" + q.toString() + location.hash); } catch (e) {}
  }
  var toBrowser = function (href) { return "intent://" + href.replace(/^https?:\/\//, "") + "#Intent;scheme=https;end"; };
  if (inapp) {
    document.getElementById("inapp-help").className += " detected";
    if (/android/i.test(ua)) {
      var ob = document.getElementById("open-browser");
      ob.style.display = "block";
      ob.href = toBrowser(location.href);
      ["g-join", "g-get"].forEach(function (id) { var a = document.getElementById(id); a.href = toBrowser(a.href); });
    }
  }
  // Invite links (?ref=CODE): show the code to type in at sign-up. Only a
  // well-formed code is shown; the app checks it with the server anyway.
  var ref = (q.get("ref") || "").toUpperCase();
  if (/^[A-HJ-KM-NP-Z2-9]{7}$/.test(ref)) {
    document.getElementById("ref-code").textContent = ref;
    document.getElementById("ref-box").style.display = "block";
    var rc = document.getElementById("ref-copy");
    rc.addEventListener("click", function (e) {
      e.preventDefault();
      var ok = function () { rc.textContent = "Copied: " + ref; };
      try { navigator.clipboard.writeText(ref).then(ok, function () { window.prompt("Your invite code:", ref); }); }
      catch (err) { window.prompt("Your invite code:", ref); }
    });
  }
  var copy = document.getElementById("copy-link");
  copy.addEventListener("click", function (e) {
    e.preventDefault();
    var url = location.href;
    var done = function () { copy.textContent = "Copied! Paste it in your browser"; };
    var fallback = function () { window.prompt("Copy this link:", url); };
    try { navigator.clipboard.writeText(url).then(done, fallback); } catch (err) { fallback(); }
  });
  render();
})();
</script>"""


def app_store_box(app, name):
    """iPhone route for an app that is live on the App Store: a button for
    everyone (the page is also Android's tester page)."""
    if not app.get("app_store"):
        return ""
    track = ' data-track="app_store"' if app.get("track_url") else ""
    return f"""<div class="short" style="margin:12px 0;border-color:var(--accent)"><b>On iPhone?</b>
{name} is on the App Store.
<a class="button" href="{html.escape(app['app_store'])}"{track}>Get it on the App Store</a></div>"""


def guided_steps(app, name, group, test, link):
    track = bool(app.get("track_url"))
    t = lambda event: f' data-track="{event}"' if track else ""
    after = html.escape(app.get("after_install", f"Open {app['name']} and sign in."))
    ios = app_store_box(app, name) or f"""<div id="ios-note" class="short" style="display:none;border-color:var(--accent)">&#128241; <b>{name} is
Android only for now.</b> Open this page on an Android phone to join.</div>"""
    return f"""
<style>{GUIDED_STYLE}</style>
{ios}
<div class="flow-head">{"On Android: get it in 4 steps" if app.get("app_store") else "Get it in 4 steps"}</div>
<div class="dim">About 10 minutes, on your Android phone.</div>

<div class="gstep" id="g1" data-state="now"><div class="num">1</div><div class="gbody">
<div class="here">DO THIS NOW</div>
<div class="gtitle">Join the testers</div>
<div class="gtext">Tap the button. On the page that opens, tap <b>Join group</b>. Then come back to this page.</div>
<a class="button" id="g-join" href="{group}"{t("join")}>Join testers</a>
<div class="inapp-help" id="inapp-help"><b>In TikTok, Instagram or Facebook?</b> Joining only works in your
browser: tap <b>&hellip;</b> or <b>&#8942;</b> at the top right, then <b>Open in browser</b>.
<div class="row"><a class="button" id="open-browser" href="#" style="display:none"{t("open_browser")}>Open in browser</a>
<a class="button secondary" id="copy-link" href="#"{t("copy_link")}>Copy link</a></div>
<div style="margin-top:6px;word-break:break-all">{link}</div></div></div></div>

<div class="gstep" id="g2" data-state="later"><div class="num">2</div><div class="gbody">
<div class="here">DO THIS NOW</div>
<div class="gtitle">Wait 5 minutes &#9203;</div>
<div class="gtext">Google is adding you to the testers. Stay on this page or come back later: it remembers where you are.</div>
<div class="timer" id="g-timer" style="display:none"><div class="clock" id="g-clock">5:00</div>
<div class="bar"><i id="g-bar"></i></div></div></div></div>

<div class="gstep" id="g3" data-state="later"><div class="num">3</div><div class="gbody">
<div class="here">DO THIS NOW</div>
<div class="gtitle">Get the app</div>
<div class="gtext">Tap the button, then tap <b>Become a tester</b>, then <b>Download it on Google Play</b>.
If it says you&#39;re not a tester, wait a few more minutes and try again.</div>
<a class="button" id="g-get" href="{test}"{t("get")}>Get {name}</a></div></div>

<div class="gstep" id="g4" data-state="later"><div class="num">4</div><div class="gbody">
<div class="here">DO THIS NOW</div>
<div class="gtitle">{html.escape(app.get("after_install_title", "Open it and sign in"))}</div>
<div class="gtext">{after}</div>
<div id="ref-box" style="display:none;margin-top:12px">A friend invited you: enter invite code
<b id="ref-code" style="letter-spacing:.08em"></b> on the profile step.
<a class="button secondary" id="ref-copy" href="#">Copy invite code</a></div></div></div>

<a href="#" class="skip" id="g-skip">Already joined the testers before? Skip to step 3</a>
<a href="#" class="skip" id="g-reset">Start over</a>
<p class="dim">Your Play Store must use the same Google account you joined with. Please keep the app
installed for two weeks: Google counts testers before the public release.</p>
{GUIDED_SCRIPT % {"id": app["id"]}}"""


def promo_box(promo):
    """Bonus reminder: {"code": "...", "text": "..."} in apps.json."""
    return f"""
<div class="short" style="text-align:center">&#127873; {html.escape(promo['text'])}
<div style="margin:12px auto 4px;display:inline-block;padding:10px 22px;border:2px dashed var(--accent);
border-radius:12px;font-size:1.5rem;font-weight:800;letter-spacing:.06em">{html.escape(promo['code'])}</div>
<div class="dim">{html.escape(promo.get('where', ''))}</div></div>"""


def caption_of(path):
    """screen-2-daily-rune.jpg -> Daily rune"""
    words = re.sub(r"^(screen|shot)-\d+-?", "", Path(path).stem).replace("-", " ").strip()
    return words[:1].upper() + words[1:] if words else ""


def media(app_id):
    """What an app page can show, found in its folder: screenshots from press/
    (screen-*.jpg) or shots/ (shot-*.jpg), a banner (shots/banner.jpg, else the
    press banner) and a gameplay video (press/*.mp4)."""
    folder = ROOT / app_id
    files = sorted(folder.glob("press/screen-*.jpg")) or sorted(folder.glob("shots/shot-*.jpg"))
    shots = []
    for f in files:
        with Image.open(f) as im:
            land = im.width > im.height
        shots.append({"src": f.relative_to(folder).as_posix(), "caption": caption_of(f), "land": land})
    banner = next((f.relative_to(folder).as_posix() for f in [folder / "shots/banner.jpg", folder / "press/banner-1024x500.png"] if f.exists()), None)
    video = next((f.relative_to(folder).as_posix() for f in sorted(folder.glob("press/*.mp4"))), None)
    return {"shots": shots, "banner": banner, "video": video}


def story(app):
    """The app's own description from its press page: everything between
    "In one line" and the screenshots or video, headings made smaller."""
    if not app.get("press"):
        return ""
    text = (ROOT / app["press"]).read_text(encoding="utf-8")
    m = re.search(r"<h2>In one line</h2>.*?</p>(.*?)<h2>(?:Gameplay video|Screenshots)", text, re.S)
    if not m:
        return ""
    return m.group(1).strip().replace("<h2>", "<h3>").replace("</h2>", "</h3>")


def progress(app):
    """"How it changed": dated pictures from first idea to now, oldest first.
    "progress" in apps.json: [{"file": under <id>/, "date", "caption"}].
    Leave "date" out for sketches: we never say when one was drawn."""
    if not app.get("progress"):
        return ""
    figs = ""
    for s in app["progress"]:
        with Image.open(ROOT / app["id"] / s["file"]) as im:
            w, h = im.size
        cap = html.escape(s["caption"])
        when = html.escape(s.get("date", ""))
        when_alt = f", {when}" if when else ""
        when_line = f"<b>{when}</b><br>" if when else ""
        figs += (f'<figure class="land"><div class="phone land" style="aspect-ratio:{w}/{h}"><img src="{s["file"]}" alt="{html.escape(app["name"])}{when_alt}: {cap}" loading="lazy" width="{w}" height="{h}"></div>'
                 f'<figcaption>{when_line}{cap}</figcaption></figure>')
    more = f' <a href="{html.escape(app["progress_post"])}">Read the whole story</a>.' if app.get("progress_post") else ""
    return f"""<div class="pg-sec rv"><h2>How it changed</h2><p>{html.escape(app.get("progress_note", ""))}{more}</p></div>
<div class="gallery-wrap rv"><div class="gallery" id="prog" tabindex="0" role="group" aria-label="How {html.escape(app["name"])} changed">{figs}</div>
<button class="gal-btn prev" type="button" aria-label="Earlier" onclick="document.getElementById('prog').scrollBy({{left:-420,behavior:'smooth'}})">&larr;</button>
<button class="gal-btn next" type="button" aria-label="Later" onclick="document.getElementById('prog').scrollBy({{left:420,behavior:'smooth'}})">&rarr;</button></div>
"""


def phone(src, land=False, cls="", video=None, poster=None, alt=""):
    kind = "phone land" if land else "phone"
    inner = (f'<video src="{video}" poster="{poster or ""}" autoplay muted loop playsinline preload="metadata"></video>'
             if video else f'<img src="{src}" alt="{html.escape(alt)}" loading="lazy">')
    return f'<div class="{(kind + " " + cls).strip()}">{inner}</div>'


def store_chips(app):
    chips = []
    if app.get("app_store"):
        chips.append('<a class="chip" href="%s"><span class="dot"></span>On the App Store</a>' % html.escape(app["app_store"]))
    if app["status"] == "live":
        chips.append('<span class="chip"><span class="dot"></span>On Google Play</span>')
    else:
        chips.append('<a class="chip soft" href="#test"><span class="dot"></span>Testing on Android</a>')
    return '<div class="chips">' + "".join(chips) + "</div>"


MAKER = """<div class="glass maker rv">
<div class="who"><img src="/assets/avatar.jpg" alt="Folorunso Victor"><div><b>Folorunso Victor</b><div class="dim" style="font-size:.9rem">Designed and built it, end to end</div></div></div>
<h3>Want an app like %(name)s?</h3>
<p>I take apps from the first idea to the App Store and Google Play: the design, the code, the backend and the launch.</p>
<a class="btn" href="/#contact">Get in touch &rarr;</a>
</div>"""

# The tester steps sit in a closed panel at the bottom. Visitors who come for
# the test (from an ad or a shared tester link, inside TikTok/Instagram, or
# halfway through the steps) get it opened and moved up under the app.
TEST_OPEN = r"""<script>
(function () {
  var t = document.getElementById("test"); if (!t) return;
  var q = new URLSearchParams(location.search), ua = navigator.userAgent || "";
  var steps = null; try { steps = JSON.parse(localStorage.getItem("wp-steps-%(id)s")); } catch (e) {}
  var campaign = q.get("src") || q.get("ttclid") || q.get("fbclid") || q.get("gclid") || q.get("ref") || location.hash === "#test";
  var inapp = /musical_ly|BytedanceWebview|TikTok|Instagram|FBAN|FBAV|FB_IAB/i.test(ua);
  if (campaign || inapp || (steps && steps.joined)) {
    t.open = true;
    if (campaign || inapp) { var hero = document.querySelector(".app-hero"); hero.parentNode.insertBefore(t, hero.nextSibling); }
  }
  document.querySelectorAll('a[href="#test"]').forEach(function (a) {
    a.addEventListener("click", function () { t.open = true; });
  });
})();
</script>"""


def test_panel(app, name, how):
    if app["status"] != "testing":
        return ""
    return f"""<details class="test glass" id="test">
<summary><span>&#129514;</span><span><span class="t">Help test {name} on Android</span><br><span class="s">It&#39;s in testing on Google Play. About 10 minutes to join.</span></span><span class="arrow">&#9662;</span></summary>
<div class="test-body">{how}</div>
</details>
{TEST_OPEN % {"id": app["id"]}}"""


def faq(app):
    """Questions people ask, answered on the page and marked up for search engines
    and AI assistants: "faq" in apps.json is a list of [question, answer]."""
    items = app.get("faq") or []
    if not items:
        return "", []
    rows = "".join(f"<h3>{html.escape(q)}</h3><p>{html.escape(a)}</p>" for q, a in items)
    section = f'<section class="app-story" id="faq"><div class="glass prose rv"><h2>Questions</h2>{rows}</div></section>'
    return section, [{"@type": "FAQPage", "@id": SITE + app["id"] + "/#faq", "mainEntity": [
        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in items]}]


def app_page(app, data):
    play = f"https://play.google.com/store/apps/details?id={app['package']}"
    name = html.escape(app["name"])
    track = lambda event: f' data-track="{event}"' if app.get("track_url") else ""
    m = media(app["id"])
    if app["status"] == "testing" and app.get("guided_steps"):
        how = guided_steps(app, name, f"https://groups.google.com/g/{data['testers_group']}",
                           f"https://play.google.com/apps/testing/{app['package']}",
                           SITE.split('//')[1] + app['id'])
    elif app["status"] == "testing":
        group = f"https://groups.google.com/g/{data['testers_group']}"
        test = f"https://play.google.com/apps/testing/{app['package']}"
        inapp = INAPP_TIP.replace('%LINK%', SITE.split('//')[1] + app['id']) if app.get('inapp_tip') else ''
        how = f"""{inapp}
<p>Two taps on your Android phone, with the same Google account as your Play Store:</p>
<div class="step"><span class="n">1.</span> Join the testers (once; it covers every wonderperk app).
<a class="button" href="{group}"{track("join")}>Join testers</a></div>{WAIT_TIP if app.get('wait_tip') else ''}
<div class="step"><span class="n">2.</span> Tap <b>Become a tester</b>, then <b>Download it on Google Play</b>.
<a class="button" href="{test}"{track("get")}>Get {name}</a></div>
<p class="dim">Just joined? Step 2 can take a few minutes to recognise you.
Please keep the app installed for two weeks: Google counts testers before the
public release.</p>"""
    else:
        how = ""

    # Store buttons: the real, public ways to get it.
    btns = []
    if app.get("app_store"):
        btns.append(f'<a class="btn btn-store" href="{html.escape(app["app_store"])}"{track("app_store")}>App Store</a>')
    if app["status"] == "live":
        # data-play: the tracking script adds an install referrer (where the
        # visitor came from, and any invite code) so the app can read it.
        btns.append(f'<a class="btn btn-store" href="{play}" data-play{track("get")}>Google Play</a>')
    if app.get("browser_url"):  # a version that plays in the browser (e.g. on Game Jolt)
        btns.append(f'<a class="btn btn-store" href="{html.escape(app["browser_url"])}"{track("browser")}>Play in browser</a>')
    if app.get("puzzle"):  # a light page of its own to try the game on, made by the app's own repo
        btns.append(f'<a class="btn btn-store" href="{html.escape(app["puzzle"]["path"])}"{track("puzzle")}>{html.escape(app["puzzle"]["label"])}</a>')
    hint = ""
    if app["status"] == "testing":
        hint = f'<p class="test-hint"><a class="quiet-link" href="#test">{"Or try the Android test version" if btns else "Try the Android test version"} &darr;</a></p>'
    ref = ""
    if app["status"] == "live":
        ref = """<div id="ref-box" class="short" style="display:none">A friend invited you: your invite code
<b id="ref-code" style="letter-spacing:.08em"></b> is added for you. If it isn&#39;t, type it in on the profile step.</div>"""

    # The picture next to the words: a phone with the first screenshot (a
    # second one behind it), the game's own video, or its banner.
    shots = m["shots"]
    if m["video"]:
        poster = next((s["src"] for s in shots if not s["land"]), "")
        wide = bool(shots) and not poster  # a game played sideways
        if wide:
            poster = "press/poster.jpg" if (ROOT / app["id"] / "press/poster.jpg").exists() else shots[0]["src"]
        visual = phone(None, land=wide, video=m["video"], poster=poster)
        if len(shots) > 1 and not wide:
            visual = phone(shots[1]["src"], cls="back") + visual
    elif shots and not shots[0]["land"]:
        visual = (phone(shots[1]["src"], cls="back") if len(shots) > 1 else "") + phone(shots[0]["src"], alt=f"{app['name']}: {shots[0]['caption']}")
    elif shots:
        visual = phone(shots[0]["src"], land=True, alt=f"{app['name']}: {shots[0]['caption']}")
    elif m["banner"]:
        visual = f'<div class="phone banner"><img src="{m["banner"]}" alt="{name}"></div>'
    else:
        visual = '<img class="big-icon" src="icon.png" alt="">'

    gallery = ""
    if len(shots) > 1:
        figs = "".join(f'<figure class="{"land" if s["land"] else ""}">{phone(s["src"], land=s["land"], alt=app["name"] + ": " + s["caption"])}'
                       f'<figcaption>{html.escape(s["caption"])}</figcaption></figure>' for s in shots)
        gallery = f"""<div class="gallery-wrap rv"><div class="gallery" id="gal">{figs}</div>
<button class="gal-btn prev" type="button" aria-label="Previous" onclick="document.getElementById('gal').scrollBy({{left:-320,behavior:'smooth'}})">&larr;</button>
<button class="gal-btn next" type="button" aria-label="Next" onclick="document.getElementById('gal').scrollBy({{left:320,behavior:'smooth'}})">&rarr;</button></div>"""

    # On a phone the gallery comes straight after, so a still in the hero would repeat it.
    dup = " dup" if gallery and not m["video"] else ""
    about = story(app) or f"<h3>About {name}</h3><p>{html.escape(app['about'])}</p>"
    promo = promo_box(app['promo']) if app.get('promo') else ""
    questions, faq_ld = faq(app)
    body = f"""
<section class="app-hero{dup}">
<div class="rv in">
<div class="id"><img src="icon.png" alt=""><h1>{name}</h1></div>
<p class="tagline">{html.escape(app['tagline'])}</p>
<p class="about">{html.escape(app['about'])}</p>
{store_chips(app)}
<div class="btns">{''.join(btns)}</div>{hint}{ref}
</div>
<div class="hero-visual rv in">{visual}</div>
</section>
{gallery}
<section class="app-story">
<div class="glass prose rv">{about}</div>
{MAKER % {"name": name}}
</section>
{questions}{progress(app)}{promo}
{test_panel(app, name, how)}
<p class="more-links"><a href="privacy/">Privacy policy</a>{extra_links(app)} &middot; Contact: <a href="mailto:{data['contact']}">{data['contact']}</a></p>"""
    if app.get("track_url"):
        body += TRACK % {"url": app["track_url"], "app": app["id"]}
    kind = "game" if "game" in app.get("about", "").lower() else "app"
    where = "Android and iPhone" if app.get("app_store") else "Android"
    # "search_title" in apps.json: the words people search for, when the tagline doesn't hold them.
    title = app.get("search_title") or next(t for t in (f"{app['name']}: {app['tagline']} ({where} {kind})", f"{app['name']}: {app['tagline']}",
                             f"{app['name']}, an {where} {kind} by wonderperk") if len(t) <= 72)
    return page(title, blurb(app.get("about", app["tagline"])), body, 1,
                app.get("accent", "#e0a36a"), path=f"{app['id']}/",
                image=f"/apps/{app['id']}/" + (m["banner"] or "icon.png"),
                ld=[app_ld(app, m), STUDIO, crumbs(f"{app['id']}/", app["name"]), *faq_ld])


def reading_page(app, title, text, updated, depth=2):
    body = f"""<article class="read glass">
<a class="crumb" href="../"><img src="../icon.png" alt="">{html.escape(app['name'])}</a>
<h1>{html.escape(title)}</h1>
<p class="dim">Last updated {html.escape(updated)}</p>
{text}
</article>"""
    return body


def privacy_page(app):
    text = (ROOT / app["privacy"]).read_text(encoding="utf-8")
    body = reading_page(app, "Privacy Policy", text, app["privacy_updated"])
    return page(f"{app['name']} Privacy Policy", f"Privacy policy for {app['name']}.", body, 2,
                app.get("accent", "#e0a36a"), path=f"{app['id']}/privacy/", image=f"/apps/{app['id']}/icon.png",
                ld=[crumbs(f"{app['id']}/privacy/", app["name"], "Privacy policy")])


# Optional extra pages: apps.json key -> (folder under <id>/, link label, page title).
# Each key's value is the HTML body file; "<key>_updated" sets its date
# (defaults to the privacy policy's).
EXTRA_PAGES = {
    "terms": ("terms", "Terms of service", "Terms of Service"),
    "delete_account": ("delete-account", "Delete your account", "Delete your account"),
    "child_safety": ("child-safety", "Child safety", "Child Safety Standards"),
    "support": ("support", "Help and support", "Help and support"),
    "press": ("press", "Press kit", "Press kit"),
}


def extra_page(app, key):
    slug, _, title = EXTRA_PAGES[key]
    text = (ROOT / app[key]).read_text(encoding="utf-8")
    updated = app.get(f"{key}_updated", app["privacy_updated"])
    body = reading_page(app, title, text, updated)
    return page(f"{app['name']} {title}", f"{title} for {app['name']}.", body, 2,
                app.get("accent", "#e0a36a"), path=f"{app['id']}/{slug}/", image=f"/apps/{app['id']}/icon.png",
                ld=[crumbs(f"{app['id']}/{slug}/", app["name"], title)])


def extra_links(app):
    return "".join(f' &middot; <a href="{folder}/">{label}</a>'
                   for key, (folder, label, _) in EXTRA_PAGES.items() if app.get(key))


# Concept projects: apps that were built and shelved. Their text is in
# concepts/<id>.html (the sections) and concepts/concepts.json (name, tagline,
# intro); the recording and poster sit in <id>/.
def concepts():
    return json.loads((ROOT / "concepts" / "concepts.json").read_text(encoding="utf-8"))


def concept_shots(cid, c):
    """Pictures under the recording: "shots" in concepts.json, file in <id>/shots/ -> caption."""
    if not c.get("shots"):
        return ""
    figs = ""
    for f, cap in c["shots"].items():
        with Image.open(ROOT / cid / "shots" / f) as im:
            w, h = im.size
        cap = html.escape(cap)
        figs += (f'<figure><div class="phone" style="aspect-ratio:{w}/{h}"><img src="shots/{f}" alt="{html.escape(c["name"])}: {cap}" loading="lazy" width="{w}" height="{h}"></div>'
                 f'<figcaption>{cap}</figcaption></figure>')
    note = f'<p class="dim" style="text-align:center;font-size:.85rem;margin:0">{html.escape(c["shots_note"])}</p>' if c.get("shots_note") else ""
    return f"""<div class="gallery-wrap rv"><div class="gallery" tabindex="0" role="group" aria-label="Pictures" style="justify-content:safe center">{figs}</div>{note}</div>
"""


def concept_page(cid, c):
    rest = (ROOT / "concepts" / f"{cid}.html").read_text(encoding="utf-8").replace("<h2>", "<h3>").replace("</h2>", "</h3>")
    name = html.escape(c["name"])
    body = f"""
<section class="app-hero">
<div class="rv in">
<div class="id"><img src="icon.png" alt=""><h1>{name}</h1></div>
<p class="tagline">{html.escape(c['tagline'])}</p>
<div class="about">{c['intro']}</div>
<div class="chips" style="margin-top:20px"><span class="chip soft"><span class="dot"></span>{c.get('label', 'Concept project')}</span></div>
</div>
<div class="hero-visual rv in"><div class="reel-phone"><div class="phone"><video src="showcase.mp4" poster="poster.jpg" controls playsinline preload="metadata"></video></div>
<p class="dim" style="text-align:center;font-size:.85rem;margin-top:12px">{c['caption']}</p></div></div>
</section>
{concept_shots(cid, c)}<section class="app-story">
<div class="glass prose rv">{rest}</div>
{MAKER % {"name": name}}
</section>"""
    return page(f"{c['name']}: {c['tagline'].rstrip('.') if c.get('label') else c['tagline']} ({c.get('label', 'app concept').lower()} by Victor Folorunso)", blurb(c["description"]), body, 1, c["accent"],
                path=f"{cid}/", image=f"/apps/{cid}/icon.png",
                ld=[{"@type": "CreativeWork", "name": c["name"], "description": " ".join(c["description"].split()),
                     "url": SITE + cid + "/", "image": ORIGIN + "/apps/" + cid + "/icon.png", "author": VICTOR},
                    crumbs(f"{cid}/", c["name"])])


def hub_card(href, name, icon, tagline, accent, chips, stage, go):
    return f"""<a class="app-card glass rv" href="{href}" style="--tile-accent:{accent}">
<div class="stage">{stage}</div>
<div class="body"><div class="title"><img src="{icon}" alt=""><b>{html.escape(name)}</b></div>
<p class="tag">{html.escape(tagline)}</p>{chips}
<span class="go">{go} &rarr;</span></div></a>
"""


def index_page(data):
    cards = []
    for app in data["apps"]:
        m = media(app["id"])
        portrait = [s for s in m["shots"] if not s["land"]]
        land = [s for s in m["shots"] if s["land"]]
        if len(portrait) >= 3:
            stage = '<div class="fan">' + "".join(f'<div class="phone"><img src="{app["id"]}/{s["src"]}" alt="" loading="lazy"></div>' for s in portrait[:3]) + "</div>"
        elif land:
            stage = f'<div class="wide"><div class="phone land"><img src="{app["id"]}/{land[0]["src"]}" alt="" loading="lazy"></div></div>'
        elif m["banner"]:
            stage = f'<div class="wide"><div class="phone banner"><img src="{app["id"]}/{m["banner"]}" alt="" loading="lazy"></div></div>'
        else:
            stage = f'<img class="big-icon" src="{app["icon"]}" alt="">'
        chips = store_chips(app).replace('href="#test"', 'data-x').replace("<a ", "<span ").replace("</a>", "</span>")
        chips = re.sub(r'<span class="chip"( href="[^"]*")', r'<span class="chip"', chips)
        cards.append(hub_card(f"{app['id']}/", app["name"], app["icon"], app["tagline"], app.get("accent", "#e0a36a"), chips, stage, "See the app"))
    shelf = []
    for cid, c in concepts().items():
        stage = f'<div class="fan" style="width:130px"><div class="phone" style="width:130px;transform:translateY(-10px) rotate(-4deg)"><img src="{cid}/poster.jpg" alt="" loading="lazy"></div></div>'
        shelf.append(hub_card(f"{cid}/", c["name"], f"{cid}/icon.png", c["tagline"], c["accent"],
                              f'<div class="chips"><span class="chip soft"><span class="dot"></span>{c.get("label", "Concept project")}</span></div>', stage, "See the recording"))
    body = f"""
<div class="pg-head rv in">
<p class="eyebrow">Apps</p>
<h1>Apps I designed, built <em>and shipped</em>.</h1>
<p>Games and apps from idea to the App Store and Google Play, under my studio name wonderperk. Each one built end to end: design, code, backend and launch.</p>
</div>
<div class="app-grid">
{''.join(cards)}</div>
<div class="pg-sec rv"><h2>Concept projects</h2><p>Built, recorded and shelved before release. The work is still the work.</p></div>
<div class="app-grid">
{''.join(shelf)}</div>
<p class="hub-note glass rv">Like trying apps before anyone else? <a href="https://groups.google.com/g/{data['testers_group']}">Join the wonderperk testers</a>: one Google group covers every new Android app.</p>"""
    hub = {"@type": "CollectionPage", "url": SITE, "name": "Apps and games by Victor Folorunso (wonderperk)", "author": VICTOR,
           "mainEntity": {"@type": "ItemList", "itemListElement": [
               {"@type": "ListItem", "position": i + 1, "url": SITE + a["id"] + "/", "name": a["name"]} for i, a in enumerate(data["apps"])]}}
    out = page("Apps and games by Victor Folorunso (wonderperk) for Android and iPhone",
               "Games and apps designed and built by Folorunso Victor, under the studio name wonderperk.", body, 0, path="",
               ld=[hub, STUDIO])
    return out


def soon_page(app):
    """An app that is not in any store yet ("status": "soon"): what it is, and its links."""
    name = html.escape(app["name"])
    body = f"""
<section class="app-hero">
<div class="rv in">
<div class="id"><img src="icon.png" alt=""><h1>{name}</h1></div>
<p class="tagline">{html.escape(app['tagline'])}</p>
<p class="about">{html.escape(app['about'])}</p>
</div>
<div class="hero-visual rv in"><img class="big-icon" src="icon.png" alt=""></div>
</section>
<p class="more-links"><a href="privacy/">Privacy policy</a>{extra_links(app)}</p>"""
    return page(f"{app['name']}: {app['tagline']}", blurb(app["about"]), body, 1, app.get("accent", "#e0a36a"),
                path=f"{app['id']}/", image=f"/apps/{app['id']}/icon.png", ld=[crumbs(f"{app['id']}/", app["name"])])


def main():
    data = json.loads((ROOT / "apps.json").read_text(encoding="utf-8"))
    # "soon" apps have their own pages (Apple asks for them before release) but are not listed
    listed = {**data, "apps": [a for a in data["apps"] if a["status"] != "soon"]}
    (ROOT / "index.html").write_text(index_page(listed), encoding="utf-8")
    for app in data["apps"]:
        folder = ROOT / app["id"]
        (folder / "privacy").mkdir(parents=True, exist_ok=True)
        (folder / "index.html").write_text(soon_page(app) if app["status"] == "soon" else app_page(app, data), encoding="utf-8")
        (folder / "privacy" / "index.html").write_text(privacy_page(app), encoding="utf-8")
        for key, (slug, _, _) in EXTRA_PAGES.items():
            if app.get(key):
                (folder / slug).mkdir(exist_ok=True)
                (folder / slug / "index.html").write_text(extra_page(app, key), encoding="utf-8")
        print(f"built {app['id']}/ ({app['status']})")
    for cid, c in concepts().items():
        (ROOT / cid / "index.html").write_text(concept_page(cid, c), encoding="utf-8")
        print(f"built {cid}/ (concept)")
    (ROOT / ".nojekyll").write_text("", encoding="utf-8")
    pages = [""]
    for app in data["apps"]:
        pages += [f"{app['id']}/", f"{app['id']}/privacy/"]
        if app.get("puzzle"):
            pages.append(f"{app['id']}/{app['puzzle']['path']}")
        pages += [f"{app['id']}/{slug}/" for key, (slug, _, _) in EXTRA_PAGES.items() if app.get(key)]
    pages += [f"{cid}/" for cid in concepts()]
    pages += [f"{cid}/play/" for cid in concepts() if (ROOT / cid / "play").exists()]
    (ROOT / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "".join(f"  <url><loc>{SITE}{p}</loc></url>\n" for p in pages) + "</urlset>\n", encoding="utf-8")


# Pages are about the app, not the tools used to make it. Privacy and terms
# pages are left out: they must name the companies that receive data.
TOOL_NAMES = re.compile(
    r"claude|anthropic|chat ?gpt|openai|codex|copilot|cursor ai|gemini|vibe[- ]?cod|ai slop|"
    r"\b(ai|coding) agents?\b|\ban agent\b|\b(built|made|written|coded|developed|designed|created) "
    r"(\w+ )?(with|by|using) (an )?ai\b|\bai (wrote|built|coded|made|designed)\b", re.I)


def check_copy():
    bad = []
    for path in sorted(ROOT.rglob("*.html")):
        parts = path.relative_to(ROOT).parts
        if "privacy" in parts or "terms" in parts or parts[0].startswith("."):
            continue
        text = " ".join(path.read_text(encoding="utf-8").split())
        bad += [f"  {'/'.join(parts)}: \"{m.group(0)}\"" for m in TOOL_NAMES.finditer(text)]
    if bad:
        raise SystemExit("Write about the app, not the tools used to make it. Don't publish yet:\n" + "\n".join(bad))


if __name__ == "__main__":
    main()
    check_copy()
