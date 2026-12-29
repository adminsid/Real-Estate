import { useEffect, useState } from "react";
import { ListingQRCode } from '../../../src/components/inventory/ListingQRCode';
import {
  Eye,
  Loader2,
  Camera,
  Check,
  Upload,
  Image,
  FileText,
  ArrowUp,
  ArrowDown,
  X,
  Copy,
  ArrowUpRight,
  Plus,
  GripVertical,
  ChevronDown,
  Settings,
  Send,
  Download,
} from "lucide-react";
import {
  emptyTour,
  sectionNames,
  statuses,
  slugify,
  publishErrors,
  type TourRecord,
  type Tour,
  type User,
  type Media,
} from "../src/model";
import { api, errorText } from "./api";
import { Notice, Busy, Dialog, Field } from "./common";
import { StudioShell } from "./studio-shell";
import { websiteOrigin } from "./urls";
export function Editor({ user, id }: { user: User; id: string }) {
  const [record, setRecord] = useState<TourRecord | null>(null);
  const [tour, setTour] = useState<Tour | null>(null);
  const [tab, setTab] = useState("Property Website");
  const [contactTab, setContactTab] = useState("Contact");
  const [shareMode, setShareMode] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [ownerId, setOwnerId] = useState("");
  const [canAssign, setCanAssign] = useState(false);
  const [members, setMembers] = useState<
    { id: string; name: string; email: string }[]
  >([]);
  useEffect(() => {
    api<{ tour: TourRecord }>(`/api/studio/tours/${id}`)
      .then((r) => {
        setRecord(r.tour);
        setTour({ ...emptyTour(), ...r.tour.draft });
        setOwnerId(r.tour.owner_id);
      })
      .catch((e) => setError(errorText(e)));
  }, [id]);
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
  useEffect(() => {
    if (["admin", "broker"].includes(user.role))
      api<{
        members: { id: string; name: string; email: string }[];
        canAssign: boolean;
      }>("/api/studio/members")
        .then((r) => {
          setMembers(r.members);
          setCanAssign(r.canAssign);
        })
        .catch((e) => setError(errorText(e)));
  }, [user.role]);
  function update<K extends keyof Tour>(key: K, value: Tour[K]) {
    setTour((t) => (t ? { ...t, [key]: value } : t));
    setDirty(true);
    setMessage("");
  }
  async function save(action = "save", preview = false) {
    if (!tour || !record) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await api<{ tour: TourRecord }>(`/api/studio/tours/${id}`, {
        method: "PUT",
        body: JSON.stringify({
          tour,
          revision: record.revision,
          action,
          owner_id: ownerId,
        }),
      });
      setRecord(r.tour);
      setTour({ ...emptyTour(), ...r.tour.draft });
      setDirty(false);
      setMessage(
        action === "publish"
          ? "Your property tour is live."
          : action === "unpublish"
            ? "Tour unpublished. Your draft is preserved."
            : "Draft saved.",
      );
      if (preview) setShowPreview(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function refreshInventory() {
    if (!tour?.sourceListingId || dirty) return;
    setBusy(true);
    setError("");
    try {
      const r = await api<{ tour: TourRecord }>(
        `/api/studio/import/${tour.sourceListingId}`,
        { method: "POST" },
      );
      setRecord(r.tour);
      setTour({ ...emptyTour(), ...r.tour.draft });
      setMessage(
        "Inventory facts and media refreshed. Review before publishing.",
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function upload(files: FileList | null) {
    if (!files || !tour) return;
    setUploading(true);
    setError("");
    const added: Media[] = [];
    try {
      for (const file of Array.from(files)) {
        if (file.size > 20 * 1024 * 1024)
          throw new Error(`${file.name} exceeds 20 MB`);
        const r = await api<{ media: Media }>(`/api/studio/tours/${id}/media`, {
          method: "POST",
          headers: {
            "Content-Type": file.type,
            "X-File-Name": encodeURIComponent(file.name),
          },
          body: file,
        });
        added.push(r.media);
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      if (added.length) {
        setTour((t) =>
          t
            ? {
                ...t,
                media: [...t.media, ...added],
                coverId:
                  t.coverId || added.find((m) => m.kind === "image")?.id || "",
              }
            : t,
        );
        setDirty(true);
      }
      setUploading(false);
    }
  }
  const publicOrigin = websiteOrigin(tour?.offering || "For sale");
  async function copy(unbranded = false) {
    if (!record?.published_slug) return;
    try {
      await navigator.clipboard.writeText(
        `${publicOrigin}/${record.published_slug}${unbranded ? "?unbranded=1" : ""}`,
      );
      setMessage(`${unbranded ? "Unbranded" : "Branded"} link copied.`);
    } catch {
      setError("Copy the property URL shown below using your browser.");
    }
  }
  if (!tour || !record)
    return (
      <StudioShell user={user}>
        {error ? <Notice>{error}</Notice> : <Busy />}
      </StudioShell>
    );
  const cover = tour.media.find((m) => m.id === tour.coverId);
  const errors = publishErrors(tour);
  return (
    <div className="classic-editor">
      <header className="project-bar">
        <a href="/studio" aria-label="Close project">
          <X size={19} />
        </a>
        <span>Project</span>
        <span>{tour.title}</span>
        <div className="project-bar-actions">
          {tour.sourceListingId && (
            <button
              disabled={busy || uploading || dirty}
              title={
                dirty
                  ? "Save changes before refreshing"
                  : "Refresh listing facts and media"
              }
              onClick={() => void refreshInventory()}
            >
              Refresh from Inventory
            </button>
          )}
          <span className="save-state">
            {dirty ? "Unsaved changes" : "Saved"}
          </span>
          <button disabled={busy || uploading} onClick={() => void save()}>
            Save draft
          </button>
          <button
            disabled={busy || uploading}
            onClick={() => void save("save", true)}
          >
            Preview
          </button>
          <button
            className="button dark"
            disabled={busy || uploading}
            onClick={() => void save("publish")}
          >
            {busy ? <Loader2 size={15} className="spin" /> : null} Publish
            Changes
          </button>
        </div>
      </header>
      <main className="classic-project">
        <h1 className="project-title">
          {tour.title}
          <span className="project-tools">
            <button
              aria-label="Project settings"
              onClick={() =>
                (() => {
                  const el = document.getElementById("project-settings");
                  if (el) {
                    const parent = el.closest("details");
                    if (parent) parent.open = true;
                    el.scrollIntoView({ behavior: "smooth" });
                  }
                })()
              }
            >
              <Settings size={15} />
            </button>
            <button
              aria-label="Sharing settings"
              onClick={() =>
                document
                  .getElementById("sharing-card")
                  ?.scrollIntoView({ behavior: "smooth" })
              }
            >
              <Send size={15} />
            </button>
          </span>
        </h1>
        <nav className="project-tabs">
          {["Property Website", "Deliverables", "Media Player"].map((t) => (
            <button
              key={t}
              className={tab === t ? "active" : ""}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </nav>
        {error && <Notice>{error}</Notice>}
        {message && (
          <div className="success" role="status">
            <Check size={16} />
            {message}
          </div>
        )}
        {tab === "Property Website" ? (
          <div className="classic-columns">
            <aside className="project-left">
              <div className="classic-card sharing-card" id="sharing-card">
                <label>
                  Property Website URL
                  <div className="url-display">
                    <span>
                      {publicOrigin}/{record.published_slug || tour.slug}
                      {shareMode ? "?unbranded=1" : ""}
                    </span>
                    <button
                      aria-label="Copy property URL"
                      disabled={!record.isPublished}
                      onClick={() => void copy(shareMode)}
                    >
                      <Copy size={20} />
                    </button>
                  </div>
                </label>
                <div className="link-modes">
                  <button
                    className={!shareMode ? "active" : ""}
                    onClick={() => setShareMode(false)}
                  >
                    Branded
                  </button>
                  <button
                    className={shareMode ? "active" : ""}
                    onClick={() => setShareMode(true)}
                  >
                    Unbranded
                  </button>
                </div>
                <p className="help">
                  {record.isPublished
                    ? "Your published website is ready to share."
                    : "Publish this project to activate the link."}
                </p>
                {record.isPublished && (
                  <a
                    href={`${publicOrigin}/${record.published_slug}${shareMode ? "?unbranded=1" : ""}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-button"
                  >
                    Open website <ArrowUpRight size={14} />
                  </a>
                )}
                {record.isPublished && <details><summary>Website QR code</summary><ListingQRCode
                  url={`${publicOrigin}/${record.published_slug}${shareMode ? '?unbranded=1' : ''}`}
                  address={tour.address || tour.title} /></details>}
                <label>
                  Property URL slug
                  <input
                    value={tour.slug}
                    onChange={(e) => update("slug", slugify(e.target.value))}
                  />
                </label>
                {record.isPublished && (
                  <button
                    className="text-button danger"
                    disabled={busy}
                    onClick={() => void save("unpublish")}
                  >
                    Unpublish website
                  </button>
                )}
              </div>
              <div className="classic-card contact-settings">
                <h2>Contact Cards</h2>
                <div className="contact-row">
                  <GripVertical size={14} />
                  <Eye size={17} />
                  <span>{tour.contactName || user.name}</span>
                  <ChevronDown size={17} />
                </div>
                <div className="contact-tabs">
                  {["Contact", "Branding"].map((t) => (
                    <button
                      key={t}
                      className={contactTab === t ? "active" : ""}
                      onClick={() => setContactTab(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                {contactTab === "Contact" ? (
                  <>
                    {canAssign && (
                      <label>
                        Tour owner · receives inquiries and can edit
                        <select
                          value={ownerId}
                          onChange={(e) => {
                            setOwnerId(e.target.value);
                            setDirty(true);
                            const member = members.find(
                              (m) => m.id === e.target.value,
                            );
                            if (member) {
                              update("contactName", member.name);
                              update("contactEmail", member.email);
                            }
                          }}
                        >
                          <option value={record.owner_id}>
                            {members.find((m) => m.id === record.owner_id)
                              ?.name || "Current owner"}
                          </option>
                          {members
                            .filter((m) => m.id !== record.owner_id)
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                        </select>
                      </label>
                    )}
                    <Field
                      label="Responsible agent name"
                      value={tour.contactName}
                      onChange={(v) => update("contactName", v)}
                    />
                    <div className="field-pair">
                      <Field
                        label="Contact email"
                        type="email"
                        value={tour.contactEmail}
                        onChange={(v) => update("contactEmail", v)}
                      />
                      <Field
                        label="Contact phone"
                        type="tel"
                        value={tour.contactPhone}
                        onChange={(v) => update("contactPhone", v)}
                      />
                    </div>
                    <div className="brokerage-lock">
                      <img src="/prime-america-seal.png" alt="" />
                      <div>
                        <strong>Prime America Real Estate, Inc.</strong>
                        <p>
                          Brokerage branding is included in every branded
                          property tour.
                        </p>
                      </div>
                    </div>
                    <label>
                      Profile picture
                      <select
                        value={tour.contactPhotoId || ""}
                        onChange={(e) =>
                          update("contactPhotoId", e.target.value)
                        }
                      >
                        <option value="">No profile picture</option>
                        {tour.media
                          .filter((m) => m.kind === "image")
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.caption || m.name}
                            </option>
                          ))}
                      </select>
                    </label>
                  </>
                ) : (
                  <div className="branding-settings">
                    <label>
                      Company Name
                      <input value="Prime America Real Estate, Inc." readOnly />
                    </label>
                    <div className="branding-preview">
                      <span>Profile Picture</span>
                      {tour.contactPhotoId ? (
                        <img
                          src={
                            tour.media.find((m) => m.id === tour.contactPhotoId)
                              ?.url
                          }
                          alt="Agent profile"
                        />
                      ) : (
                        <span className="avatar">
                          {tour.contactName.slice(0, 1)}
                        </span>
                      )}
                    </div>
                    <div className="branding-preview">
                      <span>Company Logo</span>
                      <img
                        src="/prime-america-seal.png"
                        alt="Prime America Real Estate"
                      />
                    </div>
                  </div>
                )}
                <p className="help">
                  These contact details apply to this property website. Your
                  Workspace profile stays separate.
                </p>
              </div>
              <div className="classic-card">
                <h2>Publication</h2>
                {errors.length ? (
                  errors.map((e, i) => (
                    <p className="help" key={i}>
                      {e}
                    </p>
                  ))
                ) : (
                  <p className="help">
                    <Check size={14} /> Ready to publish.
                  </p>
                )}
                <p className="help">
                  {record.isPublished
                    ? "The published version stays live until you publish changes."
                    : "This project is a private draft."}
                </p>
              </div>
            </aside>
            <div className="project-sections">
              <details className="section-card" open>
                <summary>
                  <label
                    className="toggle"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      aria-label="Show Header"
                      type="checkbox"
                      checked={tour.headerVisible === "Show"}
                      onChange={(e) =>
                        update(
                          "headerVisible",
                          e.target.checked ? "Show" : "Hide",
                        )
                      }
                    />
                    <span />
                  </label>
                  <span>Header</span>
                  <ChevronDown size={17} />
                </summary>
                <div className="section-content">
                  <div className="header-fields">
                    <Field
                      label="Page Heading"
                      value={tour.headline}
                      onChange={(v) => update("headline", v)}
                      placeholder={tour.title}
                    />
                    <label>
                      Section Size
                      <select
                        value={tour.headerSize}
                        onChange={(e) => update("headerSize", e.target.value)}
                      >
                        <option>Small</option>
                        <option>Large</option>
                      </select>
                    </label>
                  </div>
                  <div className="field-pair">
                    <label>
                      Header Action
                      <select
                        value={tour.headerAction}
                        onChange={(e) => update("headerAction", e.target.value)}
                      >
                        {Object.entries(sectionNames).map(([key, name]) => (
                          <option key={key} value={key}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Field
                      label="Header Action Text"
                      value={tour.headerActionText}
                      onChange={(v) => update("headerActionText", v)}
                    />
                  </div>
                  <label>
                    Background Image
                    <div className="background-preview">
                      {cover ? (
                        <img src={cover.url} alt="Header background" />
                      ) : (
                        <Camera size={36} />
                      )}
                      <span>Choose a cover photograph in Gallery</span>
                    </div>
                  </label>
                  <label>
                    Quick Links
                    <div className="segmented">
                      {["Hide", "Show"].map((v) => (
                        <button
                          key={v}
                          className={tour.quickLinks === v ? "selected" : ""}
                          onClick={() => update("quickLinks", v)}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </label>
                  <label>
                    Page Layout
                    <select
                      value={tour.pageLayout}
                      onChange={(e) => update("pageLayout", e.target.value)}
                    >
                      <option>Scrolling</option>
                      <option>Tabs</option>
                    </select>
                  </label>
                </div>
              </details>
              {tour.sections.map((section, index) => (
                <details className="section-card" key={section.key}>
                  <summary>
                    <GripVertical size={15} />
                    <span>{sectionNames[section.key]}</span>
                    <ChevronDown size={17} />
                  </summary>
                  <div className="section-content">
                    <div className="section-controls">
                      <label className="checkbox">
                        <input
                          type="checkbox"
                          checked={section.enabled}
                          onChange={(e) =>
                            update(
                              "sections",
                              tour.sections.map((s) =>
                                s.key === section.key
                                  ? { ...s, enabled: e.target.checked }
                                  : s,
                              ),
                            )
                          }
                        />{" "}
                        Show section
                      </label>
                      <button
                        aria-label={`Move ${sectionNames[section.key]} up`}
                        disabled={index === 0}
                        onClick={() => {
                          const items = [...tour.sections];
                          [items[index - 1], items[index]] = [
                            items[index],
                            items[index - 1],
                          ];
                          update("sections", items);
                        }}
                      >
                        <ArrowUp size={15} />
                      </button>
                      <button
                        aria-label={`Move ${sectionNames[section.key]} down`}
                        disabled={index === tour.sections.length - 1}
                        onClick={() => {
                          const items = [...tour.sections];
                          [items[index + 1], items[index]] = [
                            items[index],
                            items[index + 1],
                          ];
                          update("sections", items);
                        }}
                      >
                        <ArrowDown size={15} />
                      </button>
                    </div>
                    {section.key === "overview" && (
                      <div id="project-settings">
                        {" "}
                        <Field
                          label="Property title"
                          value={tour.title}
                          onChange={(v) => update("title", v)}
                          placeholder="58-06 57th Road"
                        />
                        {tour.sourceListingId && (
                          <p className="help">
                            Listing facts are managed in Inventory. Save
                            presentation changes, then use Refresh from
                            Inventory to update this draft.
                          </p>
                        )}
                        <fieldset
                          className="linked-facts"
                          disabled={Boolean(tour.sourceListingId)}
                        >
                          <legend className="sr-only">Listing facts</legend>
                          <Field
                            label="Street address"
                            value={tour.address}
                            onChange={(v) => update("address", v)}
                          />
                          <div className="field-three">
                            <Field
                              label="City / neighborhood"
                              value={tour.city}
                              onChange={(v) => update("city", v)}
                            />
                            <Field
                              label="State"
                              value={tour.state}
                              onChange={(v) => update("state", v)}
                            />
                            <Field
                              label="ZIP code"
                              value={tour.zip}
                              onChange={(v) => update("zip", v)}
                            />
                          </div>
                          <div className="field-pair">
                            <label>
                              Offering
                              <select
                                value={tour.offering}
                                onChange={(e) =>
                                  update(
                                    "offering",
                                    e.target.value as Tour["offering"],
                                  )
                                }
                              >
                                <option>For sale</option>
                                <option>For lease</option>
                              </select>
                            </label>
                            <label>
                              Property type
                              <select
                                value={tour.propertyType}
                                onChange={(e) =>
                                  update("propertyType", e.target.value)
                                }
                              >
                                {[
                                  "Residential",
                                  "Condominium",
                                  "Cooperative",
                                  "Townhouse",
                                  "Multi-family",
                                  "Commercial",
                                  "Industrial",
                                  "Land",
                                  "Other",
                                ].map((t) => (
                                  <option key={t}>{t}</option>
                                ))}
                              </select>
                            </label>
                          </div>
                          <div className="field-pair">
                            <Field
                              label={
                                tour.offering === "For lease"
                                  ? "Monthly rent / asking terms"
                                  : "Sale price / asking terms"
                              }
                              value={tour.price}
                              onChange={(v) => update("price", v)}
                              placeholder="$950,000 or $4,500 / month"
                            />
                            <label>
                              Listing status
                              <select
                                value={tour.standardStatus}
                                onChange={(e) =>
                                  update("standardStatus", e.target.value)
                                }
                              >
                                {statuses.map((s) => (
                                  <option key={s}>{s}</option>
                                ))}
                              </select>
                            </label>
                          </div>
                          {tour.offering === "For lease" && (
                            <div className="field-pair">
                              <Field
                                label="Availability date"
                                value={tour.availableDate}
                                onChange={(v) => update("availableDate", v)}
                              />
                              <Field
                                label="Lease terms"
                                value={tour.leaseTerms}
                                onChange={(v) => update("leaseTerms", v)}
                              />
                            </div>
                          )}
                          <div className="field-three">
                            <Field
                              label="Interior square feet"
                              value={tour.sqft}
                              onChange={(v) => update("sqft", v)}
                              placeholder="2,500"
                            />
                            <Field
                              label="Bedrooms"
                              value={tour.beds}
                              onChange={(v) => update("beds", v)}
                            />
                            <Field
                              label="Bathrooms"
                              value={tour.baths}
                              onChange={(v) => update("baths", v)}
                            />
                          </div>
                        </fieldset>
                        <Field
                          label="Property description"
                          value={tour.description}
                          onChange={(v) => update("description", v)}
                          multiline
                          placeholder="Describe the space, its features, and what makes it distinctive."
                        />
                        <fieldset
                          className="linked-facts"
                          disabled={Boolean(tour.sourceListingId)}
                        >
                          <legend className="sr-only">
                            Additional listing facts
                          </legend>
                          <div className="field-three">
                            {(
                              [
                                ["yearBuilt", "Year Built"],
                                ["mlsNumber", "MLS #"],
                                ["lotSqft", "Lot (SQFT)"],
                                ["propertyTax", "Property Tax"],
                                ["pricePerSqft", "Price/SQFT"],
                              ] as const
                            ).map(([key, label]) => (
                              <Field
                                key={key}
                                label={label}
                                value={tour[key]}
                                onChange={(v) => update(key, v)}
                              />
                            ))}
                          </div>
                        </fieldset>
                      </div>
                    )}
                    {section.key === "gallery" && (
                      <div>
                        {" "}
                        <p>
                          Upload JPG, PNG, WebP images or PDF floor plans and
                          brochures. Maximum 20 MB per file. Only upload media
                          you have permission to publish.
                        </p>
                        <label className="upload-zone">
                          <Upload size={28} />
                          <strong>
                            {uploading
                              ? "Uploading your media…"
                              : "Add photography & documents"}
                          </strong>
                          <span>Choose files from your computer</span>
                          <input
                            type="file"
                            multiple
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            disabled={uploading}
                            onChange={(e) => {
                              void upload(e.target.files);
                              e.target.value = "";
                            }}
                          />
                        </label>
                        <div className="media-editor-grid">
                          {tour.media.map((m, index) => (
                            <div className="media-editor-card" key={m.id}>
                              {m.kind === "image" ? (
                                <img src={m.url} alt={m.caption || m.name} />
                              ) : (
                                <div className="pdf-thumbnail">
                                  <FileText size={35} />
                                  <span>{m.name}</span>
                                </div>
                              )}
                              <Field
                                label={
                                  m.kind === "image"
                                    ? "Photo caption / alt text"
                                    : "Document title"
                                }
                                value={m.caption}
                                onChange={(v) =>
                                  update(
                                    "media",
                                    tour.media.map((x) =>
                                      x.id === m.id ? { ...x, caption: v } : x,
                                    ),
                                  )
                                }
                                placeholder={m.name}
                              />
                              <label>
                                Media type
                                <select
                                  value={
                                    m.role ||
                                    (m.kind === "pdf" ? "document" : "photo")
                                  }
                                  onChange={(e) =>
                                    update(
                                      "media",
                                      tour.media.map((x) =>
                                        x.id === m.id
                                          ? {
                                              ...x,
                                              role: e.target
                                                .value as Media["role"],
                                            }
                                          : x,
                                      ),
                                    )
                                  }
                                >
                                  {m.kind === "image" && (
                                    <option value="photo">Photo</option>
                                  )}
                                  <option value="floorplan">Floor plan</option>
                                  <option value="document">
                                    Brochure / document
                                  </option>
                                </select>
                              </label>
                              <div className="media-controls">
                                {m.kind === "image" && (
                                  <button
                                    className={
                                      tour.coverId === m.id
                                        ? "cover-selected"
                                        : ""
                                    }
                                    onClick={() => update("coverId", m.id)}
                                  >
                                    {tour.coverId === m.id ? (
                                      <Check size={14} />
                                    ) : (
                                      <Image size={14} />
                                    )}{" "}
                                    {tour.coverId === m.id
                                      ? "Cover"
                                      : "Set cover"}
                                  </button>
                                )}
                                <button
                                  disabled={index === 0}
                                  aria-label={`Move ${m.name} earlier`}
                                  onClick={() => {
                                    const items = [...tour.media];
                                    [items[index - 1], items[index]] = [
                                      items[index],
                                      items[index - 1],
                                    ];
                                    update("media", items);
                                  }}
                                >
                                  <ArrowUp size={14} />
                                </button>
                                <button
                                  disabled={index === tour.media.length - 1}
                                  aria-label={`Move ${m.name} later`}
                                  onClick={() => {
                                    const items = [...tour.media];
                                    [items[index + 1], items[index]] = [
                                      items[index],
                                      items[index + 1],
                                    ];
                                    update("media", items);
                                  }}
                                >
                                  <ArrowDown size={14} />
                                </button>
                                <button
                                  aria-label={`Remove ${m.name}`}
                                  onClick={() => {
                                    update(
                                      "media",
                                      tour.media.filter((x) => x.id !== m.id),
                                    );
                                    if (tour.coverId === m.id)
                                      update("coverId", "");
                                  }}
                                >
                                  <X size={14} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {section.key === "film" && (
                      <>
                        <Field
                          label="YouTube or Vimeo video URL"
                          value={tour.video}
                          onChange={(v) => update("video", v)}
                          placeholder="https://youtu.be/…"
                        />
                        <Field
                          label="Matterport virtual tour URL"
                          value={tour.virtualTour}
                          onChange={(v) => update("virtualTour", v)}
                          placeholder="https://my.matterport.com/show/?m=…"
                        />
                      </>
                    )}
                    {section.key === "floorplan" && (
                      <div>
                        <p>
                          Upload floor plan images, PDFs and brochures in
                          Gallery, then choose their media type. They appear
                          here when the section is enabled.
                        </p>
                        {tour.media
                          .filter(
                            (m) =>
                              m.kind === "pdf" ||
                              m.role === "floorplan" ||
                              m.role === "document",
                          )
                          .map((m) => (
                            <a
                              className="delivery-file"
                              key={m.id}
                              href={m.url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <FileText size={18} />
                              {m.caption || m.name}
                              <Download size={17} />
                            </a>
                          ))}
                      </div>
                    )}
                    {section.key === "location" && (
                      <>
                        <p>
                          The map uses the property address entered in Property
                          Info.
                        </p>
                        <p>
                          {[tour.address, tour.city, tour.state, tour.zip]
                            .filter(Boolean)
                            .join(", ") || "Add an address to display the map."}
                        </p>
                      </>
                    )}
                    {section.key === "contact" && (
                      <p>
                        Visitors can send an inquiry to this project's owner.
                        Edit the agent's details in Contact Cards.
                      </p>
                    )}
                  </div>
                </details>
              ))}
              <details className="section-card">
                <summary>
                  <GripVertical size={15} />
                  <span>Text · Highlights</span>
                  <ChevronDown size={17} />
                </summary>
                <div className="section-content">
                  <Field
                    label="Highlights · one per line"
                    value={tour.highlights}
                    multiline
                    onChange={(v) => update("highlights", v)}
                  />
                </div>
              </details>
              <div className="classic-card new-section">
                <h3>Sections</h3>
                <p>Choose a section to edit or enable.</p>
                <div className="section-picker">
                  {Object.entries(sectionNames).map(([key, name]) => (
                    <button
                      key={key}
                      onClick={() => {
                        update(
                          "sections",
                          tour.sections.map((s) =>
                            s.key === key ? { ...s, enabled: true } : s,
                          ),
                        );
                        const el =
                          document.querySelectorAll<HTMLDetailsElement>(
                            ".project-sections details",
                          )[tour.sections.findIndex((s) => s.key === key) + 1];
                        if (el) {
                          el.open = true;
                          el.scrollIntoView({
                            behavior: "smooth",
                            block: "center",
                          });
                        }
                      }}
                    >
                      <Plus size={16} />
                      {name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : tab === "Deliverables" ? (
          <div className="classic-card project-deliverables">
            <h2>Project deliverables</h2>
            <p>
              Download the saved project files. Draft files are available only
              to authorized agents.
            </p>
            {tour.media.length ? (
              tour.media.map((m) => (
                <a
                  className="delivery-file"
                  key={m.id}
                  href={m.url}
                  download={m.name}
                >
                  <span>
                    {m.kind === "image" ? (
                      <Camera size={20} />
                    ) : (
                      <FileText size={20} />
                    )}
                  </span>
                  {m.caption || m.name}
                  <Download size={18} />
                </a>
              ))
            ) : (
              <p>No media uploaded. Add files in the Gallery section.</p>
            )}
          </div>
        ) : (
          <div className="classic-card project-deliverables">
            <h2>Media Player</h2>
            <p>Preview your saved property website and its media.</p>
            <button
              className="button dark"
              disabled={busy || uploading}
              onClick={() => void save("save", true)}
            >
              <Eye size={16} /> Open preview
            </button>
            <div className="media-player-grid">
              {tour.media
                .filter((m) => m.kind === "image")
                .map((m) => (
                  <img key={m.id} src={m.url} alt={m.caption || m.name} />
                ))}
            </div>
          </div>
        )}
      </main>
      {showPreview && (
        <Dialog
          label="Property tour preview"
          onClose={() => setShowPreview(false)}
        >
          <iframe
            className="preview-iframe"
            src={`/preview/${id}`}
            title="Private draft preview"
          />
        </Dialog>
      )}
    </div>
  );
}
