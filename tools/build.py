"""Writes the site: every page in English (/) and Spanish (/es/). Run: python tools/build.py"""
import json
import struct
from html import escape
from pathlib import Path

from content import PAGES, PROJECTS, UI

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://jorgecarnicero.github.io/"
MAIL = "jorgecarniceroprincipe@gmail.com"
GITHUB = "https://github.com/jorgecarnicero"
LINKEDIN = "https://www.linkedin.com/in/jorge-carnicero/"
FLIGHT = json.loads((ROOT / "tools/flight.json").read_text())
ARROWS = '<svg viewBox="0 0 44 44" aria-hidden="true"><path d="M17 14l-8 8 8 8M27 14l8 8-8 8" fill="none" stroke="#fff" stroke-width="2.5"/></svg>'


def size(name):
    """Width and height of a WebP, so the page never jumps while loading."""
    b = (ROOT / "assets/img" / f"{name}.webp").read_bytes()[:30]
    if b[12:16] == b"VP8 ":
        w, h = struct.unpack("<HH", b[26:30])
        return w & 0x3FFF, h & 0x3FFF
    if b[12:16] == b"VP8L":
        n = int.from_bytes(b[21:25], "little")
        return (n & 0x3FFF) + 1, (n >> 14 & 0x3FFF) + 1
    return int.from_bytes(b[24:27], "little") + 1, int.from_bytes(b[27:30], "little") + 1


def pick(v, lang):
    return v[lang] if isinstance(v, dict) else v


class Page:
    def __init__(self, lang, path):
        self.lang, self.path = lang, path
        self.ui = UI[lang]
        depth = path.count("/") + (lang == "es")
        self.root = "../" * depth          # to the site root
        self.home = "../" * path.count("/")  # to this language's root

    def img(self, name, alt, lazy=True, cls=""):
        w, h = size(name)
        return (f'<img src="{self.root}assets/img/{name}.webp" width="{w}" height="{h}" alt="{escape(alt)}"'
                f'{" class=" + chr(34) + cls + chr(34) if cls else ""}{" loading=lazy" if lazy else ""} decoding="async">')

    def line(self, start, a, b):
        return (f'<div class="line" role="slider" tabindex="0" aria-label="{self.ui["drag"].format(a=a, b=b)}" aria-valuemin="0" '
                f'aria-valuemax="100" aria-valuenow="{start}"><span class="side a" aria-hidden="true">{a}</span>'
                f'<span class="side b" aria-hidden="true">{b}</span>{ARROWS}</div>')

    def pic(self, item, slug="", href="", lazy=True):
        """A picture inside the shared 3:2 frame. The slug joins the card and the case page when the page changes."""
        kind, cls, args = item
        args = [pick(a, self.lang) for a in args]
        inner = getattr(self, kind)(*args, lazy=lazy)
        name = f' style="view-transition-name:{slug}"' if slug else ""
        if href:
            return f'<a class="frame {cls}" href="{href}" tabindex="-1" aria-hidden="true"{name}>{inner}</a>'
        return f'<div class="frame {cls}"{name}>{inner}</div>'

    def cover(self, x, href, lazy=True):
        """The picture that stands for a project. One with a red line is not a link: dragging it would open the page."""
        return self.pic(x["card"], x["slug"], "" if x["card"][0] == "pair" else href, lazy)

    def duo(self, a, alt_a, b, alt_b, lazy=True):
        return self.img(a, alt_a, lazy) + self.img(b, alt_b, lazy)

    def phones(self, *items, lazy=True):
        return "".join(self.img(i, a, lazy) for i, a in zip(items[::2], items[1::2]))

    def shot(self, name, small, alt, lazy=True):
        """A screenshot too wide to read on a phone, with a detail of it for small screens."""
        w, h = size(small)
        return (f'<picture><source media="(max-width:699px)" srcset="{self.root}assets/img/{small}.webp" width="{w}" height="{h}">'
                f'{self.img(name, alt, lazy)}</picture>')

    def film(self, name, poster, alt, lazy=True):
        return self.video(name, poster, alt, True)

    def pair(self, under, over, alt, a, b, start=50, lazy=True):
        return (f'<div class="split pair" style="--n:{start}">{self.img(under, alt, lazy)}'
                f'{self.img(over, "", lazy, "over")}{self.line(start, a, b)}</div>')

    def video(self, name, poster, alt, controls=False, lazy=True):
        w, h = size(poster)
        kind = "controls" if controls else "muted loop data-auto controls"
        return (f'<video src="{self.root}assets/video/{name}.mp4" poster="{self.root}assets/img/{poster}.webp" width="{w}" height="{h}" '
                f'aria-label="{escape(alt)}" preload="none" playsinline {kind}></video>')

    def media(self, item):
        *pic, wide, caption = item
        cap = f"<figcaption>{pick(caption, self.lang)}</figcaption>" if caption else ""
        return f'<figure class="{wide}">{self.pic(pic)}{cap}</figure>'

    def sim(self, slug):
        s = self.ui["sim"]
        return (f'<div class="sim" data-sim="{escape(json.dumps(s["status"], ensure_ascii=False))}"><div class="split" style="view-transition-name:{slug}">'
                f'<canvas role="img" aria-label="{escape(s["alt"])}"></canvas>{self.line(50, s["a"], s["b"])}</div>'
                f'<div class="ctl"><button type="button" data-play>{s["status"]["play"]}</button><button type="button" data-reset>{s["reset"]}</button>'
                f'<label>{s["look"]} <input type="range" min="0.1" max="0.6" step="0.05" value="0.3"><output>{s["start"]}</output></label>'
                f'<span data-status role="status"></span></div></div>')

    def write(self, title, desc, main, current="", scripts=(), head="", tail=""):
        ui, other = self.ui, "es" if self.lang == "en" else "en"
        url = lambda l: SITE + ("es/" if l == "es" else "") + ("" if self.path == "index.html" else self.path)
        swap = self.root + ("es/" if other == "es" else "") + self.path
        nav = "".join(f'<a class="{c}" href="{h}"{" aria-current=page" if current == c else ""}>{t}</a>' for c, h, t in [
            ("projects", self.home + "projects.html", ui["projects"]), ("cv", self.root + "assets/Jorge_Carnicero_CV.pdf", "CV")])
        js = "".join(f'<script src="{self.root}assets/{s}.js" defer></script>' for s in ("site", *scripts))
        html = f"""<!DOCTYPE html>
<html lang="{self.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title>
<meta name="description" content="{escape(desc)}">
<link rel="canonical" href="{url(self.lang)}">
<link rel="alternate" hreflang="en" href="{url('en')}">
<link rel="alternate" hreflang="es" href="{url('es')}">
<link rel="alternate" hreflang="x-default" href="{url('en')}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{escape(desc)}">
<meta property="og:type" content="website">
<meta property="og:url" content="{url(self.lang)}">
<meta property="og:image" content="{SITE}assets/img/share.jpg">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#F3F2EF">
<link rel="icon" href="{self.root}assets/favicon.svg" type="image/svg+xml">
<link rel="preload" href="{self.root}assets/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{self.root}assets/site.css">
<script type="speculationrules">{{"prefetch":[{{"where":{{"and":[{{"href_matches":"/*"}},{{"not":{{"href_matches":"/*.pdf"}}}}]}},"eagerness":"moderate"}}]}}</script>
{head}{js}
</head>
<body>
<a class="skip" href="#main">{ui['skip']}</a>
<header><nav class="bar" aria-label="{ui['nav']}"><a class="name" href="{self.home}index.html">Jorge Carnicero</a>{nav}<a class="lang" href="{swap}" hreflang="{other}" lang="{other}" aria-label="{ui['swap']}">{other.upper()}</a><a class="go" href="mailto:{MAIL}">{ui['mail']}</a></nav></header>
<main id="main">
{main}
</main>
{tail}<footer class="foot"><h2>{ui['foot']}</h2><a class="mail" href="mailto:{MAIL}">{MAIL}</a>
<ul><li><a href="{self.root}assets/Jorge_Carnicero_CV.pdf">{ui['cv']}</a></li><li><a href="{GITHUB}">GitHub</a></li><li><a href="{LINKEDIN}">LinkedIn</a></li></ul>
<i>{ui['refs']}</i></footer>
</body>
</html>
"""
        out = ROOT / ("es" if self.lang == "es" else "") / self.path
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(html, encoding="utf-8", newline="\n")


def home(lang):
    p, ui, t = Page(lang, "index.html"), UI[lang], PAGES[lang]["home"]
    cv = p.root + "assets/Jorge_Carnicero_CV.pdf"
    flight = {"src": p.root + "assets/flight/", "boxes": FLIGHT, "person": t["person"], "lock": t["lock"], "search": t["search"], "found": t["found"]}
    beats = "".join(f'<div class="beat"><div class="panel">{x}</div></div>' for x in t["beats"]).format(
        portrait=p.img("jorge", t["portrait"]), cv=cv, mail=MAIL)
    strip = "".join(f"<div><b>{a}</b>{b}</div>" for a, b in t["strip"]).format(cv=cv, mail=MAIL, mail_text=MAIL.replace("@", "<wbr>@"))
    cards = ""
    for x in PROJECTS:
        c, href = x[lang], f'projects/{x["slug"]}.html'
        pic = p.cover(x, href)
        cards += (f'<article class="card"><div class="fr">{pic}</div><div class="tx"><h3><a href="{href}">{c["title"]}</a></h3>'
                  f'<p>{c["short"]}</p><p class="fact">{c["fact"]}</p>'
                  f'<a class="read" href="{href}" aria-label="{ui["read"]}: {c["title"]}">{ui["read"]}</a></div></article>')
    jobs = "".join(f'<li><div>{a}<span class="when">{w}</span></div><span>{d}</span></li>' for a, w, d in t["jobs"])
    more = "".join(f'<li><a href="{u}">{n}</a><span>{d}</span></li>' for n, u, d in t["more"])
    person = {"@context": "https://schema.org", "@type": "Person", "name": "Jorge Carnicero Príncipe", "url": SITE, "email": "mailto:" + MAIL,
              "description": t["desc"], "knowsAbout": ["Robotics", "Computer vision", "Machine learning", "ROS 2"],
              "affiliation": {"@type": "CollegeOrUniversity", "name": "Universidad Pontificia Comillas (ICAI)"}, "sameAs": [GITHUB, LINKEDIN]}
    p.write(t["title"], t["desc"], f"""<div class="story">
<div class="track"><div class="stage split" data-flight="{escape(json.dumps(flight, ensure_ascii=False, separators=(',', ':')))}"><img class="still" src="{p.root}assets/flight/00.webp" width="752" height="904" alt="{escape(t['alt'])}" fetchpriority="high"><canvas aria-hidden="true"></canvas>{p.line(70, ui['camera'], ui['depth'])}<span class="log" aria-hidden="true"></span></div></div>
<div class="beat hero"><div class="who"><h1>Jorge Carnicero</h1><p class="say">{t['say']}</p><a class="btn" href="#projects">{t['see']}</a></div><div class="strip">{strip}</div></div>
{beats}
</div>
<section class="work" id="projects"><h2>{ui['projects']}</h2>{cards}</section>
<section class="list" id="experience"><h2>{t['path']}</h2><ul>{jobs}</ul></section>
<section class="list"><h2>{t['also']}</h2><ul>{more}</ul></section>""",
            head=f'<link rel="preload" href="{p.root}assets/flight/00.webp" as="image">\n<script type="application/ld+json">{json.dumps(person, ensure_ascii=False)}</script>\n')


def index(lang):
    p, ui, t = Page(lang, "projects.html"), UI[lang], PAGES[lang]["projects"]
    rows = ""
    for i, x in enumerate(PROJECTS):
        c, href = x[lang], f'projects/{x["slug"]}.html'
        spec = "".join(f"<div><dt>{a}</dt><dd>{b}</dd></div>" for a, b in [
            (ui["result"], c["fact"]), (ui["role"], c["role_short"]), (ui["when"], c["when"]), (ui["stack"], pick(x["stack"], lang))])
        rows += (f'<li><div class="pic">{p.cover(x, href, i > 1)}</div>'
                 f'<div class="t"><h2><a href="{href}">{c["title"]}</a></h2><p>{c["short"]}</p>'
                 f'<a class="read" href="{href}" aria-label="{ui["read"]}: {c["title"]}">{ui["read"]}</a></div><dl class="spec">{spec}</dl></li>')
    p.write(t["title"], t["desc"], f'<div class="top"><h1>{ui["projects"]}</h1><p>{t["lead"]}</p></div><ul class="rows">{rows}</ul>', current="projects")


def case(lang, i):
    x, ui = PROJECTS[i], UI[lang]
    c, p = x[lang], Page(lang, f'projects/{x["slug"]}.html')
    links = lambda v: "".join(f'<li><a href="{u}">{t}</a></li>' for t, u in v)
    spec = "".join(f"<div><dt>{a}</dt><dd>{b}</dd></div>" for a, b in [
        (ui["result"], c["fact"]), (ui["where"], c["where"]), (ui["when"], c["when"]), (ui["team"], pick(x["team"], lang)), (ui["stack"], pick(x["stack"], lang))])
    paras = lambda v: "".join(f"<p>{q}</p>" for q in v)
    sec = lambda h, body: f'<section><h2>{h}</h2><div class="in">{body}</div></section>'
    wide = lambda k: f'<div class="wide">{"".join(p.media(m) for m in x[k])}</div>' if x.get(k) else ""
    steps = "".join(f"<li><p><b>{a}</b> {b}</p></li>" for a, b in c["steps"])
    limits = sec(ui["limits"], paras(c["limits"])) if c.get("limits") else ""
    top = p.sim(x["slug"]) if x.get("sim") else p.pic(x["top"], x["slug"], lazy=False)
    top = f'<figure>{top}<figcaption>{pick(x["caption"], lang)}</figcaption></figure>' if x.get("caption") else top
    # Whoever wants the demo or the code should not have to read the whole case to find it.
    top += f'<ul class="links">{links(c["links"][:3])}</ul>'
    nxt = PROJECTS[(i + 1) % len(PROJECTS)]
    aside = f'<dl class="spec">{spec}</dl>'
    p.write(f'{c["title"]} | Jorge Carnicero', c["short"], f"""<article><div class="case"><h1>{c['title']}</h1><p class="lead">{c['lead']}</p><div class="main">{top}</div><div class="aside">{aside}</div></div>
<div class="body">{sec(ui['problem'], paras(c['problem']))}{sec(ui['role'], paras(c['role']))}{wide('mid')}
{sec(ui['how'], f'<ol class="steps">{steps}</ol>' + paras(c['notes']))}{wide('low')}
{sec(ui['result'], '<ul class="dots">' + ''.join(f'<li>{r}</li>' for r in c['results']) + '</ul>')}{limits}{wide('end')}
{sec(ui['links'], f'<ul class="links">{links(c["links"])}</ul>' + (f"<p>{c['links_note']}</p>" if c.get('links_note') else ''))}</div></article>
<a class="next" href="{nxt['slug']}.html">{ui['next']}<b>{nxt[lang]['title']}</b></a>""", current="projects", scripts=("sim",) if x.get("sim") else ())


if __name__ == "__main__":
    for lang in ("en", "es"):
        home(lang)
        index(lang)
        for i in range(len(PROJECTS)):
            case(lang, i)
