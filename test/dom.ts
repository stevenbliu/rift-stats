// A small, strict browser page for running public/app.js in tests. A real browser quietly repairs broken HTML; this
// one throws on unclosed or misplaced tags. It has only what app.js uses, so a new kind of selector may need adding.

const VOID = new Set(["img", "input", "br", "meta", "link", "hr"]);
// A browser ends an open <p> before these, which breaks the layout.
const NOT_IN_P = new Set(["p", "div", "ul", "table", "h1", "h2", "h3", "h4", "details", "section"]);
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };
const decode = (s: string) => s.replace(/&(#?\w+);/g, (all, e) => (e[0] === "#" ? String.fromCodePoint(+e.slice(1)) : (ENTITIES[e] ?? all)));
const camel = (s: string) => s.replace(/-(\w)/g, (_, c) => c.toUpperCase());

export class El {
  parent: El | null = null;
  nodes: (El | string)[] = [];
  attrs: Record<string, string> = {};
  style: Record<string, string> = {};
  listeners: Record<string, ((e: any) => void)[]> = {};
  private val?: string;
  private check?: boolean;
  constructor(public tag: string, public doc: Page) {}

  get tagName() { return this.tag.toUpperCase(); }
  get children() { return this.nodes.filter((n): n is El => n instanceof El); }
  get nextElementSibling(): El | null { const c = this.parent!.children; return c[c.indexOf(this) + 1] ?? null; }
  get id() { return this.attrs.id ?? ""; }
  set id(v) { this.attrs.id = v; }
  get hidden() { return "hidden" in this.attrs; }
  set hidden(v: boolean) { if (v) this.attrs.hidden = ""; else delete this.attrs.hidden; }
  get open() { return "open" in this.attrs; }
  set open(v: boolean) { if (v) this.attrs.open = ""; else delete this.attrs.open; }
  get type() { return this.tag === "input" ? this.attrs.type ?? "text" : this.attrs.type ?? ""; }
  get checked() { return this.check ?? "checked" in this.attrs; }
  set checked(v: boolean) { this.check = v; }
  get value(): string {
    if (this.val !== undefined) return this.val;
    if (this.tag !== "select") return this.attrs.value ?? "";
    const options = this.querySelectorAll("option");
    return (options.find((o) => "selected" in o.attrs) ?? options[0])?.attrs.value ?? "";
  }
  set value(v: string) { this.val = v; }
  get dataset() {
    return Object.fromEntries(Object.entries(this.attrs).filter(([k]) => k.startsWith("data-")).map(([k, v]) => [camel(k.slice(5)), v]));
  }
  get classList() { return { contains: (c: string) => (this.attrs.class ?? "").split(/\s+/).includes(c) }; }
  get textContent(): string { return this.nodes.map((n) => (n instanceof El ? n.textContent : n)).join(""); }
  set textContent(s: string) { this.nodes = [String(s)]; }
  set innerHTML(html: string) {
    this.nodes = parse(String(html), this.doc, this);
    for (const c of this.children) c.parent = this;
  }
  getAttribute(k: string) { return this.attrs[k] ?? null; }
  setAttribute(k: string, v: unknown) { this.attrs[k] = String(v); }
  append(...els: El[]) { for (const e of els) { e.parent = this; this.nodes.push(e); } }
  remove() {
    const p = this.parent!;
    p.nodes.splice(p.nodes.indexOf(this), 1);
    this.parent = null;
  }
  insertAdjacentHTML(where: string, html: string) {
    if (where !== "afterend") throw new Error(`insertAdjacentHTML ${where} isn't supported in tests`);
    const p = this.parent!, added = parse(html, this.doc, p);
    for (const a of added) if (a instanceof El) a.parent = p;
    p.nodes.splice(p.nodes.indexOf(this) + 1, 0, ...added);
  }
  contains(el: El | null): boolean { for (; el; el = el.parent) if (el === this) return true; return false; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 20 }; }
  focus() { this.doc.activeElement = this; }
  blur() { this.doc.activeElement = null; this.fire("blur"); }

  /** This element and everything in it. */
  *all(): Generator<El> { yield this; for (const c of this.children) yield* c.all(); }
  querySelectorAll(sel: string) { return [...this.all()].filter((e) => e !== this && e.matches(sel)); }
  querySelector(sel: string) { return this.querySelectorAll(sel)[0] ?? null; }
  closest(sel: string): El | null { for (let e: El | null = this; e; e = e.parent) if (e.matches(sel)) return e; return null; }
  matches(sel: string): boolean {
    const parts = sel.trim().split(/\s+/);
    if (!this.is(parts.pop()!)) return false;
    let up = this.parent;
    while (parts.length) {
      while (up && !up.is(parts[parts.length - 1])) up = up.parent;
      if (!up) return false;
      parts.pop();
      up = up.parent;
    }
    return true;
  }
  private is(compound: string): boolean {
    for (let rest = compound; rest;) {
      const m = /^(?:([a-z]\w*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]|(:focus-visible))/.exec(rest);
      if (!m) throw new Error(`Selector ${compound} isn't supported in tests`);
      const [all, tag, id, cls, attr, value, focus] = m;
      if (tag && this.tag !== tag) return false;
      if (id && this.id !== id) return false;
      if (cls && !this.classList.contains(cls)) return false;
      if (attr && !(attr in this.attrs && (value === undefined || this.attrs[attr] === value))) return false;
      if (focus && this.doc.activeElement !== this) return false;
      rest = rest.slice(all.length);
    }
    return true;
  }

  addEventListener(type: string, f: (e: any) => void) { (this.listeners[type] ??= []).push(f); }
  /** Send an event up through the parents, like a browser. Errors in listeners come out here. */
  fire(type: string, props: object = {}) {
    const e = { target: this, preventDefault() {}, ...props };
    for (let el: El | null = this; el; el = el.parent) for (const f of [...(el.listeners[type] ?? []), ...[(el as any)[`on${type}`]].filter(Boolean)]) f(e);
    for (const f of this.doc.listeners[type] ?? []) f(e);
  }
  click() { this.fire("click"); }
}

/** Check and parse a piece of HTML. */
function parse(html: string, doc: Page, into: El): (El | string)[] {
  const root = new El("#", doc);
  const stack = [root];
  const fail = (why: string, at: number) => {
    throw new Error(`Broken HTML: ${why} near ${JSON.stringify(html.slice(Math.max(0, at - 60), at + 80))}`);
  };
  const attr = /([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g;
  const token = /<!--[\s\S]*?-->|<!\w[^>]*>|<\/([a-z][\w-]*)\s*>|<([a-z][\w-]*)((?:\s+[\w:-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>]+))?)*)\s*(\/?)>/gi;
  let at = 0;
  const text = (end: number) => {
    const s = html.slice(at, end);
    if (s.includes("<")) fail("stray <", at + s.indexOf("<"));
    if (s) stack[stack.length - 1].nodes.push(decode(s));
  };
  for (let m; (m = token.exec(html)); at = token.lastIndex) {
    text(m.index);
    const top = stack[stack.length - 1];
    if (m[1]) {
      if (top === root || top.tag !== m[1].toLowerCase()) fail(`</${m[1]}> closes <${top.tag}>`, m.index);
      stack.pop();
    } else if (m[2]) {
      const el = new El(m[2].toLowerCase(), doc);
      for (const a of m[3].matchAll(attr)) {
        const name = a[1].toLowerCase();
        if (name in el.attrs) fail(`${name} twice on <${el.tag}>`, m.index);
        el.attrs[name] = decode(a[2] ?? a[3] ?? a[4] ?? "");
      }
      const open = stack.slice(1).map((x) => x.tag);
      for (let p: El | null = into; p; p = p.parent) open.push(p.tag);
      if (NOT_IN_P.has(el.tag) && open.includes("p")) fail(`<${el.tag}> inside <p>`, m.index);
      if (["a", "button"].includes(el.tag) && open.includes(el.tag)) fail(`<${el.tag}> inside <${el.tag}>`, m.index);
      el.parent = top;
      top.nodes.push(el);
      if (!VOID.has(el.tag) && !m[4]) stack.push(el);
    }
  }
  text(html.length);
  if (stack.length > 1) fail(`<${stack[stack.length - 1].tag}> is never closed`, html.length);
  return root.nodes;
}

/** The document, and the browser around it. */
export class Page {
  listeners: Record<string, ((e: any) => void)[]> = {};
  activeElement: El | null = null;
  title = "";
  root: El;
  body: El;
  location = { hash: "" };
  storage = new Map<string, string>();
  innerWidth = 1280;
  private windowListeners: Record<string, ((e: any) => void)[]> = {};
  private pending = 0;

  constructor(index: string, private fetchImpl: (url: string) => Promise<Response>) {
    this.root = new El("#document", this);
    this.root.innerHTML = index;
    this.body = this.root.querySelector("body")!;
  }
  querySelector(sel: string) { return this.root.querySelector(sel); }
  querySelectorAll(sel: string) { return this.root.querySelectorAll(sel); }
  createElement(tag: string) { return new El(tag, this); }
  addEventListener(type: string, f: (e: any) => void) { (this.listeners[type] ??= []).push(f); }
  removeEventListener(type: string, f: (e: any) => void) { this.listeners[type] = (this.listeners[type] ?? []).filter((g) => g !== f); }

  private fetch = async (url: string) => {
    this.pending++;
    try {
      return await this.fetchImpl(url);
    } finally {
      setTimeout(() => this.pending--, 0);
    }
  };
  /** Wait until nothing has been loading for a moment. */
  async settle() {
    for (let quiet = 0; quiet < 3; quiet = this.pending ? 0 : quiet + 1) await new Promise((r) => setTimeout(r, 1));
  }

  async run(code: string) {
    const { storage, location } = this;
    const globals: Record<string, unknown> = {
      document: this,
      window: { scrollTo() {}, addEventListener: (t: string, f: () => void) => (this.windowListeners[t] ??= []).push(f) },
      location,
      history: { replaceState: (_s: unknown, _t: string, url: string) => { location.hash = url.slice(url.indexOf("#")); } },
      localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v) },
      innerWidth: this.innerWidth,
      fetch: this.fetch,
      // The pages that load on demand are real modules, so they see the browser through the global object.
      load: async (path: string) => {
        this.pending++;
        try {
          for (const [k, value] of Object.entries({ document: this, location, history: globals.history, fetch: this.fetch })) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
          return await import(/* @vite-ignore */ new URL(`../public${path}`, import.meta.url).href);
        } finally {
          setTimeout(() => this.pending--, 0);
        }
      },
    };
    new Function(...Object.keys(globals), `"use strict";\n${code.replaceAll("await import(", "await load(")}`)(...Object.values(globals));
    await this.settle();
  }
  async go(hash: string) {
    this.location.hash = hash;
    for (const f of this.windowListeners.hashchange ?? []) f({});
    await this.settle();
  }
}
