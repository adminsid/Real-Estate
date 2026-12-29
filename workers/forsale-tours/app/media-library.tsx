import { useEffect, useState } from "react";
import { FileText, Search, Download } from "lucide-react";
import { type User } from "../src/model";
import { api, errorText } from "./api";
import { Busy, Notice } from "./common";
import { StudioShell } from "./studio-shell";
interface Asset {
  id: string;
  tour_id: string;
  title: string;
  name: string;
  mime: string;
  size: number;
}
export function MediaLibrary({ user }: { user: User }) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("All media");
  const [sort, setSort] = useState("Newest first");
  const [search, setSearch] = useState("");
  useEffect(() => {
    api<{ assets: Asset[] }>("/api/studio/media")
      .then((r) => setAssets(r.assets))
      .catch((e) => setError(errorText(e)))
      .finally(() => setLoading(false));
  }, []);
  const visible = assets
    .filter(
      (a) =>
        (filter === "All media" ||
          (filter === "Photos"
            ? a.mime.startsWith("image/")
            : a.mime === "application/pdf")) &&
        `${a.name} ${a.title}`.toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "Largest first"
        ? b.size - a.size
        : sort === "Name"
          ? a.name.localeCompare(b.name)
          : 0,
    );
  return (
    <StudioShell user={user} active="media">
      <main className="project-directory">
        <h1 className="library-title">Media</h1>
        <div className="project-directory-toolbar">
          <div className="segmented">
            {["All media", "Photos", "PDFs"].map((f) => (
              <button
                key={f}
                className={filter === f ? "selected" : ""}
                onClick={() => setFilter(f)}
              >
                {f}
              </button>
            ))}
          </div>
          <label className="project-search">
            <Search size={15} />
            <input
              aria-label="Search media"
              placeholder="Search file or project…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <select
            aria-label="Sort media"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            {["Newest first", "Largest first", "Name"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </div>
        {error ? (
          <Notice>{error}</Notice>
        ) : loading ? (
          <Busy />
        ) : visible.length ? (
          <div className="library-grid">
            {visible.map((a) => (
              <article className="library-card" key={a.id}>
                {a.mime.startsWith("image/") ? (
                  <img src={`/api/media/${a.id}`} alt={a.name} loading="lazy" />
                ) : (
                  <div className="library-pdf">
                    <FileText size={38} />
                  </div>
                )}
                <strong title={a.name}>{a.name}</strong>
                <small>{(a.size / 1024 / 1024).toFixed(2)} MB</small>
                <div>
                  <a href={`/studio/${a.tour_id}`}>{a.title}</a>
                  <a
                    href={`/api/media/${a.id}`}
                    download={a.name}
                    aria-label={`Download ${a.name}`}
                  >
                    <Download size={17} />
                  </a>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="empty-project-note">
            No matching media. Upload photos and PDF documents inside a project
            to build your library.
          </p>
        )}
      </main>
    </StudioShell>
  );
}
