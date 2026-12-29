export const sectionNames = {
  overview: "Property Info",
  gallery: "Gallery",
  film: "Video & Virtual Tour",
  floorplan: "Floor Plans & PDF",
  location: "Google Maps",
  contact: "Contact Form",
};
export type SectionKey = keyof typeof sectionNames;
export interface Media {
  id: string;
  url: string;
  name: string;
  kind: "image" | "pdf";
  caption: string;
  role?: "photo" | "floorplan" | "document";
  width?: number;
  height?: number;
  sourceListingId?: string;
}
export interface Tour {
  sourceListingId: string;
  sourceVersion: string;
  availableDate: string;
  leaseTerms: string;
  title: string;
  slug: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  headline: string;
  description: string;
  price: string;
  offering: "For sale" | "For lease";
  propertyType: string;
  standardStatus: string;
  sqft: string;
  beds: string;
  baths: string;
  highlights: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  video: string;
  virtualTour: string;
  coverId: string;
  contactPhotoId: string;
  yearBuilt: string;
  mlsNumber: string;
  lotSqft: string;
  propertyTax: string;
  pricePerSqft: string;
  headerSize: string;
  headerVisible: string;
  headerAction: string;
  headerActionText: string;
  quickLinks: string;
  pageLayout: string;
  media: Media[];
  sections: { key: SectionKey; enabled: boolean }[];
}
export interface TourRecord {
  id: string;
  owner_id: string;
  draft: Tour;
  revision: number;
  published_slug: string | null;
  published_at: string | null;
  updated_at: string;
  isPublished: boolean;
}
export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  tenant_id: string;
}
export const statuses = [
  "Draft",
  "Active",
  "Coming Soon",
  "Active Under Contract",
  "Pending",
  "Closed",
  "Hold",
  "Withdrawn",
  "Expired",
  "Canceled",
];
export function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}
export function emptyTour(title = ""): Tour {
  return {
    sourceListingId: "",
    sourceVersion: "",
    availableDate: "",
    leaseTerms: "",
    title,
    slug: slugify(title),
    address: "",
    city: "",
    state: "NY",
    zip: "",
    headline: "",
    description: "",
    price: "",
    offering: "For sale",
    propertyType: "Residential",
    standardStatus: "Active",
    sqft: "",
    beds: "",
    baths: "",
    highlights: "",
    contactName: "",
    contactEmail: "",
    contactPhone: "",
    video: "",
    virtualTour: "",
    coverId: "",
    contactPhotoId: "",
    yearBuilt: "",
    mlsNumber: "",
    lotSqft: "",
    propertyTax: "",
    pricePerSqft: "",
    headerSize: "Large",
    headerVisible: "Show",
    headerAction: "overview",
    headerActionText: "View Property Info",
    quickLinks: "Hide",
    pageLayout: "Scrolling",
    media: [],
    sections: [
      "gallery",
      "overview",
      "film",
      "floorplan",
      "location",
      "contact",
    ].map((key) => ({
      key: key as SectionKey,
      enabled: true,
    })),
  };
}
export function embedUrl(value: string, kind: "video" | "tour"): string {
  if (!value) return "";
  try {
    const u = new URL(value);
    if (u.protocol !== "https:") return "";
    if (
      kind === "tour" &&
      u.hostname === "my.matterport.com" &&
      /^[A-Za-z0-9]+$/.test(u.searchParams.get("m") || "")
    )
      return `https://my.matterport.com/show/?m=${u.searchParams.get("m")}`;
    if (kind === "video") {
      let id = "";
      if (
        ["www.youtube.com", "youtube.com", "www.youtube-nocookie.com"].includes(
          u.hostname,
        )
      )
        id =
          u.searchParams.get("v") ||
          u.pathname.match(/^\/(?:embed|shorts)\/([\w-]+)$/)?.[1] ||
          "";
      if (u.hostname === "youtu.be") id = u.pathname.slice(1);
      if (/^[\w-]{11}$/.test(id))
        return `https://www.youtube-nocookie.com/embed/${id}`;
      if (
        ["vimeo.com", "www.vimeo.com", "player.vimeo.com"].includes(u.hostname)
      ) {
        const v = u.pathname.match(/(?:\/video)?\/(\d+)$/)?.[1];
        if (v) return `https://player.vimeo.com/video/${v}`;
      }
    }
  } catch {
    return "";
  }
  return "";
}
export function parseTour(value: unknown): Tour {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid tour");
  const input = value as Record<string, unknown>;
  const tour = emptyTour();
  const addedFields = [
    "sourceListingId",
    "sourceVersion",
    "availableDate",
    "leaseTerms",
    "contactPhotoId",
    "yearBuilt",
    "mlsNumber",
    "lotSqft",
    "propertyTax",
    "pricePerSqft",
    "headerSize",
    "headerVisible",
    "headerAction",
    "headerActionText",
    "quickLinks",
    "pageLayout",
  ];
  for (const key of Object.keys(tour) as (keyof Tour)[]) {
    if (key === "media" || key === "sections") continue;
    if (input[key] === undefined && addedFields.includes(key)) continue;
    if (
      typeof input[key] !== "string" ||
      (input[key] as string).length >
        (["description", "highlights"].includes(key) ? 10000 : 500)
    )
      throw new Error(`Invalid ${key}`);
    Object.assign(tour, { [key]: (input[key] as string).trim() });
  }
  if (
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tour.slug) ||
    tour.slug.length > 80 ||
    [
      "api",
      "studio",
      "preview",
      "privacy",
      "robots",
      "sitemap",
      "assets",
    ].includes(tour.slug)
  )
    throw new Error(
      "Use a unique URL with lowercase letters, numbers, and hyphens",
    );
  if (
    !statuses.includes(tour.standardStatus) ||
    !["For sale", "For lease"].includes(tour.offering)
  )
    throw new Error("Invalid property status");
  if (
    tour.contactEmail &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(tour.contactEmail)
  )
    throw new Error("Enter a valid contact email");
  if (tour.video && !embedUrl(tour.video, "video"))
    throw new Error("Use a YouTube or Vimeo video URL");
  if (tour.virtualTour && !embedUrl(tour.virtualTour, "tour"))
    throw new Error("Use a Matterport tour URL");
  if (!Array.isArray(input.media) || input.media.length > 100)
    throw new Error("Maximum 100 media files");
  tour.media = input.media.map((item: unknown) => {
    if (!item || typeof item !== "object") throw new Error("Invalid media");
    const m = item as Record<string, unknown>;
    if (
      typeof m.id !== "string" ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(m.id) ||
      (m.sourceListingId
        ? !/^[A-Za-z0-9_-]{1,128}$/.test(String(m.sourceListingId)) ||
          m.sourceListingId !== tour.sourceListingId ||
          m.url !== `/api/inventory-media/${m.sourceListingId}/${m.id}`
        : m.url !== `/api/media/${m.id}`) ||
      typeof m.name !== "string" ||
      m.name.length > 200 ||
      typeof m.caption !== "string" ||
      m.caption.length > 500 ||
      !["image", "pdf"].includes(String(m.kind))
    )
      throw new Error("Invalid media");
    if (
      m.role !== undefined &&
      !["photo", "floorplan", "document"].includes(String(m.role))
    )
      throw new Error("Invalid media role");
    if (m.kind === "pdf" && m.role === "photo")
      throw new Error("PDFs cannot be photos");
    for (const dimension of [m.width, m.height])
      if (
        dimension !== undefined &&
        (!Number.isInteger(dimension) ||
          Number(dimension) < 1 ||
          Number(dimension) > 100000)
      )
        throw new Error("Invalid image dimensions");
    return {
      id: m.id,
      url: String(m.url),
      name: m.name,
      kind: m.kind as Media["kind"],
      caption: m.caption,
      role: (m.role ||
        (m.kind === "pdf" ? "document" : "photo")) as Media["role"],
      ...(m.width !== undefined ? { width: Number(m.width) } : {}),
      ...(m.height !== undefined ? { height: Number(m.height) } : {}),
      ...(m.sourceListingId
        ? { sourceListingId: String(m.sourceListingId) }
        : {}),
    };
  });
  if (new Set(tour.media.map((m) => m.id)).size !== tour.media.length)
    throw new Error("Duplicate media");
  if (
    tour.coverId &&
    !tour.media.some((m) => m.id === tour.coverId && m.kind === "image")
  )
    throw new Error("Choose a cover photo from the gallery");
  if (
    tour.contactPhotoId &&
    !tour.media.some((m) => m.id === tour.contactPhotoId && m.kind === "image")
  )
    throw new Error("Choose a profile image from this project's uploads");
  if (tour.contactPhotoId && tour.contactPhotoId === tour.coverId)
    throw new Error(
      "Use separate images for the property cover and agent profile",
    );
  if (
    !["Large", "Small"].includes(tour.headerSize) ||
    !["Show", "Hide"].includes(tour.headerVisible) ||
    !["Show", "Hide"].includes(tour.quickLinks) ||
    !["Scrolling", "Tabs"].includes(tour.pageLayout) ||
    !Object.hasOwn(sectionNames, tour.headerAction)
  )
    throw new Error("Invalid design settings");
  if (!Array.isArray(input.sections) || input.sections.length !== 6)
    throw new Error("Invalid sections");
  tour.sections = input.sections.map((item: unknown) => {
    if (!item || typeof item !== "object") throw new Error("Invalid section");
    const s = item as Record<string, unknown>;
    if (
      typeof s.key !== "string" ||
      !Object.hasOwn(sectionNames, s.key) ||
      typeof s.enabled !== "boolean"
    )
      throw new Error("Invalid section");
    return { key: s.key as SectionKey, enabled: s.enabled };
  });
  if (new Set(tour.sections.map((s) => s.key)).size !== 6)
    throw new Error("Duplicate sections");
  return tour;
}
export function publishErrors(tour: Tour): string[] {
  const errors: string[] = [];
  if (!tour.title || !tour.address || !tour.city)
    errors.push("Add a title, street address, and city.");
  if (!tour.coverId) errors.push("Choose a cover photo.");
  if (!tour.contactName || (!tour.contactEmail && !tour.contactPhone))
    errors.push("Add the responsible agent and an email or phone number.");
  return errors;
}
export function publicTour(tour: Tour, unbranded: boolean): Tour {
  const enabled = (key: SectionKey) =>
    tour.sections.some((s) => s.key === key && s.enabled);
  const showContact = !unbranded && enabled("contact");
  return {
    ...tour,
    media: tour.media.filter((m) =>
      m.id === tour.contactPhotoId
        ? showContact
        : m.id === tour.coverId ||
          (mediaRole(m) === "photo"
            ? enabled("gallery")
            : enabled("floorplan")),
    ),
    video: enabled("film") ? tour.video : "",
    virtualTour: enabled("film") ? tour.virtualTour : "",
    contactName: showContact ? tour.contactName : "",
    contactEmail: showContact ? tour.contactEmail : "",
    contactPhone: showContact ? tour.contactPhone : "",
    contactPhotoId: showContact ? tour.contactPhotoId : "",
    sections: showContact
      ? tour.sections
      : tour.sections.filter((s) => s.key !== "contact"),
  };
}

export const imageWidths = [320, 640, 960, 1280, 1920, 2560] as const;
export const linkedFactKeys = [
  "sourceListingId",
  "sourceVersion",
  "address",
  "city",
  "state",
  "zip",
  "price",
  "offering",
  "propertyType",
  "standardStatus",
  "sqft",
  "beds",
  "baths",
  "yearBuilt",
  "mlsNumber",
  "lotSqft",
  "propertyTax",
  "pricePerSqft",
  "availableDate",
  "leaseTerms",
] as const;
export const displayStatus = (status: string) =>
  statuses.find(
    (value) =>
      value.replace(/\W/g, "").toLowerCase() ===
      status.replace(/\W/g, "").toLowerCase(),
  ) || status;
export const mediaRole = (media: Media) =>
  media.role || (media.kind === "pdf" ? "document" : "photo");
export const tourOrigin = (tour: Pick<Tour, "offering">) =>
  tour.offering === "For lease"
    ? "https://forrent.tours"
    : "https://forsale.tours";
export const offeringForHost = (host: string) =>
  host === "forrent.tours" || host === "www.forrent.tours"
    ? "For lease"
    : "For sale";
export const mediaSrc = (media: Media, width = 1280) =>
  `${media.url}?w=${width}`;
export const mediaSrcSet = (media: Media) => {
  const widths = imageWidths.filter((w) => !media.width || w <= media.width);
  const sources = widths.map((w) => `${mediaSrc(media, w)} ${w}w`);
  if (media.width && !widths.some((w) => w === media.width))
    sources.push(`${media.url} ${media.width}w`);
  return sources.join(", ");
};
