import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker, { boundedBody, validFile } from "../src/index";
import { fromInventory, currentPublic } from '../src/inventory';
import {
  emptyTour,
  embedUrl,
  parseTour,
  publishErrors,
  publicTour,
  type Tour,
  tourOrigin,
} from "../src/model";

const user = {
  id: "agent-one",
  name: "Prime Agent",
  email: "agent@primeamericany.com",
  role: "salesperson",
  tenant_id: "tenant_primeamerica",
};
let sql: DatabaseSync;
let env: Env;
let sourceAllowed = true;
let sourceStatus = "Active";
let sourceOffering = "Residential";
let sourceUpdatedAt = "2026-11-06T12:00:00Z";
const listingId = "11111111-1111-4111-8111-111111111111";
const sourceMediaId = "22222222-2222-4222-8222-222222222222";
function request(
  path: string,
  method = "GET",
  value?: unknown,
  cookie = "owner",
) {
  return new Request(`https://forsale.tours${path}`, {
    method,
    headers: {
      Origin: "https://forsale.tours",
      Cookie: cookie,
      "Content-Type": "application/json",
    },
    body: value === undefined ? undefined : JSON.stringify(value),
  });
}
async function call(
  path: string,
  method = "GET",
  value?: unknown,
  cookie = "owner",
) {
  return worker.fetch(request(path, method, value, cookie), env);
}
beforeEach(() => {
  sourceAllowed = true;
  sourceStatus = "Active";
  sourceOffering = "Residential";
  sourceUpdatedAt = "2026-11-06T12:00:00Z";
  sql = new DatabaseSync(":memory:");
  sql.exec(
    readFileSync(
      new URL("../migrations/0001_tours.sql", import.meta.url),
      "utf8",
    ),
  );
  sql.exec(
    readFileSync(
      new URL("../migrations/0002_inventory_source.sql", import.meta.url),
      "utf8",
    ),
  );
  const objects = new Map<string, Uint8Array>();
  env = {
    PRIME_TENANT_ID: "tenant_primeamerica",
    TOUR_SERVICE_SECRET: "test-service-secret",
    INVENTORY: {
      fetch: vi.fn(async (req: Request) => {
        const path = new URL(req.url).pathname;
        expect(req.headers.get("X-Tour-Service-Secret")).toBe(
          "test-service-secret",
        );
        if (path.startsWith("/api/tour-public/"))
          return Response.json({
            allowed: sourceAllowed,
            status: sourceStatus,
            sourceVersion: "2026-11-06T12:00:00Z",
          });
        if (path.startsWith("/api/tour-source/")) {
          expect(req.headers.get("X-Tenant-Id")).toBe(user.tenant_id);
          return Response.json({
            listing: {
              id: listingId,
              updatedAt: sourceUpdatedAt,
              propertyType: sourceOffering,
              status: "Active",
              data: {
                streetNumber: "1",
                streetName: "Test Lane",
                city: "Queens",
                listPrice: 950000,
                listAgentFullName: user.name,
              },
            },
            media: [
              {
                id: sourceMediaId,
                mediaType: "image/jpeg",
                originalFilename: "photo.jpg",
                sortOrder: 0,
                category: "edited",
                width: 2400,
                height: 1600,
              },
            ],
          });
        }
        if (path.startsWith("/api/tour-media/"))
          return new Response("photo", {
            headers: { "Content-Type": "image/jpeg", ETag: '"source-v1"' },
          });
        return new Response("missing", { status: 404 });
      }),
    },
    DB: {
      prepare(query: string) {
        let values: (string | number | null)[] = [];
        return {
          bind(...args: (string | number | null)[]) {
            values = args;
            return this;
          },
          async first() {
            return sql.prepare(query).get(...values) || null;
          },
          async all() {
            return { results: sql.prepare(query).all(...values) };
          },
          async run() {
            const result = sql.prepare(query).run(...values);
            return { meta: { changes: Number(result.changes) } };
          },
        };
      },
    },
    WORKSPACE: {
      fetch: vi.fn(async (req: Request) => {
        const path = new URL(req.url).pathname;
        if (
          path.startsWith("/api/hr/") &&
          req.headers.get("cookie") === "broker-no-hr"
        )
          return Response.json({ error: "Forbidden" }, { status: 403 });
        if (path === "/api/hr/users") {
          const page = new URL(req.url).searchParams.get("page");
          const users =
            page === "2"
              ? [{ ...user, id: "agent-two", is_active: 1 }]
              : Array.from({ length: 100 }, (_, i) => ({
                  ...user,
                  id: `member-${i}`,
                  is_active: 1,
                }));
          return Response.json({ data: { users, total: 101 } });
        }
        if (path === "/api/hr/users/agent-two")
          return Response.json({
            data: { user: { ...user, id: "agent-two", is_active: 1 } },
          });
        if (path === "/api/hr/users/foreign")
          return Response.json({
            data: {
              user: {
                ...user,
                id: "foreign",
                tenant_id: "other",
                is_active: 1,
              },
            },
          });
        const cookie = req.headers.get("cookie");
        const u =
          cookie === "foreign"
            ? { ...user, tenant_id: "other" }
            : cookie === "other-agent"
              ? { ...user, id: "agent-two" }
              : cookie === "broker" || cookie === "broker-no-hr"
                ? { ...user, id: "broker", role: "broker" }
                : user;
        if (new URL(req.url).pathname.endsWith("/login"))
          return Response.json(
            { data: { user: u } },
            {
              headers: {
                "Set-Cookie":
                  "re_session=test-cookie; HttpOnly; Secure; Path=/",
              },
            },
          );
        return cookie
          ? Response.json({ data: { user: u } })
          : Response.json({ error: "Unauthorized" }, { status: 401 });
      }),
    },
    MEDIA: {
      put: vi.fn(async (key: string, bytes: Uint8Array) => {
        objects.set(key, bytes);
      }),
      delete: vi.fn(async (key: string) => {
        objects.delete(key);
      }),
      get: vi.fn(async (key: string) => {
        const bytes = objects.get(key);
        return bytes
          ? {
              body: new ReadableStream({
                start(c) {
                  c.enqueue(bytes);
                  c.close();
                },
              }),
              size: bytes.length,
              httpEtag: '"test"',
            }
          : null;
      }),
    },
    ASSETS: {
      fetch: vi.fn(
        async () =>
          new Response("shell", { headers: { "Content-Type": "text/plain" } }),
      ),
    },
    PUBLIC_LIMIT: { limit: vi.fn(async () => ({ success: true })) },
    LOGIN_LIMIT: { limit: vi.fn(async () => ({ success: true })) },
  } as Env;
});
afterEach(() => sql.close());
async function internal(
  method = "GET",
  value?: unknown,
  secret = "test-service-secret",
) {
  return worker.fetch(
    new Request(
      `https://admin.forsale.tours/api/internal/inventory/${listingId}`,
      {
        method,
        headers: {
          "X-Tour-Service-Secret": secret,
          "X-User-Id": user.id,
          "X-User-Role": user.role,
          "X-Tenant-Id": user.tenant_id,
          "X-User-Email": user.email,
        },
        body: value === undefined ? undefined : JSON.stringify(value),
      },
    ),
    env,
  );
}
describe("connected Inventory websites", () => {
  it('uses the current Inventory neighborhood on existing public websites as well as fresh imports', async () => {
    const tour = fromInventory({ listing: { id: listingId, updatedAt: 'version', status: 'Active', propertyType: 'Residential', data: { city: 'New York', neighborhood: 'Maspeth' } }, media: [] }, user);
    expect(tour.city).toBe('Maspeth');
    vi.mocked(env.INVENTORY.fetch).mockResolvedValueOnce(Response.json({ allowed: true, status: 'Active', displayLocality: 'Maspeth' }));
    expect(await currentPublic(request('/'), env, { ...tour, city: 'New York' })).toMatchObject({ city: 'Maspeth' });
  });
  it('maps rental availability, monthly rent, floor area and agreement terms from canonical fields', () => {
    const tour = fromInventory({ listing: { id: listingId, updatedAt: 'version', sourceVersion: 'fingerprint', status: 'Active', propertyType: 'ResidentialLease', data: {
      monthlyRent: 3200, listPrice: 900000, bathroomsFull: 2, leaseTerm: '12 Months', availableDate: '2027-01-01',
      lotSizeArea: 0.5, lotSizeUnits: 'Acres', livingArea: 1500, taxAnnualAmount: 6200,
    } }, media: [] }, user);
    expect(tour).toMatchObject({ price: '$3,200', offering: 'For lease', baths: '2', leaseTerms: '12 Months', availableDate: '2027-01-01', lotSqft: '21780', propertyTax: '6200', pricePerSqft: '', sourceVersion: 'fingerprint' });
  });
  it("preserves canonical facts and requires source refresh before publishing", async () => {
    const { tour } = await (
      await internal("POST")
    ).json<{ tour: { id: string; revision: number } }>();
    const detail = await (
      await call(`/api/studio/tours/${tour.id}`)
    ).json<{ tour: { draft: Tour } }>();
    const saved = await call(`/api/studio/tours/${tour.id}`, "PUT", {
      action: "save",
      revision: tour.revision,
      tour: {
        ...detail.tour.draft,
        address: "Unrelated address",
        price: "$1",
        headline: "Presentation headline",
      },
    });
    expect(saved.status).toBe(200);
    const result = await saved.json<{
      tour: { draft: Tour; revision: number };
    }>();
    expect(result.tour.draft.address).toBe("1 Test Lane");
    expect(result.tour.draft.price).toBe("$950,000");
    expect(result.tour.draft.headline).toBe("Presentation headline");
    sourceUpdatedAt = "2026-11-06T13:00:00Z";
    expect(
      (
        await internal("PUT", {
          action: "publish",
          revision: result.tour.revision,
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await call(`/api/studio/tours/${tour.id}`, "PUT", {
          action: "publish",
          revision: result.tour.revision,
          tour: result.tour.draft,
        })
      ).status,
    ).toBe(409);
    const refreshed = await (
      await internal("POST")
    ).json<{ tour: { revision: number } }>();
    expect(
      (
        await internal("PUT", {
          action: "publish",
          revision: refreshed.tour.revision,
        })
      ).status,
    ).toBe(200);
  });
  it("imports references without copying files and reuses one draft", async () => {
    expect((await internal("POST", undefined, "wrong")).status).toBe(404);
    const created = await (
      await internal("POST")
    ).json<{ tour: { id: string; revision: number; editorUrl: string } }>();
    const updated = await (
      await internal("POST")
    ).json<{ tour: { id: string; revision: number } }>();
    expect(updated.tour.id).toBe(created.tour.id);
    expect(updated.tour.revision).toBe(created.tour.revision + 1);
    expect(created.tour.editorUrl).toContain(`/studio/${created.tour.id}`);
    expect(env.MEDIA.put).not.toHaveBeenCalled();
    const draft = await (
      await call(`/api/studio/tours/${created.tour.id}`)
    ).json<{ tour: { draft: Tour } }>();
    expect(draft.tour.draft.media[0]).toMatchObject({
      sourceListingId: listingId,
      url: `/api/inventory-media/${listingId}/${sourceMediaId}`,
      width: 2400,
    });
  });
  it("checks live source permissions for pages, collection, media and inquiries", async () => {
    const { tour } = await (
      await internal("POST")
    ).json<{ tour: { id: string; revision: number; url: string } }>();
    const slug = new URL(tour.url).pathname;
    sourceAllowed = false;
    expect(
      (await internal("PUT", { action: "publish", revision: tour.revision }))
        .status,
    ).toBe(409);
    sourceAllowed = true;
    expect(
      (await internal("PUT", { action: "publish", revision: tour.revision }))
        .status,
    ).toBe(200);
    sourceStatus = "Pending";
    const live = await (await call(`/api/tours${slug}`)).json<{ tour: Tour }>();
    expect(live.tour.standardStatus).toBe("Pending");
    expect(
      (
        await call(
          `/api/inventory-media/${listingId}/${sourceMediaId}`,
          "GET",
          undefined,
          "",
        )
      ).status,
    ).toBe(200);
    sourceAllowed = false;
    expect((await call(`/api/tours${slug}`)).status).toBe(404);
    expect(await (await call("/api/tours")).json()).toEqual({ tours: [] });
    expect(
      (
        await call(
          `/api/inventory-media/${listingId}/${sourceMediaId}`,
          "GET",
          undefined,
          "",
        )
      ).status,
    ).toBe(401);
    expect((await call(`/api/tours${slug}/inquiries`, "POST", {})).status).toBe(
      404,
    );
    // The owner still has an authenticated draft preview and source media access.
    expect(
      (await call(`/api/inventory-media/${listingId}/${sourceMediaId}`)).status,
    ).toBe(200);
  });
  it("publishes rental collections and canonicals on the rental domain", async () => {
    sourceOffering = "ResidentialLease";
    const { tour } = await (
      await internal("POST")
    ).json<{ tour: { revision: number; url: string } }>();
    expect(tour.url).toContain("https://forrent.tours/");
    expect(
      (await internal("PUT", { action: "publish", revision: tour.revision }))
        .status,
    ).toBe(200);
    expect(await (await call("/api/tours")).json()).toEqual({ tours: [] });
    const rentals = await (
      await worker.fetch(new Request("https://forrent.tours/api/tours"), env)
    ).json<{ tours: unknown[] }>();
    expect(rentals.tours).toHaveLength(1);
    expect(
      (
        await worker.fetch(
          new Request(
            `https://forrent.tours/api/tours${new URL(tour.url).pathname}`,
          ),
          env,
        )
      ).status,
    ).toBe(200);
    expect(tourOrigin({ offering: "For lease" })).toBe("https://forrent.tours");
  });
  it("keeps image floorplans out of photos and honors the floorplan section", () => {
    const tour = emptyTour("Floorplan");
    tour.media = [
      {
        id: sourceMediaId,
        url: `/api/media/${sourceMediaId}`,
        kind: "image",
        role: "floorplan",
        caption: "First floor",
        name: "floorplan.png",
      },
    ];
    tour.sections = tour.sections.map((s) => ({
      ...s,
      enabled: s.key === "floorplan",
    }));
    expect(publicTour(parseTour(tour), false).media).toHaveLength(1);
    tour.sections = tour.sections.map((s) => ({
      ...s,
      enabled: s.key === "gallery",
    }));
    expect(publicTour(parseTour(tour), false).media).toHaveLength(0);
    expect(() =>
      parseTour({ ...tour, media: [{ ...tour.media[0], role: "secret" }] }),
    ).toThrow("Invalid media role");
  });
  it("transforms bounded sizes only after publication or editor authorization", async () => {
    const { tour } = await (
      await internal("POST")
    ).json<{ tour: { revision: number } }>();
    const transform = vi.fn();
    const input = vi.fn(() => ({
      transform: (options: unknown) => {
        transform(options);
        return {
          output: async () => ({
            response: () =>
              new Response("optimized", {
                headers: { "Content-Type": "image/webp" },
              }),
          }),
        };
      },
    }));
    Object.assign(env, { IMAGES: { input } });
    const url = `/api/inventory-media/${listingId}/${sourceMediaId}`;
    expect((await call(`${url}?w=640`, "GET", undefined, "")).status).toBe(401);
    expect(input).not.toHaveBeenCalled();
    expect(
      (await internal("PUT", { action: "publish", revision: tour.revision }))
        .status,
    ).toBe(200);
    const image = await call(`${url}?w=640`, "GET", undefined, "");
    expect(await image.text()).toBe("optimized");
    expect(image.headers.get("Cache-Control")).toBe("private, no-store");
    expect(transform).toHaveBeenCalledWith({ width: 640, fit: "scale-down" });
    input.mockImplementation(() => { throw new Error('Images temporarily unavailable'); });
    expect(await (await call(`${url}?w=960`, 'GET', undefined, '')).text()).toBe('photo');
    expect((await call(`${url}?w=641`, "GET", undefined, "")).status).toBe(400);
    sourceAllowed = false;
    input.mockClear();
    expect((await call(`${url}?w=640`, "GET", undefined, "")).status).toBe(401);
    expect(input).not.toHaveBeenCalled();
  });
});
describe("admin domain and project library", () => {
  it("opens the requested admin domain and redirects legacy studio links", async () => {
    const admin = await worker.fetch(
      new Request("https://admin.forsale.tours/"),
      env,
    );
    expect(admin.status).toBe(302);
    expect(admin.headers.get("Location")).toBe(
      "https://admin.forsale.tours/studio",
    );
    expect(admin.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    const old = await worker.fetch(
      new Request("https://forsale.tours/studio/example"),
      env,
    );
    expect(old.headers.get("Location")).toBe(
      "https://admin.forsale.tours/studio/example",
    );
    const robots = await worker.fetch(
      new Request("https://admin.forsale.tours/robots.txt"),
      env,
    );
    expect(await robots.text()).toContain("Disallow: /");
  });
  it("keeps the media library scoped to the project owner and brokerage managers", async () => {
    const row = await ready();
    const owned = await (
      await call("/api/studio/media")
    ).json<{ assets: { tour_id: string; size: number }[] }>();
    expect(owned.assets).toHaveLength(1);
    expect(owned.assets[0]).toMatchObject({ tour_id: row.id, size: 4 });
    expect(
      await (
        await call("/api/studio/media", "GET", undefined, "other-agent")
      ).json(),
    ).toEqual({ assets: [] });
    expect(
      (
        await (
          await call("/api/studio/media", "GET", undefined, "broker")
        ).json<{ assets: unknown[] }>()
      ).assets,
    ).toHaveLength(1);
  });
  it("adds design defaults to older projects while validating new settings", () => {
    const legacy = { ...emptyTour("Legacy") } as Record<string, unknown>;
    for (const key of [
      "headerSize",
      "headerVisible",
      "headerAction",
      "headerActionText",
      "quickLinks",
      "pageLayout",
      "contactPhotoId",
      "yearBuilt",
      "mlsNumber",
      "lotSqft",
      "propertyTax",
      "pricePerSqft",
    ])
      delete legacy[key];
    expect(parseTour(legacy)).toMatchObject({
      headerSize: "Large",
      pageLayout: "Scrolling",
      quickLinks: "Hide",
    });
    expect(() =>
      parseTour({ ...emptyTour("Invalid"), pageLayout: "external" }),
    ).toThrow("Invalid design");
  });
  it("publishes a contact portrait only when the contact section is visible", () => {
    const id = "11111111-1111-1111-1111-111111111111";
    const tour = {
      ...emptyTour("Portrait"),
      contactPhotoId: id,
      media: [
        {
          id,
          url: `/api/media/${id}`,
          kind: "image" as const,
          name: "portrait.jpg",
          caption: "Agent",
        },
      ],
      sections: emptyTour().sections.map((s) => ({
        ...s,
        enabled: s.key === "contact",
      })),
    };
    expect(publicTour(tour, false).media).toHaveLength(1);
    expect(publicTour(tour, true).media).toHaveLength(0);
    expect(publicTour(tour, true).contactPhotoId).toBe("");
    const gallery = { ...tour, sections: emptyTour().sections };
    expect(publicTour(gallery, true).media).toHaveLength(0);
    const hiddenContact = {
      ...gallery,
      sections: gallery.sections.map((s) => ({
        ...s,
        enabled: s.key !== "contact",
      })),
    };
    expect(publicTour(hiddenContact, false).media).toHaveLength(0);
    expect(() => parseTour({ ...tour, coverId: id })).toThrow(
      "separate images",
    );
    expect(() =>
      parseTour({
        ...tour,
        contactPhotoId: "22222222-2222-2222-2222-222222222222",
      }),
    ).toThrow("profile image");
  });
});
async function create() {
  const response = await call("/api/studio/tours", "POST", {
    title: "Test property",
  });
  const { tour } = await response.json<{
    tour: { id: string; draft: Tour; revision: number };
  }>();
  return tour;
}
async function ready() {
  const row = await create();
  const req = new Request(
    `https://forsale.tours/api/studio/tours/${row.id}/media`,
    {
      method: "POST",
      headers: {
        Origin: "https://forsale.tours",
        Cookie: "owner",
        "Content-Type": "image/jpeg",
        "X-File-Name": "photo.jpg",
      },
      body: new Uint8Array([255, 216, 255, 224]),
    },
  );
  const r = await worker.fetch(req, env);
  const { media } = await r.json<{ media: Tour["media"][number] }>();
  row.draft = {
    ...row.draft,
    address: "1 Test Lane",
    city: "Queens",
    coverId: media.id,
    media: [media],
  };
  return row;
}
describe("property tour publication and permissions", () => {
  it("keeps a new draft and its photos private", async () => {
    const row = await ready();
    expect((await call("/api/tours")).status).toBe(200);
    expect(await (await call("/api/tours")).json()).toEqual({ tours: [] });
    expect((await call("/api/tours/test-property")).status).toBe(404);
    expect(
      (await call(row.draft.media[0].url, "GET", undefined, "")).status,
    ).toBe(401);
    expect(
      (
        await call(
          `/api/studio/tours/${row.id}`,
          "GET",
          undefined,
          "other-agent",
        )
      ).status,
    ).toBe(404);
    expect(
      (await call(`/api/studio/tours/${row.id}`, "GET", undefined, "broker"))
        .status,
    ).toBe(200);
  });
  it("publishes a snapshot and does not expose later draft edits", async () => {
    const row = await ready();
    const published = await call(`/api/studio/tours/${row.id}`, "PUT", {
      tour: row.draft,
      revision: 1,
      action: "publish",
    });
    expect(published.status).toBe(200);
    const draft = {
      ...row.draft,
      title: "Private next version",
      contactEmail: "private@primeamericany.com",
    };
    expect(
      (
        await call(`/api/studio/tours/${row.id}`, "PUT", {
          tour: draft,
          revision: 2,
          action: "save",
        })
      ).status,
    ).toBe(200);
    const live = await (
      await call("/api/tours/test-property")
    ).json<{ tour: Tour }>();
    expect(live.tour.title).toBe("Test property");
    expect(live.tour.contactEmail).toBe(user.email);
    expect(
      (await call(row.draft.media[0].url, "GET", undefined, "")).status,
    ).toBe(200);
  });
  it("removes branding from the unbranded API, including the contact section", async () => {
    const row = await ready();
    await call(`/api/studio/tours/${row.id}`, "PUT", {
      tour: row.draft,
      revision: 1,
      action: "publish",
    });
    const { tour } = await (
      await call("/api/tours/test-property?unbranded=1")
    ).json<{ tour: Tour }>();
    expect(tour.contactName).toBe("");
    expect(tour.contactEmail).toBe("");
    expect(tour.contactPhone).toBe("");
    expect(tour.sections.some((s) => s.key === "contact")).toBe(false);
  });
  it("unpublishes the page and blocks previously public media", async () => {
    const row = await ready();
    await call(`/api/studio/tours/${row.id}`, "PUT", {
      tour: row.draft,
      revision: 1,
      action: "publish",
    });
    expect(
      (
        await call(`/api/studio/tours/${row.id}`, "PUT", {
          tour: row.draft,
          revision: 2,
          action: "unpublish",
        })
      ).status,
    ).toBe(200);
    expect((await call("/api/tours/test-property")).status).toBe(404);
    expect(
      (await call(row.draft.media[0].url, "GET", undefined, "")).status,
    ).toBe(401);
  });
  it("rejects stale writes and duplicate published URLs", async () => {
    const one = await ready();
    await call(`/api/studio/tours/${one.id}`, "PUT", {
      tour: one.draft,
      revision: 1,
      action: "publish",
    });
    expect(
      (
        await call(`/api/studio/tours/${one.id}`, "PUT", {
          tour: one.draft,
          revision: 1,
          action: "save",
        })
      ).status,
    ).toBe(409);
    const two = await ready();
    expect(
      (
        await call(`/api/studio/tours/${two.id}`, "PUT", {
          tour: two.draft,
          revision: 1,
          action: "publish",
        })
      ).status,
    ).toBe(409);
  });
  it("rejects foreign tenants, anonymous users, and cross-origin changes", async () => {
    expect(
      (await call("/api/session", "GET", undefined, "foreign")).status,
    ).toBe(403);
    expect((await call("/api/studio/tours", "GET", undefined, "")).status).toBe(
      401,
    );
    const req = request("/api/studio/tours", "POST", { title: "Forgery" });
    req.headers.set("Origin", "https://evil.example");
    expect((await worker.fetch(req, env)).status).toBe(403);
  });
  it("rejects another tour’s media and unsafe asset URLs", async () => {
    const one = await ready();
    const two = await create();
    two.draft.media = one.draft.media;
    two.draft.coverId = one.draft.coverId;
    expect(
      (
        await call(`/api/studio/tours/${two.id}`, "PUT", {
          tour: two.draft,
          revision: 1,
          action: "save",
        })
      ).status,
    ).toBe(400);
    expect(() =>
      parseTour({
        ...one.draft,
        media: [{ ...one.draft.media[0], url: "https://evil.example/a.jpg" }],
      }),
    ).toThrow("Invalid media");
  });
  it("uses a host-only session cookie and restricts the login result to Prime America", async () => {
    const r = await call("/api/login", "POST", {
      email: user.email,
      password: "test",
    });
    expect(r.status).toBe(200);
    expect(r.headers.get("set-cookie")).toContain("SameSite=Lax");
    expect(r.headers.get("set-cookie")).not.toContain("Domain=");
    expect(
      (
        await call(
          "/api/login",
          "POST",
          { email: user.email, password: "test" },
          "foreign",
        )
      ).status,
    ).toBe(403);
  });
});
describe("broker assignment and hidden media", () => {
  it("loads members across Workspace pages and respects denied HR access", async () => {
    const response = await call(
      "/api/studio/members",
      "GET",
      undefined,
      "broker",
    );
    const { members, canAssign } = await response.json<{
      members: { id: string }[];
      canAssign: boolean;
    }>();
    expect(canAssign).toBe(true);
    expect(members).toHaveLength(101);
    expect(members.some((m) => m.id === "agent-two")).toBe(true);
    expect(
      await (
        await call("/api/studio/members", "GET", undefined, "broker-no-hr")
      ).json(),
    ).toEqual({ members: [], canAssign: false });
    const row = await create();
    expect(
      (
        await call(
          `/api/studio/tours/${row.id}`,
          "PUT",
          {
            tour: row.draft,
            revision: 1,
            action: "save",
            owner_id: "agent-two",
          },
          "broker-no-hr",
        )
      ).status,
    ).toBe(403);
  });
  it("lets brokers assign ownership but prevents salesperson reassignment and foreign tenant assignment", async () => {
    const row = await create();
    expect(
      (
        await call(`/api/studio/tours/${row.id}`, "PUT", {
          tour: row.draft,
          revision: 1,
          action: "save",
          owner_id: "agent-two",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(
          `/api/studio/tours/${row.id}`,
          "PUT",
          { tour: row.draft, revision: 1, action: "save", owner_id: "foreign" },
          "broker",
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await call(
          `/api/studio/tours/${row.id}`,
          "PUT",
          {
            tour: row.draft,
            revision: 1,
            action: "save",
            owner_id: "agent-two",
          },
          "broker",
        )
      ).status,
    ).toBe(200);
    expect(
      (await call(`/api/studio/tours/${row.id}`, "GET", undefined, "owner"))
        .status,
    ).toBe(404);
    expect(
      (
        await call(
          `/api/studio/tours/${row.id}`,
          "GET",
          undefined,
          "other-agent",
        )
      ).status,
    ).toBe(200);
  });
  it("withholds a PDF from public APIs and media downloads when the documents section is hidden", async () => {
    const row = await ready();
    const req = new Request(
      `https://forsale.tours/api/studio/tours/${row.id}/media`,
      {
        method: "POST",
        headers: {
          Origin: "https://forsale.tours",
          Cookie: "owner",
          "Content-Type": "application/pdf",
          "X-File-Name": "private.pdf",
        },
        body: "%PDF-1.7 test",
      },
    );
    const { media } = await (
      await worker.fetch(req, env)
    ).json<{ media: Tour["media"][number] }>();
    row.draft.media.push(media);
    row.draft.sections = row.draft.sections.map((s) =>
      s.key === "floorplan" ? { ...s, enabled: false } : s,
    );
    expect(
      (
        await call(`/api/studio/tours/${row.id}`, "PUT", {
          tour: row.draft,
          revision: 1,
          action: "publish",
        })
      ).status,
    ).toBe(200);
    const { tour } = await (
      await call("/api/tours/test-property")
    ).json<{ tour: Tour }>();
    expect(tour.media.some((m) => m.id === media.id)).toBe(false);
    expect((await call(media.url, "GET", undefined, "")).status).toBe(401);
    expect((await call(media.url)).status).toBe(200);
  });
});
describe("durable property inquiries", () => {
  it("requires consent, stores a submission once, and limits inbox access to its owner or broker", async () => {
    const row = await ready();
    await call(`/api/studio/tours/${row.id}`, "PUT", {
      tour: row.draft,
      revision: 1,
      action: "publish",
    });
    const inquiry = {
      id: crypto.randomUUID(),
      name: "Visitor",
      email: "visitor@example.com",
      phone: "",
      message: "Please arrange a visit.",
      consent: false,
    };
    expect(
      (await call("/api/tours/test-property/inquiries", "POST", inquiry, ""))
        .status,
    ).toBe(400);
    inquiry.consent = true;
    expect(
      (await call("/api/tours/test-property/inquiries", "POST", inquiry, ""))
        .status,
    ).toBe(200);
    await call("/api/tours/test-property/inquiries", "POST", inquiry, "");
    expect(
      sql.prepare("SELECT COUNT(*) AS total FROM inquiries").get()?.total,
    ).toBe(1);
    expect(
      await (
        await call("/api/studio/inquiries", "GET", undefined, "other-agent")
      ).json(),
    ).toEqual({ inquiries: [] });
    expect(
      (
        await call(
          `/api/studio/inquiries/${inquiry.id}`,
          "PATCH",
          undefined,
          "other-agent",
        )
      ).status,
    ).toBe(404);
    expect(
      (await call(`/api/studio/inquiries/${inquiry.id}`, "PATCH")).status,
    ).toBe(200);
    expect(sql.prepare("SELECT status FROM inquiries").get()?.status).toBe(
      "read",
    );
  });
  it("does not accept inquiries on an unpublished draft", async () => {
    await create();
    expect(
      (
        await call(
          "/api/tours/test-property/inquiries",
          "POST",
          { name: "A" },
          "",
        )
      ).status,
    ).toBe(404);
  });
});
describe("media and boundary validation", () => {
  it("rejects a disguised executable or SVG and enforces a streamed byte limit", async () => {
    expect(validFile(new TextEncoder().encode("<svg/>"), "image/png")).toBe(
      false,
    );
    expect(
      validFile(new TextEncoder().encode("%PDF-1.7"), "application/pdf"),
    ).toBe(true);
    await expect(
      boundedBody(
        new Request("https://forsale.tours", { method: "POST", body: "12345" }),
        4,
      ),
    ).rejects.toBeInstanceOf(Response);
  });
  it("normalizes trusted embeds and rejects host lookalikes or arbitrary frames", () => {
    expect(embedUrl("https://youtu.be/abcdefghijk", "video")).toBe(
      "https://www.youtube-nocookie.com/embed/abcdefghijk",
    );
    expect(
      embedUrl("https://youtube.com.evil.example/watch?v=abcdefghijk", "video"),
    ).toBe("");
    expect(embedUrl("javascript:alert(1)", "video")).toBe("");
    expect(embedUrl("https://my.matterport.com/show/?m=AbC123", "tour")).toBe(
      "https://my.matterport.com/show/?m=AbC123",
    );
  });
  it("allows incomplete drafts but requires publishing essentials", () => {
    const tour = emptyTour("A place");
    expect(parseTour(tour).title).toBe("A place");
    expect(publishErrors(tour)).toHaveLength(3);
    expect(() => parseTour({ ...tour, slug: "studio" })).toThrow();
    expect(() =>
      parseTour({
        ...tour,
        sections: [...tour.sections.slice(0, 5), tour.sections[0]],
      }),
    ).toThrow("Duplicate sections");
  });
});
