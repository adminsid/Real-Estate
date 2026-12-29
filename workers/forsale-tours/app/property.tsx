import React, { useEffect, useRef, useState } from "react";
import {
  Eye,
  Check,
  ArrowUpRight,
  ArrowRight,
  MapPin,
  Mail,
  FileText,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Ruler,
  BedDouble,
  Bath,
  Calendar,
  Hash,
  DollarSign,
} from "lucide-react";
import {
  emptyTour,
  sectionNames,
  embedUrl,
  type Tour,
  type TourRecord,
  mediaRole,
} from "../src/model";
import { api, errorText } from "./api";
import { Brand, Footer, Notice, Busy, Dialog, ResponsiveImage } from "./common";
function InquiryForm({ tour }: { tour: Tour }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const id = useRef(crypto.randomUUID());
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      await api(`/api/tours/${tour.slug}/inquiries`, {
        method: "POST",
        body: JSON.stringify({
          id: id.current,
          name: form.get("name"),
          email: form.get("email"),
          phone: form.get("phone"),
          message: form.get("message"),
          website: form.get("website"),
          consent: form.get("consent") === "on",
        }),
      });
      setDone(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  if (done)
    return (
      <div className="inquiry-success" role="status">
        <Check />
        <h3>Your inquiry is received.</h3>
        <p>
          It is saved in the Prime America agent studio for follow-up. A tour
          appointment is confirmed separately.
        </p>
      </div>
    );
  return (
    <form onSubmit={submit} className="inquiry-form">
      <h3>Contact</h3>
      <p>Please fill the form to request a tour.</p>
      <div className="field-pair">
        <label>
          Your name
          <input name="name" required autoComplete="name" maxLength={200} />
        </label>
        <label>
          Email
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            maxLength={200}
          />
        </label>
      </div>
      <label>
        Phone <small>(optional)</small>
        <input name="phone" type="tel" autoComplete="tel" maxLength={80} />
      </label>
      <label>
        How can we help?
        <textarea
          name="message"
          required
          rows={4}
          maxLength={4000}
          placeholder="I’d like to know more about this property…"
        />
      </label>
      <label className="honeypot" aria-hidden="true">
        Website
        <input name="website" tabIndex={-1} autoComplete="off" />
      </label>
      <label className="checkbox">
        <input name="consent" type="checkbox" required />
        <span>
          I agree to be contacted by Prime America about this property.{" "}
          <a href="/privacy">Privacy policy</a>.
        </span>
      </label>
      {error && <Notice>{error}</Notice>}
      <button className="button dark" disabled={busy}>
        {busy ? "Sending…" : "Send inquiry"} <ArrowUpRight size={18} />
      </button>
    </form>
  );
}
function AgentCard({ tour }: { tour: Tour }) {
  const portrait = tour.media.find((m) => m.id === tour.contactPhotoId);
  return (
    <div className="reference-agent">
      {portrait && (
        <ResponsiveImage
          className="agent-portrait"
          media={portrait}
          size={320}
          sizes="160px"
          loading="lazy"
          alt={`${tour.contactName} profile picture`}
        />
      )}
      <h3>{tour.contactName || "Your Prime America agent"}</h3>
      <p>Prime America Real Estate, Inc.</p>
      <div className="agent-rule" />
      {tour.contactPhone && (
        <a
          className="agent-phone"
          href={`tel:${tour.contactPhone.replace(/[^\d+]/g, "")}`}
        >
          {tour.contactPhone}
        </a>
      )}
      {tour.contactEmail && (
        <a
          className="agent-email"
          href={`mailto:${tour.contactEmail}`}
          aria-label={`Email ${tour.contactName}`}
        >
          <Mail size={20} />
          <span>{tour.contactEmail}</span>
        </a>
      )}
      <img
        className="agent-seal"
        src="/prime-america-seal.png"
        alt="Prime America Real Estate"
      />
    </div>
  );
}
function TourView({
  tour: input,
  preview = false,
  unbranded = false,
}: {
  tour: Tour;
  preview?: boolean;
  unbranded?: boolean;
}) {
  const tour = { ...emptyTour(), ...input };
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [slide, setSlide] = useState(0);
  const [mapOpen, setMapOpen] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [printReady, setPrintReady] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [activeSection, setActiveSection] = useState("");
  const photos = tour.media.filter(
    (m) =>
      m.kind === "image" &&
      mediaRole(m) === "photo" &&
      (m.id !== tour.contactPhotoId || m.id === tour.coverId),
  );
  const cover = tour.media.find((m) => m.id === tour.coverId);
  const documents = tour.media.filter(
    (m) => m.kind === "pdf" || mediaRole(m) !== "photo",
  );
  const sections = tour.sections.filter(
    (s) =>
      s.enabled &&
      (!unbranded || s.key !== "contact") &&
      (s.key !== "gallery" || photos.length > 0) &&
      (s.key !== "film" || Boolean(tour.video || tour.virtualTour)) &&
      (s.key !== "floorplan" || documents.length > 0) &&
      (s.key !== "location" || Boolean(tour.address)),
  );
  const address = [tour.address, tour.city, tour.state, tour.zip]
    .filter(Boolean)
    .join(", ");
  const action =
    sections.find((s) => s.key === tour.headerAction)?.key || sections[0]?.key;
  const selected = activeSection || sections[0]?.key;
  const showAgent = !unbranded && sections.some((s) => s.key === "contact");
  useEffect(() => {
    document.title = `${tour.title}${unbranded ? "" : " | Prime America Real Estate"}`;
  }, [tour.title, unbranded]);
  useEffect(() => {
    if (!printReady) return;
    let canceled = false;
    const reset = () => {
      setPrintReady(false);
      setPrinting(false);
    };
    window.addEventListener("afterprint", reset);
    void Promise.all(
      Array.from(
        document.querySelectorAll<HTMLImageElement>(".tour-print img"),
      ).map((image) => image.decode().catch(() => undefined)),
    ).then(() => {
      if (!canceled) window.print();
    });
    return () => {
      canceled = true;
      window.removeEventListener("afterprint", reset);
    };
  }, [printReady]);
  function goSection(key: string) {
    if (tour.pageLayout === "Tabs") setActiveSection(key);
  }
  return (
    <div className={`reference-tour ${printReady ? "print-ready" : ""}`}>
      {preview && (
        <div className="preview-banner">
          <Eye size={16} /> Private draft preview{" "}
          <a href={`/studio/${location.pathname.split("/")[2]}`}>
            Back to editor
          </a>
        </div>
      )}
      {tour.headerVisible !== "Hide" && (
        <section
          className={`reference-hero ${tour.headerSize === "Small" ? "small" : ""} ${cover ? "" : "no-cover"}`}
        >
          {cover && (
            <ResponsiveImage
              className="reference-cover"
              media={cover}
              fetchPriority="high"
              alt={cover.caption || tour.title}
            />
          )}
          <div className="reference-hero-copy">
            <h1>{tour.headline || tour.title || "Property website"}</h1>
            {action && (
              <a
                className="reference-action"
                href={`#${action}`}
                onClick={() => goSection(action)}
              >
                {tour.headerActionText || "View Property Info"}
              </a>
            )}
          </div>
        </section>
      )}
      {(tour.quickLinks === "Show" || tour.pageLayout === "Tabs") && (
        <nav className="reference-navigation">
          {sections.map((s) => (
            <a
              key={s.key}
              className={
                tour.pageLayout === "Tabs" && selected === s.key ? "active" : ""
              }
              href={`#${s.key}`}
              onClick={() => goSection(s.key)}
            >
              {sectionNames[s.key]}
            </a>
          ))}
        </nav>
      )}
      <div className="tour-summary-bar">
        <span>
          {tour.standardStatus === "Closed"
            ? tour.offering === "For lease"
              ? "Leased"
              : "Sold"
            : tour.standardStatus}{" "}
          · {tour.offering}
        </span>
        <button
          type="button"
          disabled={printing}
          onClick={() => {
            setPrinting(true);
            setPrintReady(true);
          }}
        >
          {printing ? "Preparing print…" : "Print property"}
        </button>
      </div>
      <main>
        {sections
          .filter((s) => tour.pageLayout !== "Tabs" || s.key === selected)
          .map(({ key }) => {
            switch (key) {
              case "gallery":
                return (
                  <section id="gallery" className="reference-gallery" key={key}>
                    <button
                      className="gallery-expand"
                      aria-label="Expand photo gallery"
                      onClick={() => setLightbox(slide)}
                    >
                      <Maximize2 size={21} />
                    </button>
                    <ResponsiveImage
                      className="gallery-slide"
                      media={photos[slide]}
                      loading="lazy"
                      alt={
                        photos[slide].caption ||
                        `${tour.title} photo ${slide + 1}`
                      }
                    />
                    <div className="gallery-controls">
                      <button
                        aria-label="Previous photo"
                        onClick={() =>
                          setSlide((slide + photos.length - 1) % photos.length)
                        }
                      >
                        <ChevronLeft size={26} />
                      </button>
                      <span>
                        {slide + 1} / {photos.length}
                      </span>
                      <button
                        aria-label="Next photo"
                        onClick={() => setSlide((slide + 1) % photos.length)}
                      >
                        <ChevronRight size={26} />
                      </button>
                    </div>
                    <div className="gallery-thumbnails">
                      {photos.map((m, i) => (
                        <button
                          key={m.id}
                          className={slide === i ? "active" : ""}
                          aria-label={`Show photo ${i + 1}`}
                          onClick={() => setSlide(i)}
                        >
                          <ResponsiveImage
                            loading="lazy"
                            media={m}
                            size={320}
                            sizes="120px"
                            alt={m.caption || `Photo ${i + 1}`}
                          />
                        </button>
                      ))}
                    </div>
                  </section>
                );
              case "overview":
                return (
                  <section
                    id="overview"
                    className={`reference-info reference-section ${showAgent ? "with-agent" : ""}`}
                    key={key}
                  >
                    <div>
                      <h1>{address || tour.title}</h1>
                      <div className="reference-price">
                        {tour.price || "Contact for pricing"}
                        {tour.offering === "For lease" && tour.price
                          ? " / month"
                          : ""}
                      </div>
                      {tour.offering === "For lease" && (
                        <p>
                          {tour.availableDate &&
                            `Available: ${tour.availableDate}`}
                          {tour.leaseTerms && ` · ${tour.leaseTerms}`}
                        </p>
                      )}
                      <div className="reference-facts">
                        {[
                          [tour.sqft, "SQFT", Ruler],
                          [tour.pricePerSqft, "Price/SQFT", DollarSign],
                          [tour.yearBuilt, "Year Built", Calendar],
                          [tour.mlsNumber, "MLS #", Hash],
                          [tour.beds, "Bedroom(s)", BedDouble],
                          [tour.baths, "Bath(s)", Bath],
                          [tour.lotSqft, "Lot (SQFT)", Maximize2],
                          [tour.propertyTax, "Property Tax", DollarSign],
                        ]
                          .filter(([v]) => v)
                          .map(([value, label, Icon]) => {
                            const FactIcon = Icon as typeof Ruler;
                            return (
                              <div key={String(label)}>
                                <FactIcon size={38} />
                                <strong>{String(value)}</strong>
                                <span>{String(label)}</span>
                              </div>
                            );
                          })}
                      </div>
                      <h2>{tour.title}</h2>
                      <p className="reference-description">
                        {tour.description}
                      </p>
                      {documents.length > 0 &&
                        sections.some((s) => s.key === "floorplan") && (
                          <div className="reference-document-links">
                            {documents.map((m) => (
                              <a
                                key={m.id}
                                href={m.url}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <FileText size={16} />
                                {m.caption || m.name}
                              </a>
                            ))}
                          </div>
                        )}
                      {tour.highlights && (
                        <div className="reference-highlights">
                          <h2>Highlights</h2>
                          <ul>
                            {tour.highlights
                              .split("\n")
                              .filter(Boolean)
                              .map((line, i) => (
                                <li key={i}>{line}</li>
                              ))}
                          </ul>
                        </div>
                      )}
                    </div>
                    {showAgent && <AgentCard tour={tour} />}
                  </section>
                );
              case "film":
                return (
                  <section
                    id="film"
                    className="reference-section reference-film"
                    key={key}
                  >
                    {tour.video &&
                      (videoOpen ? (
                        <iframe
                          className="media-frame"
                          loading="lazy"
                          src={embedUrl(tour.video, "video")}
                          title="Property video"
                          allow="fullscreen; encrypted-media; picture-in-picture"
                          allowFullScreen
                        />
                      ) : (
                        <button
                          className="button outline"
                          onClick={() => setVideoOpen(true)}
                        >
                          Play property video
                        </button>
                      ))}
                    {tour.virtualTour &&
                      (tourOpen ? (
                        <iframe
                          className="media-frame"
                          loading="lazy"
                          src={embedUrl(tour.virtualTour, "tour")}
                          title="Interactive 3D property tour"
                          allow="fullscreen; xr-spatial-tracking"
                          allowFullScreen
                        />
                      ) : (
                        <button
                          className="button outline"
                          onClick={() => setTourOpen(true)}
                        >
                          Explore 3D tour
                        </button>
                      ))}
                  </section>
                );
              case "floorplan":
                return (
                  <section
                    id="floorplan"
                    className="reference-section"
                    key={key}
                  >
                    <h2>Floor Plans & Documents</h2>
                    <div className="documents">
                      {documents.map((m) => (
                        <a
                          key={m.id}
                          href={m.url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {m.kind === "image" ? (
                            <ResponsiveImage
                              media={m}
                              size={960}
                              sizes="(max-width: 700px) 90vw, 600px"
                              loading="lazy"
                              className="floorplan-preview"
                              alt={m.caption || m.name}
                            />
                          ) : (
                            <FileText />
                          )}
                          <span>
                            {m.caption || m.name}
                            <small>
                              {m.kind === "pdf"
                                ? "Download PDF"
                                : "Open original / zoom"}
                            </small>
                          </span>
                          <ArrowUpRight />
                        </a>
                      ))}
                    </div>
                  </section>
                );
              case "location":
                return (
                  <section id="location" className="reference-map" key={key}>
                    {mapOpen ? (
                      <iframe
                        className="map-frame"
                        title="Property location on Google Maps"
                        src={`https://maps.google.com/maps?q=${encodeURIComponent(address)}&output=embed`}
                      />
                    ) : (
                      <button onClick={() => setMapOpen(true)}>
                        <MapPin size={35} />
                        <span>View Map</span>
                        <small>{address}</small>
                      </button>
                    )}
                  </section>
                );
              case "contact":
                return (
                  <section
                    id="contact"
                    className="reference-section reference-contact"
                    key={key}
                  >
                    <h2>Contact</h2>
                    <div className="reference-contact-columns">
                      <AgentCard tour={tour} />
                      {preview ? (
                        <div className="preview-form">
                          <Mail />
                          <h3>Property inquiries</h3>
                          <p>
                            The published website includes a contact form.
                            Inquiries are saved in the agent studio.
                          </p>
                        </div>
                      ) : (
                        <InquiryForm tour={tour} />
                      )}
                    </div>
                  </section>
                );
            }
          })}
        <div className="property-disclaimer">
          Property information is subject to verification and change. Confirm
          availability, measurements, and terms with the responsible agent.
        </div>
      </main>
      {printReady && (
        <section className="tour-print">
          <h1>{tour.title}</h1>
          <p>{address}</p>
          <h2>
            {tour.price} {tour.offering === "For lease" ? "/ month" : ""}
          </h2>
          <p>
            {tour.standardStatus} · {tour.beds && `${tour.beds} beds`} ·{" "}
            {tour.baths && `${tour.baths} baths`} ·{" "}
            {tour.sqft && `${tour.sqft} sq ft`}
          </p>
          <p>{tour.description}</p>
          {!unbranded && showAgent && (
            <p>
              {tour.contactName} · {tour.contactPhone} · {tour.contactEmail}
            </p>
          )}
          <div className="print-photos">
            {photos.map((m, i) => (
              <figure key={m.id}>
                <ResponsiveImage
                  media={m}
                  size={1280}
                  sizes="50vw"
                  alt={m.caption || m.name}
                />
                <figcaption>
                  {i + 1}. {m.caption || m.name}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
      <Footer unbranded={unbranded} />
      {lightbox !== null && (
        <Dialog
          label="Property photo gallery"
          onClose={() => setLightbox(null)}
        >
          <div className="lightbox">
            <ResponsiveImage
              media={photos[lightbox]}
              size={2560}
              alt={photos[lightbox].caption || tour.title}
            />
            <div className="lightbox-controls">
              <button
                aria-label="Previous photo"
                onClick={() =>
                  setLightbox((lightbox + photos.length - 1) % photos.length)
                }
              >
                <ChevronLeft />
              </button>
              <span>
                {photos[lightbox].caption || photos[lightbox].name}
                <small>
                  {lightbox + 1} / {photos.length}
                </small>
              </span>
              <button
                aria-label="Next photo"
                onClick={() => setLightbox((lightbox + 1) % photos.length)}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
export function PropertyPage({ preview = false }: { preview?: boolean }) {
  const [tour, setTour] = useState<Tour | null>(null);
  const [error, setError] = useState("");
  const slug = location.pathname.split("/")[preview ? 2 : 1];
  const unbranded = new URLSearchParams(location.search).has("unbranded");
  useEffect(() => {
    api<{ tour: Tour | TourRecord }>(
      preview
        ? `/api/studio/tours/${slug}`
        : `/api/tours/${slug}${unbranded ? "?unbranded=1" : ""}`,
    )
      .then((r) =>
        setTour(preview ? (r.tour as TourRecord).draft : (r.tour as Tour)),
      )
      .catch((e) => setError(errorText(e)));
  }, [slug, preview, unbranded]);
  return error ? (
    <>
      <header className="public-header">
        <Brand />
      </header>
      <div className="page-error">
        <h1>This tour isn’t available.</h1>
        <p>{error}</p>
        <a className="button dark" href={preview ? "/studio" : "/"}>
          Back to {preview ? "studio" : "properties"} <ArrowRight size={16} />
        </a>
      </div>
    </>
  ) : tour ? (
    <TourView tour={tour} preview={preview} unbranded={unbranded} />
  ) : (
    <Busy />
  );
}
