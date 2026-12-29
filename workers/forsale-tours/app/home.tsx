import { studioUrl } from "./urls";
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  Search,
  Camera,
  Layers,
  MapPin,
  Building2,
} from "lucide-react";
import { type Tour, offeringForHost } from "../src/model";
import { api, errorText } from "./api";
import { Brand, Footer, Notice, Busy, ResponsiveImage } from "./common";
function Architecture() {
  return (
    <div className="architecture" aria-hidden="true">
      <svg viewBox="0 0 640 520" fill="none">
        <defs>
          <linearGradient id="paper" x2="1" y2="1">
            <stop stopColor="#f1eadc" />
            <stop offset="1" stopColor="#ded9cb" />
          </linearGradient>
          <linearGradient id="shade" x2="1" y2="1">
            <stop stopColor="#8d9a8c" />
            <stop offset="1" stopColor="#bfc7b6" />
          </linearGradient>
        </defs>
        <path fill="url(#paper)" d="M0 0h640v520H0z" />
        <circle cx="495" cy="100" r="65" fill="#edc6ac" />
        <path d="M62 374 340 218l251 125-276 160Z" fill="#c7c8b8" />
        <path
          d="M134 353V179l174-91 201 99v180l-195 105Z"
          fill="#f5f2e8"
          stroke="#6b776a"
        />
        <path
          d="m308 88 201 99-195 108-180-116Z"
          fill="#dce0d1"
          stroke="#6b776a"
        />
        <path
          d="M314 295v177l195-105V187Z"
          fill="url(#shade)"
          stroke="#6b776a"
        />
        <path
          d="m134 230 180 92 195-104M134 291l180 94 195-106"
          stroke="#6b776a"
        />
        <path
          d="m164 208 44 23v53l-44-23Zm65 33 44 23v52l-44-23Zm-65 69 44 23v53l-44-23Zm65 33 44 23v53l-44-23Z"
          fill="#859588"
        />
        <path
          d="m342 304 47-25v60l-47 26Zm71-38 47-26v60l-47 26Zm-71 111 47-25v60l-47 26Zm71-38 47-26v60l-47 26Z"
          fill="#425b4e"
        />
        <path
          d="m165 161 145-75 164 81M62 416l51 26M78 409l51 26M494 429l72-38"
          stroke="#8d9789"
        />
        <path
          d="M77 340v-61m0 32c-47-19-24-76 0-74 25-15 53 50 0 74Z"
          fill="#829880"
          stroke="#61755f"
        />
        <path
          d="M555 334v-83m0 28c-38-13-17-65 0-64 20-12 44 50 0 64Z"
          fill="#829880"
          stroke="#61755f"
        />
        <path
          d="M42 450h170M432 56h149"
          stroke="#b5b9aa"
          strokeDasharray="5 5"
        />
      </svg>
      <div className="art-label">
        <span className="tiny">A NEW PERSPECTIVE</span>
        <strong>Every space has a story.</strong>
        <span>Take a closer look.</span>
      </div>
      <span className="art-number">01 / THE POSSIBILITIES</span>
    </div>
  );
}
export function PublicHome() {
  const [tours, setTours] = useState<{ id: string; tour: Tour }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All properties");
  useEffect(() => {
    api<{ tours: { id: string; tour: Tour }[] }>("/api/tours")
      .then((r) => setTours(r.tours))
      .catch((e) => setError(errorText(e)))
      .finally(() => setLoading(false));
  }, []);
  const filtered = tours.filter(
    ({ tour }) =>
      (filter === "All properties" || tour.offering === filter) &&
      `${tour.title} ${tour.address} ${tour.city} ${tour.propertyType}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <>
      <header className="public-header">
        <Brand />
        <nav>
          <a href="#properties">Explore properties</a>
          <a href={studioUrl} className="header-link">
            Agent studio <ArrowUpRight size={16} />
          </a>
        </nav>
      </header>
      <main>
        <section className="home-hero">
          <div className="hero-copy">
            <span className="eyebrow">
              <span /> EXCLUSIVELY PRIME AMERICA
            </span>
            <h1>
              A closer look.
              <br />A clearer <em>decision.</em>
            </h1>
            <p>
              Walk through the details. Picture the possibilities.
              <br />
              Discover properties through a different lens.
            </p>
            <a className="button dark" href="#properties">
              Explore property tours <ArrowRight size={18} />
            </a>
            <div className="hero-meta">
              <span>
                <Camera size={16} /> Every angle
              </span>
              <span>
                <Layers size={16} /> Every detail
              </span>
              <span>
                <MapPin size={16} /> Every place
              </span>
            </div>
          </div>
          <Architecture />
        </section>
        <section id="properties" className="directory">
          <div className="section-heading">
            <div>
              <span className="eyebrow">THE COLLECTION</span>
              <h2>Find your next place.</h2>
            </div>
            <span className="count">
              {tours.length} {tours.length === 1 ? "property" : "properties"}
            </span>
          </div>
          <div className="directory-tools">
            <div className="pills">
              {["All properties", offeringForHost(location.hostname)].map(
                (item) => (
                  <button
                    className={filter === item ? "selected" : ""}
                    key={item}
                    onClick={() => setFilter(item)}
                  >
                    {item}
                  </button>
                ),
              )}
            </div>
            <label className="search">
              <Search size={18} />
              <input
                aria-label="Search properties"
                placeholder="Address, neighborhood, or property"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          </div>
          {error ? (
            <Notice>{error}</Notice>
          ) : loading ? (
            <Busy />
          ) : filtered.length ? (
            <div className="property-grid">
              {filtered.map(({ id, tour }) => (
                <a className="property-card" href={`/${tour.slug}`} key={id}>
                  <div className="card-image">
                    <ResponsiveImage
                      loading="lazy"
                      media={tour.media.find((m) => m.id === tour.coverId)!}
                      size={640}
                      sizes="(max-width: 700px) 92vw, 33vw"
                      alt={
                        tour.media.find((m) => m.id === tour.coverId)
                          ?.caption || tour.title
                      }
                    />
                    <span className="tag">{tour.offering}</span>
                    <span className="round-arrow">
                      <ArrowUpRight />
                    </span>
                  </div>
                  <div className="card-copy">
                    <span className="eyebrow">
                      {tour.propertyType} · {tour.standardStatus}
                    </span>
                    <h3>{tour.title}</h3>
                    <p>
                      {tour.city}, {tour.state}
                    </p>
                    <div className="card-bottom">
                      <strong>
                        {tour.price || "Contact for pricing"}
                        {tour.offering === "For lease" && tour.price
                          ? " / month"
                          : ""}
                      </strong>
                      <span>{tour.sqft && `${tour.sqft} sq ft`}</span>
                    </div>
                  </div>
                </a>
              ))}
            </div>
          ) : (
            <div className="empty-collection">
              <div className="outline-icon">
                <Building2 size={30} />
              </div>
              <h3>
                {tours.length
                  ? "No properties match your search."
                  : "The next chapter is coming."}
              </h3>
              <p>
                {tours.length
                  ? "Try a different address or property filter."
                  : "Our property collection is being prepared. New tours will appear here as they are released."}
              </p>
              {tours.length ? (
                <button
                  className="text-button"
                  onClick={() => {
                    setFilter("All properties");
                    setSearch("");
                  }}
                >
                  Clear filters <ArrowRight size={16} />
                </button>
              ) : (
                <a
                  className="text-button"
                  href="https://primeamericarealestate.com"
                >
                  Visit Prime America <ArrowUpRight size={16} />
                </a>
              )}
            </div>
          )}
        </section>
        <section className="home-note">
          <span className="eyebrow">THE PRIME AMERICA PERSPECTIVE</span>
          <h2>
            More than a listing.
            <br />A sense of <em>place.</em>
          </h2>
          <p>
            Photography, floor plans, and immersive media bring the property
            into focus—so your next step starts with a better understanding.
          </p>
          <img src="/prime-america-seal.png" alt="Prime America Real Estate" />
        </section>
      </main>
      <Footer />
    </>
  );
}
export function Privacy() {
  return (
    <>
      <header className="public-header">
        <Brand />
      </header>
      <main className="privacy">
        <span className="eyebrow">PRIME AMERICA REAL ESTATE</span>
        <h1>Your privacy.</h1>
        <p>
          ForSale Tours is operated by Prime America Real Estate, Inc. to
          present properties and receive property inquiries.
        </p>
        <h2>Information you provide</h2>
        <p>
          When you submit an inquiry, we store your name, email, optional phone
          number, message, property reference, contact consent, and submission
          time. Authorized Prime America agents and brokerage managers use this
          information to respond about the property. Submission does not
          subscribe you to unrelated marketing or confirm a viewing appointment.
        </p>
        <h2>Website services</h2>
        <p>
          Cloudflare hosts this website and its data. The agent studio uses a
          secure session cookie for authentication through the Prime America
          Workspace. Embedded videos, 3D tours, and maps may connect to YouTube,
          Vimeo, Matterport, or Google and are subject to those services’
          privacy practices.
        </p>
        <h2>Questions and requests</h2>
        <p>
          To ask about your information or request removal of an inquiry,
          contact the responsible agent shown on the property tour. You can also
          reach the brokerage through{" "}
          <a href="https://primeamericarealestate.com">
            Prime America Real Estate
          </a>
          .
        </p>
      </main>
      <Footer />
    </>
  );
}
