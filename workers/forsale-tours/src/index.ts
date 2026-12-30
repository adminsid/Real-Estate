import {
  emptyTour,
  parseTour,
  publicTour,
  publishErrors,
  type Tour,
  type User,
  imageWidths,
  tourOrigin,
  offeringForHost,
  linkedFactKeys,
} from "./model";

import {
  inventory,
  currentPublic,
  fromInventory,
  type Source,
} from "./inventory";

interface Row {
  id: string;
  owner_id: string;
  draft_json: string;
  published_json: string | null;
  published_slug: string | null;
  revision: number;
  published_at: string | null;
  updated_at: string;
}
interface Asset {
  id: string;
  tour_id: string;
  object_key: string;
  name: string;
  mime: string;
  size: number;
}
const manager = (user: User) => ["admin", "broker"].includes(user.role);
const canEdit = (user: User, row: Row) =>
  manager(user) || user.id === row.owner_id;
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
function fail(message: string, status = 400): never {
  throw json({ error: message }, status);
}
function record(row: Row) {
  return {
    id: row.id,
    owner_id: row.owner_id,
    draft: JSON.parse(row.draft_json),
    revision: row.revision,
    published_slug: row.published_slug,
    published_at: row.published_at,
    updated_at: row.updated_at,
    isPublished: Boolean(row.published_json),
  };
}
export async function boundedBody(
  request: Request,
  limit: number,
): Promise<Uint8Array> {
  if (Number(request.headers.get("content-length") || 0) > limit)
    fail("File or request is too large", 413);
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        await reader.cancel();
        fail("File or request is too large", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}
async function body(request: Request): Promise<Record<string, unknown>> {
  try {
    const value: unknown = JSON.parse(
      new TextDecoder().decode(await boundedBody(request, 150000)),
    );
    if (!value || typeof value !== "object" || Array.isArray(value))
      fail("Invalid request");
    return value as Record<string, unknown>;
  } catch (e) {
    if (e instanceof Response) throw e;
    return fail("Invalid JSON");
  }
}
export function validFile(bytes: Uint8Array, mime: string): boolean {
  const start = new TextDecoder().decode(bytes.slice(0, 12));
  return (
    (mime === "image/jpeg" &&
      bytes[0] === 255 &&
      bytes[1] === 216 &&
      bytes[2] === 255) ||
    (mime === "image/png" && bytes[0] === 137 && start.slice(1, 4) === "PNG") ||
    (mime === "image/webp" &&
      start.startsWith("RIFF") &&
      start.slice(8) === "WEBP") ||
    (mime === "application/pdf" && start.startsWith("%PDF-"))
  );
}
async function workspace(
  request: Request,
  env: Env,
  path: string,
  payload?: Uint8Array,
) {
  const headers = new Headers({
    Cookie: request.headers.get("cookie") || "",
    Origin: "https://workspace.primeamericany.com",
    "Content-Type": "application/json",
  });
  return env.WORKSPACE.fetch(
    new Request(`https://workspace.primeamericany.com${path}`, {
      method: payload ? "POST" : "GET",
      headers,
      body: payload ? new TextDecoder().decode(payload) : undefined,
    }),
  );
}
async function userFor(request: Request, env: Env): Promise<User> {
  const response = await workspace(request, env, "/api/auth/me");
  if (!response.ok)
    fail("Sign in with your Prime America Workspace account", 401);
  const value = await response.json<{ data?: { user?: User } }>();
  const user = value.data?.user;
  if (
    !user ||
    user.tenant_id !== env.PRIME_TENANT_ID ||
    !["admin", "broker", "salesperson"].includes(user.role)
  )
    fail(
      "This studio is available to Prime America salespersons, brokers, and administrators",
      403,
    );
  return user;
}
async function tourFor(id: string, env: Env, user: User) {
  const row = await env.DB.prepare("SELECT * FROM tours WHERE id=?")
    .bind(id)
    .first<Row>();
  if (!row || !canEdit(user, row)) fail("Tour not found", 404);
  return row;
}
async function imageResponse(
  request: Request,
  env: Env,
  response: Response,
  cacheId: string,
  floorplan = false,
) {
  const url = new URL(request.url);
  if (!url.searchParams.has("w") || !response.ok || !response.body)
    return response;
  const width = Number(url.searchParams.get("w"));
  if (
    !imageWidths.includes(width as (typeof imageWidths)[number]) ||
    !response.headers.get("content-type")?.startsWith("image/")
  )
    fail("Invalid image size");
  if (!env.IMAGES) return response;
  const accepted = (request.headers.get('accept') || '').toLowerCase().split(',').map(part => part.trim().split(';'))
    .filter(([, ...params]) => !params.some(param => /^\s*q\s*=\s*0(?:\.0*)?\s*$/.test(param))).map(([type]) => type.trim());
  const format = floorplan ? "image/png" : accepted.includes("image/avif")
    ? "image/avif"
    : accepted.includes("image/webp")
      ? "image/webp"
      : "image/jpeg";
  try {
  const etag = response.headers.get("etag");
  // ponytail: only cache immutable sources identified by ETag; a missing validator still transforms safely.
  const cache =
    etag && typeof caches !== "undefined"
      ? await caches.open("tour-image-derivatives")
      : null;
  const key = new Request(
    `${url.origin}/__derivative/${cacheId}/${encodeURIComponent(etag || "")}/${width}/${format.slice(6)}`,
  );
  let output = await cache?.match(key);
  if (!output) {
    output = (
      await env.IMAGES.input(response.clone().body!)
        .transform({ width, fit: "scale-down" })
        .output({ format, quality: floorplan ? 100 : 88 })
    ).response();
    const headers = new Headers(output.headers);
    headers.set("Cache-Control", "public, max-age=31536000");
    if (cache)
      await cache.put(key, new Response(output.clone().body, { headers }));
  }
  const headers = new Headers(output.headers);
  headers.set("Cache-Control", "private, no-store");
  headers.set("Vary", "Accept");
  return new Response(output.body, { headers });
  } catch {
    console.error('Tour image transformation unavailable; serving authorized original');
    return response;
  }
}
async function website(row: Row, request: Request, env: Env) {
  const tour = JSON.parse(row.published_json || row.draft_json) as Tour;
  return {
    id: row.id,
    url: `${tourOrigin(tour)}/${row.published_slug || tour.slug}`,
    previewUrl: `https://admin.forsale.tours/preview/${row.id}`,
    studioUrl: `https://admin.forsale.tours/studio/${row.id}`,
    editorUrl: `https://admin.forsale.tours/studio/${row.id}`,
    isPublished: Boolean(row.published_json),
    isAvailable: Boolean(row.published_json && await currentPublic(request, env, tour)),
    sourceVersion: (JSON.parse(row.draft_json) as Tour).sourceVersion,
    publishedSourceVersion: row.published_json ? tour.sourceVersion : null,
    revision: row.revision,
  };
}
async function sourceFor(
  request: Request,
  env: Env,
  id: string,
  user: User,
): Promise<Source> {
  const response = await inventory(
    request,
    env,
    `/api/tour-source/${id}`,
    user,
  );
  if (!response.ok)
    fail("Unable to access this Inventory listing", response.status);
  return response.json<Source>();
}
async function importListing(
  request: Request,
  env: Env,
  id: string,
  user: User,
) {
  const source = await sourceFor(request, env, id, user);
  const row = await env.DB.prepare(
    "SELECT * FROM tours WHERE json_extract(draft_json,'$.sourceListingId')=?",
  )
    .bind(id)
    .first<Row>();
  if (row && !canEdit(user, row))
    fail("This listing website belongs to another agent", 403);
  const tour = fromInventory(
    source,
    user,
    row ? JSON.parse(row.draft_json) : undefined,
  );
  if (row) {
    const updated = await env.DB.prepare(
      "UPDATE tours SET draft_json=?,revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND revision=?",
    )
      .bind(JSON.stringify(tour), row.id, row.revision)
      .run();
    if (!updated.meta.changes) fail('Website changed while refreshing. Reload and review your draft.', 409);
    return tourFor(row.id, env, user);
  }
  const tourId = crypto.randomUUID();
  tour.slug = `${(tour.slug || "property").slice(0, 71).replace(/-$/, "")}-${tourId.slice(0, 8)}`;
  await env.DB.prepare(
    "INSERT INTO tours(id,owner_id,draft_json) VALUES(?,?,?)",
  )
    .bind(tourId, user.id, JSON.stringify(tour))
    .run();
  return tourFor(tourId, env, user);
}
async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  const internal = path.match(
    /^\/api\/internal\/inventory\/([A-Za-z0-9_-]{1,128})$/,
  );
  if (internal) {
    const supplied = request.headers.get("X-Tour-Service-Secret");
    if (!env.TOUR_SERVICE_SECRET || !supplied) fail("Not found", 404);
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(env.TOUR_SERVICE_SECRET),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign", "verify"],
    );
    const signature = await crypto.subtle.sign(
      "HMAC",
      key,
      encoder.encode(env.TOUR_SERVICE_SECRET),
    );
    if (
      !(await crypto.subtle.verify(
        "HMAC",
        key,
        signature,
        encoder.encode(supplied),
      ))
    )
      fail("Not found", 404);
    const user: User = {
      id: request.headers.get("X-User-Id") || "",
      role: request.headers.get("X-User-Role") || "",
      tenant_id: request.headers.get("X-Tenant-Id") || "",
      name: request.headers.get("X-User-Name") || "",
      email: request.headers.get("X-User-Email") || "",
    };
    if (
      !user.id ||
      user.tenant_id !== env.PRIME_TENANT_ID ||
      !["admin", "broker", "salesperson"].includes(user.role)
    )
      fail("Forbidden", 403);
    const id = internal[1];
    const source = await sourceFor(request, env, id, user);
    if (method === "POST")
      return json({
        tour: await website(await importListing(request, env, id, user), request, env),
      });
    const row = await env.DB.prepare(
      "SELECT * FROM tours WHERE json_extract(draft_json,'$.sourceListingId')=?",
    )
      .bind(id)
      .first<Row>();
    if (!row) return json({ tour: null });
    if (!canEdit(user, row)) fail("Forbidden", 403);
    if (method === "GET") return json({ tour: { ...await website(row, request, env),
      needsRefresh: (JSON.parse(row.draft_json) as Tour).sourceVersion !== (source.listing.sourceVersion || source.listing.updatedAt) } });
    if (method !== "PUT") fail("Method not allowed", 405);
    const input = await body(request);
    if (input.revision !== row.revision)
      fail("Website changed. Reload before publishing.", 409);
    if (!["publish", "unpublish"].includes(String(input.action)))
      fail("Invalid action");
    const tour = JSON.parse(row.draft_json) as Tour;
    if (input.action === "publish") {
      if ((source.listing.sourceVersion || source.listing.updatedAt) !== tour.sourceVersion)
        fail(
          "Inventory changed. Refresh the website draft and review before publishing.",
          409,
        );
      if (!(await currentPublic(request, env, tour)))
        fail(
          "Confirm marketing authority and public visibility in Inventory before publishing",
          409,
        );
      const errors = publishErrors(tour);
      if (errors.length) fail(errors.join(" "));
      const conflict = await env.DB.prepare(
        "SELECT id FROM tours WHERE published_slug=? AND id!=?",
      )
        .bind(tour.slug, row.id)
        .first();
      if (conflict) fail("This property URL is already in use", 409);
    }
    const result = await env.DB.prepare(
      "UPDATE tours SET published_json=?,published_slug=?,published_at=?,revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND revision=?",
    )
      .bind(
        input.action === "publish" ? row.draft_json : null,
        input.action === "publish" ? tour.slug : null,
        input.action === "publish" ? new Date().toISOString() : null,
        row.id,
        row.revision,
      )
      .run();
    if (!result.meta.changes)
      fail("Website changed. Reload before publishing.", 409);
    return json({ tour: await website(await tourFor(row.id, env, user), request, env) });
  }
  if (url.hostname === "admin.forsale.tours" && path === "/")
    return Response.redirect("https://admin.forsale.tours/studio", 302);
  if (
    ["forsale.tours", "forrent.tours"].includes(url.hostname) &&
    (path.startsWith("/studio") || path.startsWith("/preview/"))
  )
    return Response.redirect(
      `https://admin.forsale.tours${path}${url.search}`,
      302,
    );
  if (["www.forsale.tours", "www.forrent.tours"].includes(url.hostname))
    return Response.redirect(
      `https://${url.hostname.slice(4)}${path}${url.search}`,
      301,
    );
  if (!["GET", "HEAD", "POST", "PUT", "PATCH"].includes(method))
    return json({ error: "Method not allowed" }, 405);
  if (
    ["POST", "PUT", "PATCH"].includes(method) &&
    request.headers.get("origin") !== url.origin
  )
    fail("Request origin is not allowed", 403);
  if (path === "/api/health") {
    await env.DB.prepare("SELECT id FROM tours LIMIT 1").first();
    return json({ status: "ok", service: "forsale-tours" });
  }
  if (path === "/api/login" && method === "POST") {
    const limit = await env.LOGIN_LIMIT.limit({
      key: request.headers.get("cf-connecting-ip") || "unknown",
    });
    if (!limit.success) fail("Too many attempts. Try again in a minute.", 429);
    const bytes = await boundedBody(request, 4096);
    const response = await workspace(request, env, "/api/auth/login", bytes);
    const result = await response.json<{
      data?: { user?: User };
      error?: string;
    }>();
    if (!response.ok)
      return json(
        { error: result.error || "Unable to sign in" },
        response.status,
      );
    const user = result.data?.user;
    if (
      !user ||
      user.tenant_id !== env.PRIME_TENANT_ID ||
      !["admin", "broker", "salesperson"].includes(user.role)
    )
      fail(
        "Your account does not have access to the Prime America studio",
        403,
      );
    const cookie = response.headers
      .get("set-cookie")
      ?.match(/(?:^|[, ]+)re_session=([^;]+)/)?.[1];
    if (!cookie) fail("The Workspace did not return a session", 502);
    return new Response(JSON.stringify({ user }), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Set-Cookie": `re_session=${cookie}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800`,
      },
    });
  }
  if (path === "/api/logout" && method === "POST")
    return new Response("{}", {
      headers: {
        "Content-Type": "application/json",
        "Set-Cookie":
          "re_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0",
      },
    });
  if (path === "/api/session")
    return json({ user: await userFor(request, env) });
  if (path === "/api/tours" && method === "GET") {
    const rows = await env.DB.prepare(
      "SELECT id,published_json,published_at FROM tours WHERE published_json IS NOT NULL ORDER BY published_at DESC",
    ).all<{ id: string; published_json: string; published_at: string }>();
    return json({
      tours: (
        await Promise.all(
          rows.results.map(async (r) => {
            const tour = await currentPublic(
              request,
              env,
              JSON.parse(r.published_json),
            );
            return tour && tour.offering === offeringForHost(url.hostname)
              ? {
                  id: r.id,
                  tour: publicTour(tour, url.searchParams.has("unbranded")),
                  published_at: r.published_at,
                }
              : null;
          }),
        )
      ).filter(Boolean),
    });
  }
  const publicMatch = path.match(/^\/api\/tours\/([a-z0-9-]+)$/);
  if (publicMatch && method === "GET") {
    const row = await env.DB.prepare(
      "SELECT published_json,published_at FROM tours WHERE published_slug=? AND published_json IS NOT NULL",
    )
      .bind(publicMatch[1])
      .first<{ published_json: string; published_at: string }>();
    if (!row) fail("This property tour is not available", 404);
    const tour = await currentPublic(
      request,
      env,
      JSON.parse(row.published_json),
    );
    if (!tour || tour.offering !== offeringForHost(url.hostname))
      fail("This property tour is not available", 404);
    return json({
      tour: publicTour(tour, url.searchParams.has("unbranded")),
      published_at: row.published_at,
    });
  }
  const inquiryMatch = path.match(/^\/api\/tours\/([a-z0-9-]+)\/inquiries$/);
  if (inquiryMatch && method === "POST") {
    const limit = await env.PUBLIC_LIMIT.limit({
      key: request.headers.get("cf-connecting-ip") || "unknown",
    });
    if (!limit.success)
      fail("Please wait a minute before submitting another inquiry", 429);
    const input = await body(request);
    if (input.website) return json({ received: true });
    const row = await env.DB.prepare(
      "SELECT id,published_json FROM tours WHERE published_slug=? AND published_json IS NOT NULL",
    )
      .bind(inquiryMatch[1])
      .first<{ id: string; published_json: string }>();
    if (!row) fail("Tour not found", 404);
    const current = await currentPublic(
      request,
      env,
      JSON.parse(row.published_json),
    );
    if (!current || current.offering !== offeringForHost(url.hostname))
      fail("Tour not found", 404);
    for (const key of ["name", "email", "message"])
      if (
        typeof input[key] !== "string" ||
        !(input[key] as string).trim() ||
        (input[key] as string).length > (key === "message" ? 4000 : 200)
      )
        fail("Enter your name, email, and message");
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(input.email)) ||
      input.consent !== true
    )
      fail("Enter a valid email and agree to be contacted about this property");
    if (
      input.phone !== undefined &&
      (typeof input.phone !== "string" || input.phone.length > 80)
    )
      fail("Invalid phone number");
    if (typeof input.id !== "string" || !/^[a-f0-9-]{36}$/.test(input.id))
      fail("Invalid submission ID");
    await env.DB.prepare(
      "INSERT OR IGNORE INTO inquiries(id,tour_id,name,email,phone,message,consent) VALUES(?,?,?,?,?,?,1)",
    )
      .bind(
        input.id,
        row.id,
        String(input.name).trim(),
        String(input.email).trim().toLowerCase(),
        input.phone || "",
        String(input.message).trim(),
      )
      .run();
    return json({ received: true });
  }
  const inventoryMedia = path.match(
    /^\/api\/inventory-media\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})$/,
  );
  if (inventoryMedia && ["GET", "HEAD"].includes(method)) {
    const row = await env.DB.prepare(
      "SELECT * FROM tours WHERE json_extract(draft_json,'$.sourceListingId')=?",
    )
      .bind(inventoryMedia[1])
      .first<Row>();
    if (!row) fail("Media not found", 404);
    const current = row.published_json
      ? await currentPublic(request, env, JSON.parse(row.published_json))
      : null;
    const published = current ? publicTour(current, false) : null;
    const isPublic = published?.media.some(
      (m) =>
        m.id === inventoryMedia[2] && m.sourceListingId === inventoryMedia[1],
    );
    let user: User | undefined;
    if (!isPublic) {
      user = await userFor(request, env);
      if (!canEdit(user, row)) fail("Media not found", 404);
      const draft = JSON.parse(row.draft_json) as Tour;
      if (
        !draft.media.some(
          (m) =>
            m.id === inventoryMedia[2] &&
            m.sourceListingId === inventoryMedia[1],
        )
      )
        fail("Media not found", 404);
    }
    let response = await inventory(
      request,
      env,
      `/api/tour-media/${inventoryMedia[1]}/${inventoryMedia[2]}`,
      user,
    );
    if (method !== "HEAD")
      response = await imageResponse(
        request,
        env,
        response,
        `${inventoryMedia[1]}/${inventoryMedia[2]}`,
        ((isPublic ? published : JSON.parse(row.draft_json) as Tour)?.media || []).find(m => m.id === inventoryMedia[2])?.role === 'floorplan',
      );
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "private, no-store");
    return new Response(method === "HEAD" ? null : response.body, {
      status: response.status,
      headers,
    });
  }
  const mediaMatch = path.match(/^\/api\/media\/([a-f0-9-]{36})$/);
  if (mediaMatch && ["GET", "HEAD"].includes(method)) {
    const asset = await env.DB.prepare("SELECT * FROM assets WHERE id=?")
      .bind(mediaMatch[1])
      .first<Asset>();
    if (!asset) fail("Media not found", 404);
    const row = await env.DB.prepare("SELECT * FROM tours WHERE id=?")
      .bind(asset.tour_id)
      .first<Row>();
    const current = row?.published_json
      ? await currentPublic(request, env, JSON.parse(row.published_json))
      : null;
    const published = current ? publicTour(current, false) : null;
    const isPublic = published?.media.some((m) => m.id === asset.id);
    if (!isPublic) {
      const user = await userFor(request, env);
      if (!row || !canEdit(user, row)) fail("Media not found", 404);
    }
    const object = await env.MEDIA.get(asset.object_key);
    if (!object) fail("Media not found", 404);
    const headers = new Headers({
      "Content-Type": asset.mime,
      "Content-Length": String(object.size),
      ETag: object.httpEtag,
      "Cache-Control": "private, no-store",
      "Content-Disposition": `${asset.mime === "application/pdf" ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(asset.name)}`,
    });
    const response = new Response(method === "HEAD" ? null : object.body, {
      headers,
    });
    return method === "HEAD"
      ? response
      : imageResponse(request, env, response, asset.id, ((isPublic ? published : JSON.parse(row!.draft_json) as Tour)?.media || []).find(m => m.id === asset.id)?.role === 'floorplan');
  }
  if (path.startsWith("/api/studio")) {
    const user = await userFor(request, env);
    const importMatch = path.match(
      /^\/api\/studio\/import\/([A-Za-z0-9_-]{1,128})$/,
    );
    if (importMatch && method === "POST")
      return json({
        tour: record(await importListing(request, env, importMatch[1], user)),
      });
    if (path === "/api/studio/media" && method === "GET") {
      const manager = ["admin", "broker"].includes(user.role);
      const assets = await env.DB.prepare(
        `SELECT a.id,a.tour_id,a.name,a.mime,a.size,json_extract(t.draft_json,'$.title') AS title FROM assets a JOIN tours t ON t.id=a.tour_id ${manager ? "" : "WHERE t.owner_id=?"} ORDER BY a.created_at DESC,a.id DESC LIMIT 5000`,
      )
        .bind(...(manager ? [] : [user.id]))
        .all();
      return json({ assets: assets.results });
    }
    if (path === "/api/studio/members" && method === "GET") {
      if (!manager(user)) fail("Broker or administrator access required", 403);
      const members: (User & { is_active: number })[] = [];
      for (let page = 1; page <= 50; page++) {
        const response = await workspace(
          request,
          env,
          `/api/hr/users?limit=100&page=${page}`,
        );
        if (response.status === 403)
          return json({ members: [], canAssign: false });
        if (!response.ok)
          fail("Unable to load the Workspace team", response.status);
        const result = await response.json<{
          data: { users: (User & { is_active: number })[]; total: number };
        }>();
        if (result.data.total > 5000)
          fail("The Workspace team is too large to load", 400);
        members.push(...result.data.users);
        if (page * 100 >= result.data.total || result.data.users.length === 0)
          break;
      }
      return json({
        canAssign: true,
        members: members
          .filter(
            (u) =>
              u.is_active &&
              u.tenant_id === env.PRIME_TENANT_ID &&
              ["admin", "broker", "salesperson"].includes(u.role),
          )
          .map((u) => ({ id: u.id, name: u.name, email: u.email })),
      });
    }
    if (path === "/api/studio/tours" && method === "GET") {
      const rows = manager(user)
        ? await env.DB.prepare(
            "SELECT * FROM tours ORDER BY updated_at DESC",
          ).all<Row>()
        : await env.DB.prepare(
            "SELECT * FROM tours WHERE owner_id=? ORDER BY updated_at DESC",
          )
            .bind(user.id)
            .all<Row>();
      return json({ tours: rows.results.map(record) });
    }
    if (path === "/api/studio/tours" && method === "POST") {
      const input = await body(request);
      if (
        typeof input.title !== "string" ||
        !input.title.trim() ||
        input.title.length > 200
      )
        fail("Enter a property title");
      const id = crypto.randomUUID();
      const tour = emptyTour(input.title.trim());
      tour.slug = tour.slug || `property-${id.slice(0, 8)}`;
      tour.contactName = user.name;
      tour.contactEmail = user.email;
      await env.DB.prepare(
        "INSERT INTO tours(id,owner_id,draft_json) VALUES(?,?,?)",
      )
        .bind(id, user.id, JSON.stringify(tour))
        .run();
      return json({ tour: record(await tourFor(id, env, user)) }, 201);
    }
    if (path === "/api/studio/inquiries" && method === "GET") {
      const query =
        "SELECT i.*,t.draft_json FROM inquiries i JOIN tours t ON i.tour_id=t.id";
      const rows = manager(user)
        ? await env.DB.prepare(
            `${query} ORDER BY i.created_at DESC LIMIT 500`,
          ).all()
        : await env.DB.prepare(
            `${query} WHERE t.owner_id=? ORDER BY i.created_at DESC LIMIT 500`,
          )
            .bind(user.id)
            .all();
      return json({
        inquiries: rows.results.map((r) => {
          const { draft_json, ...rest } = r;
          return {
            ...rest,
            title: (JSON.parse(String(draft_json)) as Tour).title,
          };
        }),
      });
    }
    const readMatch = path.match(/^\/api\/studio\/inquiries\/([a-f0-9-]{36})$/);
    if (readMatch && method === "PATCH") {
      const inquiry = await env.DB.prepare(
        "SELECT tour_id FROM inquiries WHERE id=?",
      )
        .bind(readMatch[1])
        .first<{ tour_id: string }>();
      if (!inquiry) fail("Inquiry not found", 404);
      await tourFor(inquiry.tour_id, env, user);
      await env.DB.prepare("UPDATE inquiries SET status='read' WHERE id=?")
        .bind(readMatch[1])
        .run();
      return json({ success: true });
    }
    const tourMatch = path.match(
      /^\/api\/studio\/tours\/([a-f0-9-]{36})(?:\/(media))?$/,
    );
    if (tourMatch) {
      const row = await tourFor(tourMatch[1], env, user);
      if (tourMatch[2] === "media" && method === "POST") {
        const mime = request.headers.get("content-type") || "";
        const name = decodeURIComponent(
          request.headers.get("x-file-name") || "upload",
        ).slice(0, 200);
        if (
          ![
            "image/jpeg",
            "image/png",
            "image/webp",
            "application/pdf",
          ].includes(mime)
        )
          fail("Upload a JPG, PNG, WebP, or PDF");
        const bytes = await boundedBody(request, 20 * 1024 * 1024);
        if (!validFile(bytes, mime))
          fail("The file content does not match its type");
        let dimensions: { width: number; height: number } | undefined;
        if (mime.startsWith("image/") && env.IMAGES) {
          const info = await env.IMAGES.info(
            new ReadableStream<Uint8Array>({
              start(controller) {
                controller.enqueue(bytes);
                controller.close();
              },
            }),
          );
          if ("width" in info)
            dimensions = { width: info.width, height: info.height };
        }
        const id = crypto.randomUUID();
        const key = `forsale-tours/${row.id}/${id}`;
        await env.MEDIA.put(key, bytes, {
          httpMetadata: { contentType: mime },
        });
        try {
          await env.DB.prepare(
            "INSERT INTO assets(id,tour_id,object_key,name,mime,size) VALUES(?,?,?,?,?,?)",
          )
            .bind(id, row.id, key, name, mime, bytes.length)
            .run();
        } catch (e) {
          await env.MEDIA.delete(key);
          throw e;
        }
        return json(
          {
            media: {
              id,
              url: `/api/media/${id}`,
              name,
              kind: mime === "application/pdf" ? "pdf" : "image",
              role: mime === "application/pdf" ? "document" : "photo",
              caption: "",
              ...dimensions,
            },
          },
          201,
        );
      }
      if (!tourMatch[2] && method === "GET") return json({ tour: record(row) });
      if (!tourMatch[2] && method === "PUT") {
        const input = await body(request);
        if (!["save", "publish", "unpublish"].includes(String(input.action)))
          fail("Invalid action");
        if (input.revision !== row.revision)
          fail(
            "This tour changed in another session. Reload before saving.",
            409,
          );
        let ownerId = row.owner_id;
        if (input.owner_id !== undefined && input.owner_id !== row.owner_id) {
          if (!manager(user))
            fail("Only a broker or administrator can reassign a tour", 403);
          if (typeof input.owner_id !== "string" || input.owner_id.length > 100)
            fail("Invalid tour owner");
          const response = await workspace(
            request,
            env,
            `/api/hr/users/${encodeURIComponent(input.owner_id)}`,
          );
          if (!response.ok)
            fail(
              response.status === 403
                ? "Workspace team permission is required to reassign a tour"
                : "Tour owner not found",
              response.status === 403 ? 403 : 400,
            );
          const result = await response.json<{
            data: { user: User & { is_active: number } };
          }>();
          const assignee = result.data.user;
          if (
            assignee.tenant_id !== env.PRIME_TENANT_ID ||
            !assignee.is_active ||
            !["admin", "broker", "salesperson"].includes(assignee.role)
          )
            fail(
              "Choose an active Prime America salesperson, broker, or administrator",
            );
          ownerId = assignee.id;
        }
        let tour: Tour;
        try {
          tour = parseTour(input.tour);
        } catch (e) {
          return fail(e instanceof Error ? e.message : "Invalid tour");
        }
        const assets = await env.DB.prepare(
          "SELECT id,mime FROM assets WHERE tour_id=?",
        )
          .bind(row.id)
          .all<{ id: string; mime: string }>();
        // Linked identity cannot be changed by client edits.
        const saved = JSON.parse(row.draft_json) as Tour;
        if ((tour.sourceListingId || "") !== (saved.sourceListingId || ""))
          fail("Use the Inventory import to link a listing");
        if (saved.sourceListingId)
          for (const key of linkedFactKeys)
            Object.assign(tour, { [key]: saved[key] });
        tour.sourceListingId = saved.sourceListingId || "";
        tour.sourceVersion = saved.sourceVersion || "";
        for (const media of tour.media)
          if (
            !media.sourceListingId &&
            !assets.results.some(
              (a) =>
                a.id === media.id &&
                (a.mime === "application/pdf" ? "pdf" : "image") === media.kind,
            )
          )
            fail("Media does not belong to this tour");
        if (input.action === "publish") {
          if (
            tour.sourceListingId &&
            !(await currentPublic(request, env, tour))
          )
            fail(
              "Confirm marketing authority and public visibility in Inventory before publishing",
              409,
            );
          if (tour.sourceListingId) {
            const source = await sourceFor(
              request,
              env,
              tour.sourceListingId,
              user,
            );
            if ((source.listing.sourceVersion || source.listing.updatedAt) !== tour.sourceVersion)
              fail(
                "Inventory changed. Refresh the website draft and review before publishing.",
                409,
              );
          }
          const errors = publishErrors(tour);
          if (errors.length) fail(errors.join(" "));
        }
        const conflict = await env.DB.prepare(
          "SELECT id FROM tours WHERE published_slug=? AND id!=?",
        )
          .bind(tour.slug, row.id)
          .first();
        if (input.action === "publish" && conflict)
          fail("This property URL is already in use", 409);
        const snapshot = JSON.stringify(tour);
        const result = await env.DB.prepare(
          "UPDATE tours SET draft_json=?,published_json=?,published_slug=?,published_at=?,owner_id=?,revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND revision=?",
        )
          .bind(
            snapshot,
            input.action === "publish"
              ? snapshot
              : input.action === "unpublish"
                ? null
                : row.published_json,
            input.action === "publish"
              ? tour.slug
              : input.action === "unpublish"
                ? null
                : row.published_slug,
            input.action === "publish"
              ? new Date().toISOString()
              : input.action === "unpublish"
                ? null
                : row.published_at,
            ownerId,
            row.id,
            input.revision,
          )
          .run();
        if (!result.meta.changes)
          fail(
            "This tour changed in another session. Reload before saving.",
            409,
          );
        return json({ tour: record(await tourFor(row.id, env, user)) });
      }
    }
    fail("Not found", 404);
  }
  if (path.startsWith("/api/")) fail("Not found", 404);
  if (path === "/robots.txt")
    return new Response(
      url.hostname === "admin.forsale.tours"
        ? "User-agent: *\nDisallow: /\n"
        : `User-agent: *\nAllow: /\nDisallow: /studio\nDisallow: /preview\nDisallow: /api/\nSitemap: https://${url.hostname}/sitemap.xml\n`,
      { headers: { "Content-Type": "text/plain" } },
    );
  if (path === "/sitemap.xml") {
    const rows = await env.DB.prepare(
      "SELECT published_slug,published_json FROM tours WHERE published_json IS NOT NULL",
    ).all<{ published_slug: string; published_json: string }>();
    const visible = (
      await Promise.all(
        rows.results.map(async (r) => {
          const tour = await currentPublic(
            request,
            env,
            JSON.parse(r.published_json),
          );
          return tour && tour.offering === offeringForHost(url.hostname)
            ? r
            : null;
        }),
      )
    ).filter((r) => r !== null);
    return new Response(
      `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://${url.hostname}/</loc></url>${visible.map((r) => `<url><loc>https://${url.hostname}/${r.published_slug}</loc></url>`).join("")}</urlset>`,
      { headers: { "Content-Type": "application/xml" } },
    );
  }
  const response = await env.ASSETS.fetch(request);
  if (!response.headers.get("content-type")?.includes("text/html"))
    return response;
  if (
    path.startsWith("/studio") ||
    path.startsWith("/preview") ||
    path === "/privacy"
  ) {
    const headers = new Headers(response.headers);
    headers.set("X-Robots-Tag", "noindex");
    return new Response(response.body, { status: response.status, headers });
  }
  if (path !== "/") {
    const row = await env.DB.prepare(
      "SELECT published_json FROM tours WHERE published_slug=? AND published_json IS NOT NULL",
    )
      .bind(path.slice(1))
      .first<{ published_json: string }>();
    if (!row)
      return new Response(response.body, {
        status: 404,
        headers: response.headers,
      });
    const tour = await currentPublic(
      request,
      env,
      JSON.parse(row.published_json),
    );
    if (!tour || tour.offering !== offeringForHost(url.hostname))
      return new Response(response.body, {
        status: 404,
        headers: response.headers,
      });
    const unbranded = url.searchParams.has("unbranded");
    const title = `${tour.title}${unbranded ? "" : " | Prime America Real Estate"}`;
    const description =
      tour.headline ||
      `${tour.address}, ${tour.city}, ${tour.state} ${tour.zip}`;
    return new HTMLRewriter()
      .on("title", {
        element(el) {
          el.setInnerContent(title);
        },
      })
      .on('meta[name="description"],meta[property="og:description"]', {
        element(el) {
          el.setAttribute("content", description);
        },
      })
      .on('meta[property="og:title"]', {
        element(el) {
          el.setAttribute("content", title);
        },
      })
      .on('meta[property="og:image"]', {
        element(el) {
          el.setAttribute(
            "content",
            `${tourOrigin(tour)}${tour.media.find((m) => m.id === tour.coverId)?.url || "/"}`,
          );
        },
      })
      .on('link[rel="canonical"]', {
        element(el) {
          el.setAttribute("href", `${tourOrigin(tour)}/${tour.slug}`);
        },
      })
      .transform(response);
  }
  if (url.hostname === "forrent.tours") {
    return new HTMLRewriter()
      .on("title", {
        element(el) {
          el.setInnerContent("ForRent Tours | Prime America Real Estate");
        },
      })
      .on('meta[property="og:title"]', {
        element(el) {
          el.setAttribute(
            "content",
            "ForRent Tours | Prime America Real Estate",
          );
        },
      })
      .on('meta[property="og:image"]', {
        element(el) {
          el.setAttribute(
            "content",
            "https://forrent.tours/prime-america-seal.png",
          );
        },
      })
      .on('link[rel="canonical"]', {
        element(el) {
          el.setAttribute("href", "https://forrent.tours/");
        },
      })
      .transform(response);
  }
  return response;
}
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    let response: Response;
    try {
      response = await route(request, env);
    } catch (e) {
      if (e instanceof Response) response = e;
      else {
        console.error(
          JSON.stringify({
            event: "request_failed",
            path: new URL(request.url).pathname,
            message: e instanceof Error ? e.message : "Unknown error",
          }),
        );
        response = json(
          { error: "Something went wrong. Please try again." },
          500,
        );
      }
    }
    const headers = new Headers(response.headers);
    headers.set("X-Content-Type-Options", "nosniff");
    if (new URL(request.url).hostname === "admin.forsale.tours")
      headers.set("X-Robots-Tag", "noindex, nofollow");
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    headers.set(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=()",
    );
    headers.set("X-Frame-Options", "SAMEORIGIN");
    headers.set(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com https://my.matterport.com https://maps.google.com https://www.google.com; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
    );
    if (headers.get("content-type")?.includes("text/html"))
      headers.set("Cache-Control", "private, no-store");
    return new Response(response.body, { status: response.status, headers });
  },
};
