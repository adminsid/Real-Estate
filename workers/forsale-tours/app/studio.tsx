import React, { useEffect, useState } from "react";
import {
  Camera,
  ArrowUpRight,
  ArrowRight,
  LayoutGrid,
  Mail,
  Globe,
  Plus,
  Search,
  Check,
  Building2,
  FileText,
  Eye,
  Phone,
} from "lucide-react";
import { type User, type TourRecord } from "../src/model";
import { api, errorText } from "./api";
import { Brand, Footer, Notice, Busy, Dialog } from "./common";
import { Editor } from "./editor";
import { StudioShell } from "./studio-shell";
import { MediaLibrary } from "./media-library";
function Login({ onLogin }: { onLogin: (user: User) => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const r = await api<{ user: User }>("/api/login", {
        method: "POST",
        body: JSON.stringify({
          email: f.get("email"),
          password: f.get("password"),
        }),
      });
      onLogin(r.user);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login-page">
      <header>
        <Brand />
      </header>
      <div className="login-layout">
        <div className="login-copy">
          <span className="eyebrow">THE AGENT STUDIO</span>
          <h1>
            Great properties.
            <br />
            <em>Beautifully presented.</em>
          </h1>
          <p>
            Your space to create, curate, and share property tours.
            <br />
            Exclusively for Prime America Real Estate.
          </p>
          <div className="login-capabilities">
            <span>
              <Camera /> Photography & media
            </span>
            <span>
              <Globe /> Your own property URLs
            </span>
            <span>
              <Eye /> Preview before publishing
            </span>
          </div>
        </div>
        <form className="login-form" onSubmit={submit}>
          <span className="eyebrow">WELCOME BACK</span>
          <h2>Make yourself at home.</h2>
          <p>Sign in with your Prime America Workspace account.</p>
          <label>
            Email
            <input
              name="email"
              type="email"
              required
              autoComplete="username"
              placeholder="you@primeamericany.com"
            />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              required
              autoComplete="current-password"
            />
          </label>
          {error && <Notice>{error}</Notice>}
          <button className="button dark" disabled={busy}>
            {busy ? "Signing in…" : "Enter the studio"} <ArrowRight size={18} />
          </button>
          <a
            className="forgot-link"
            href="https://workspace.primeamericany.com/forgot-password"
          >
            Reset your Workspace password <ArrowUpRight size={14} />
          </a>
        </form>
      </div>
      <Footer />
    </div>
  );
}
function NewTour({ onClose }: { onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    try {
      const f = new FormData(e.currentTarget);
      const r = await api<{ tour: TourRecord }>("/api/studio/tours", {
        method: "POST",
        body: JSON.stringify({ title: f.get("title") }),
      });
      location.href = `/studio/${r.tour.id}`;
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <Dialog label="Create a property tour" onClose={onClose}>
      <form className="new-tour" onSubmit={submit}>
        <span className="eyebrow">NEW PROJECT</span>
        <h2>Create a project</h2>
        <p>Add a property title. You can refine every detail in the editor.</p>
        <label>
          Property title
          <input
            name="title"
            required
            maxLength={200}
            placeholder="e.g. 58-06 57th Road"
            autoFocus
          />
        </label>
        {error && <Notice>{error}</Notice>}
        <button className="button dark" disabled={busy}>
          {busy ? "Creating…" : "Create Project"}
          <ArrowRight size={18} />
        </button>
        <small>Your new tour starts as a private draft.</small>
      </form>
    </Dialog>
  );
}
function StudioHome({ user }: { user: User }) {
  const [tours, setTours] = useState<TourRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All properties");
  const [cardSize, setCardSize] = useState(220);
  useEffect(() => {
    api<{ tours: TourRecord[] }>("/api/studio/tours")
      .then((r) => setTours(r.tours))
      .catch((e) => setError(errorText(e)))
      .finally(() => setLoading(false));
  }, []);
  const filtered = tours.filter(
    (r) =>
      (filter === "All properties" ||
        (filter === "Published" ? r.isPublished : !r.isPublished)) &&
      `${r.draft.title} ${r.draft.address} ${r.draft.city}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <StudioShell user={user}>
      <main className="project-directory">
        <div className="project-directory-toolbar">
          <div className="segmented">
            <button className="selected">Projects</button>
            <a
              href="https://workspace.primeamericany.com"
              target="_blank"
              rel="noreferrer"
            >
              Workspace
            </a>
          </div>
          <label className="project-search">
            <Search size={15} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Project Name, Property Address…"
              aria-label="Search projects"
            />
          </label>
          <label className="project-filter">
            <select
              aria-label="Filter projects"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              {["All properties", "Published", "Drafts"].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>
          <LayoutGrid size={16} />
          <input
            className="grid-size"
            type="range"
            aria-label="Project card size"
            min="180"
            max="340"
            value={cardSize}
            onChange={(e) => setCardSize(Number(e.target.value))}
          />
        </div>
        {error ? (
          <Notice>{error}</Notice>
        ) : loading ? (
          <Busy />
        ) : (
          <div
            className="classic-project-grid"
            style={{
              gridTemplateColumns: `repeat(auto-fill,minmax(min(${cardSize}px,100%),1fr))`,
            }}
          >
            <button
              className="new-project-tile"
              onClick={() => setCreating(true)}
            >
              <Plus size={23} />
              <span>New Project</span>
            </button>
            {filtered.map((r) => (
              <a className="project-tile" key={r.id} href={`/studio/${r.id}`}>
                {r.draft.coverId ? (
                  <img
                    src={`/api/media/${r.draft.coverId}`}
                    alt=""
                    loading="lazy"
                  />
                ) : (
                  <div className="project-no-image">
                    <Building2 size={30} />
                  </div>
                )}
                <div className="project-tile-label">
                  <span>{r.draft.title}</span>
                  <span
                    className="project-visibility"
                    title={
                      r.isPublished ? "Published website" : "Private draft"
                    }
                  >
                    {r.isPublished ? <Eye size={15} /> : <FileText size={15} />}
                  </span>
                </div>
                <small className="project-state">
                  {r.isPublished ? "Published" : "Draft"}
                </small>
              </a>
            ))}
          </div>
        )}
        {!loading && !tours.length && (
          <p className="empty-project-note">
            Your projects will appear here. Choose New Project to create your
            first property website.
          </p>
        )}
        {tours.length > 0 && filtered.length === 0 && (
          <p className="empty-project-note">
            No projects match this search or filter.
          </p>
        )}
        {creating && <NewTour onClose={() => setCreating(false)} />}
      </main>
    </StudioShell>
  );
}

interface Inquiry {
  id: string;
  title: string;
  name: string;
  email: string;
  phone: string;
  message: string;
  status: string;
  created_at: string;
}
function Inbox({ user }: { user: User }) {
  const [items, setItems] = useState<Inquiry[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api<{ inquiries: Inquiry[] }>("/api/studio/inquiries")
      .then((r) => setItems(r.inquiries))
      .catch((e) => setError(errorText(e)))
      .finally(() => setLoading(false));
  }, []);
  async function mark(id: string) {
    try {
      await api(`/api/studio/inquiries/${id}`, { method: "PATCH" });
      setItems((v) =>
        v.map((i) => (i.id === id ? { ...i, status: "read" } : i)),
      );
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <StudioShell user={user} active="inquiries">
      <main className="studio-main">
        <div className="studio-heading">
          <div>
            <span className="eyebrow">PROPERTY CONVERSATIONS</span>
            <h1>The next step starts here.</h1>
            <p>
              Inquiries from your published tours. Contact visitors directly to
              arrange the next step.
            </p>
          </div>
          <span className="badge">
            {items.filter((i) => i.status === "new").length} new
          </span>
        </div>
        {error && <Notice>{error}</Notice>}
        {loading ? (
          <Busy />
        ) : items.length ? (
          <div className="inbox-list">
            {items.map((i) => (
              <article key={i.id}>
                <div className="inbox-top">
                  <span className="eyebrow">{i.title}</span>
                  <span className="badge">{i.status}</span>
                </div>
                <h3>{i.name}</h3>
                <p>{i.message}</p>
                <div className="inbox-contact">
                  <a href={`mailto:${i.email}`}>
                    <Mail size={15} />
                    {i.email}
                  </a>
                  {i.phone && (
                    <a href={`tel:${i.phone.replace(/[^\d+]/g, "")}`}>
                      <Phone size={15} />
                      {i.phone}
                    </a>
                  )}
                </div>
                <div className="inbox-bottom">
                  <small>
                    {new Date(i.created_at).toLocaleString()} · Property contact
                    consent recorded
                  </small>
                  {i.status === "new" && (
                    <button
                      className="text-button"
                      onClick={() => void mark(i.id)}
                    >
                      <Check size={15} /> Mark read
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="studio-empty">
            <div className="outline-icon">
              <Mail size={30} />
            </div>
            <h2>Room for a new conversation.</h2>
            <p>
              When someone inquires about a published property, their message
              will appear here.
            </p>
            <a href="/studio" className="button outline">
              Go to properties <ArrowRight size={16} />
            </a>
          </div>
        )}
      </main>
    </StudioShell>
  );
}
export function StudioApp() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [importError, setImportError] = useState("");
  useEffect(() => {
    api<{ user: User }>("/api/session")
      .then((r) => setUser(r.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);
  const listing = new URLSearchParams(location.search).get("listing");
  useEffect(() => {
    if (!user || !listing || !/^[A-Za-z0-9_-]{1,128}$/.test(listing)) return;
    api<{ tour: TourRecord }>(`/api/studio/import/${listing}`, {
      method: "POST",
    })
      .then((r) => {
        location.href = `/studio/${r.tour.id}`;
      })
      .catch((e) => setImportError(errorText(e)));
  }, [user, listing]);
  if (loading) return <Busy />;
  if (!user) return <Login onLogin={setUser} />;
  if (listing)
    return (
      <StudioShell user={user}>
        {importError ? <Notice>{importError}</Notice> : <Busy />}
      </StudioShell>
    );
  const id = location.pathname.split("/")[2];
  return id === "media" ? (
    <MediaLibrary user={user} />
  ) : id === "inquiries" ? (
    <Inbox user={user} />
  ) : id ? (
    <Editor user={user} id={id} />
  ) : (
    <StudioHome user={user} />
  );
}
