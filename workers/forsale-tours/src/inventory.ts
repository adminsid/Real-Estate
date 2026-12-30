import {
  emptyTour,
  displayStatus,
  type Tour,
  type User,
  type Media,
} from "./model";

export interface Source {
  listing: {
    id: string;
    updatedAt: string;
    sourceVersion?: string;
    propertyType: string;
    status: string;
    data: Record<string, unknown>;
  };
  media: {
    id: string;
    mediaType: string;
    originalFilename: string;
    sortOrder: number;
    role?: Media["role"];
    width?: number;
    height?: number;
    category: string;
  }[];
}
export async function inventory(
  request: Request,
  env: Env,
  path: string,
  user?: User,
) {
  const headers = new Headers({
    "X-Tour-Service-Secret": env.TOUR_SERVICE_SECRET,
  });
  if (user) {
    headers.set("X-User-Id", user.id);
    headers.set("X-User-Role", user.role);
    headers.set("X-Tenant-Id", user.tenant_id);
    headers.set("X-User-Email", user.email);
  }
  const url = new URL(request.url);
  return env.INVENTORY.fetch(
    new Request(`https://inventory.internal${path}${url.search}`, { headers }),
  );
}
export async function currentPublic(
  request: Request,
  env: Env,
  tour: Tour,
): Promise<Tour | null> {
  if (!tour.sourceListingId) return tour;
  const response = await inventory(
    request,
    env,
    `/api/tour-public/${encodeURIComponent(tour.sourceListingId)}`,
  );
  if (!response.ok) return null;
  const state = await response.json<{
    allowed: boolean;
    status: string;
    sourceVersion: string;
    displayLocality?: string;
  }>();
  if (!state.allowed) return null;
  return {
    ...tour,
    standardStatus: displayStatus(state.status || tour.standardStatus),
    city: state.displayLocality || tour.city,
  };
}
export function fromInventory(
  source: Source,
  user: User,
  previous?: Tour,
): Tour {
  const data = source.listing.data;
  const text = (key: string) => (data[key] == null ? "" : String(data[key]));
  const address =
    text("fullAddress") ||
    [
      text("streetNumber"),
      text("streetName"),
      text("streetSuffix"),
      text("unitNumber"),
    ]
      .filter(Boolean)
      .join(" ");
  const title = address || text("listingName") || "Property";
  const tour = previous || emptyTour(title);
  const media: Media[] = source.media
    .filter(
      (m) =>
        m.mediaType.startsWith("image/") || m.mediaType === "application/pdf",
    )
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((m) => ({
      id: m.id,
      sourceListingId: source.listing.id,
      url: `/api/inventory-media/${source.listing.id}/${m.id}`,
      name: m.originalFilename,
      caption: "",
      kind: m.mediaType === "application/pdf" ? "pdf" : "image",
      role:
        m.role || (m.mediaType === "application/pdf" ? "document" : "photo"),
      ...(m.width ? { width: m.width } : {}),
      ...(m.height ? { height: m.height } : {}),
    }));
  const previousMedia = new Map(tour.media.map((m) => [m.id, m]));
  const nextMedia = media.map((m) => ({
    ...m,
    caption: previousMedia.get(m.id)?.caption || m.caption,
  }));
  const ownMedia = tour.media.filter((m) => !m.sourceListingId);
  const allMedia = [...nextMedia, ...ownMedia];
  const listingType = (
    source.listing.propertyType || text("propertyType")
  ).toLowerCase();
  const rental = /lease|rent/.test(listingType);
  const price = rental && Number(data.monthlyRent) > 0 ? data.monthlyRent : data.listPrice;
  const money = (value: unknown) => value !== undefined && value !== null && value !== '' && Number.isFinite(Number(value))
    ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(Number(value)) : '';
  const lotArea = Number(data.lotSizeArea);
  return {
    ...tour,
    title: previous?.title || title,
    address,
    city: text("neighborhood") || text("city"),
    state: text("stateOrProvince") || "NY",
    zip: text("postalCode"),
    sourceListingId: source.listing.id,
    sourceVersion: source.listing.sourceVersion || source.listing.updatedAt,
    description: previous?.description || text("publicRemarks"),
    price: money(price),
    offering: rental ? "For lease" : "For sale",
    propertyType:
      text("propertySubtype") || text("propertyType") || tour.propertyType,
    standardStatus: displayStatus(
      source.listing.status || text("standardStatus") || tour.standardStatus,
    ),
    beds: text("bedroomsTotal"),
    baths: text("bathroomsTotalInteger") || text("bathroomsFull"),
    sqft: text("livingArea"),
    yearBuilt: text("yearBuilt"),
    mlsNumber: text("mlsNumber"),
    leaseTerms: text("leaseTerm"),
    availableDate: text("availableDate"),
    lotSqft: Number.isFinite(lotArea) && lotArea > 0 ? String(data.lotSizeUnits === 'Acres' ? Math.round(lotArea * 43560) : lotArea) : '',
    propertyTax: text("taxAnnualAmount") || text("taxesAnnual"),
    pricePerSqft: !rental && Number(data.livingArea) > 0 && Number(price) > 0 ? money(Number(price) / Number(data.livingArea)) : '',
    contactName: text("listAgentFullName") || tour.contactName || user.name,
    contactEmail: text("listAgentEmail") || tour.contactEmail || user.email,
    contactPhone: text("listAgentDirectPhone") || tour.contactPhone,
    media: allMedia,
    coverId: allMedia.some((m) => m.id === tour.coverId)
      ? tour.coverId
      : nextMedia.find((m) => m.kind === "image" && m.role === "photo")?.id ||
        "",
  };
}
