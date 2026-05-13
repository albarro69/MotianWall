interface Env {
  MOTIONWALL_R2: R2Bucket;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  ALLOWED_ORIGIN?: string;
  MAX_UPLOAD_BYTES?: string;
  MAX_DAILY_UPLOAD_BYTES?: string;
  MAX_DAILY_UPLOADS?: string;
  MAX_USER_STORAGE_BYTES?: string;
  MAX_BUCKET_STORAGE_BYTES?: string;
  REQUIRE_AUTH_FOR_FILE_READS?: string;
}

interface SupabaseUserResponse {
  id?: string;
  email?: string;
}

const allowedMimeTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif"
]);

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders(request, env) });
    }

    const url = new URL(request.url);

    try {
      if (request.method === "GET" && url.pathname === "/health") {
        return json(request, env, { ok: true });
      }

      if (request.method === "POST" && url.pathname === "/upload") {
        return await uploadWallpaper(request, env);
      }

      if (request.method === "GET" && url.pathname.startsWith("/file/")) {
        return await serveWallpaper(request, env, url.pathname.slice("/file/".length));
      }

      return json(request, env, { ok: false, error: "Ruta no encontrada." }, 404);
    } catch (error) {
      return json(
        request,
        env,
        { ok: false, error: error instanceof Error ? error.message : "Error desconocido." },
        500
      );
    }
  }
};

async function uploadWallpaper(request: Request, env: Env) {
  const user = await requireSupabaseUser(request, env);
  const maxBytes = Number(env.MAX_UPLOAD_BYTES || 104_857_600);
  const dailyBytes = Number(env.MAX_DAILY_UPLOAD_BYTES || 26_214_400);
  const dailyUploads = Number(env.MAX_DAILY_UPLOADS || 5);
  const userStorageBytes = Number(env.MAX_USER_STORAGE_BYTES || 52_428_800);
  const bucketStorageBytes = Number(env.MAX_BUCKET_STORAGE_BYTES || 524_288_000);
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > maxBytes + 4096) {
    return json(request, env, { ok: false, error: `Archivo demasiado grande. Maximo ${Math.round(maxBytes / 1024 / 1024)} MB.` }, 413);
  }

  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return json(request, env, { ok: false, error: "Falta el archivo." }, 400);
  }

  if (file.size <= 0 || file.size > maxBytes) {
    return json(request, env, { ok: false, error: `Archivo no valido. Maximo ${Math.round(maxBytes / 1024 / 1024)} MB.` }, 400);
  }

  const contentType = file.type || guessMimeType(file.name);
  if (!allowedMimeTypes.has(contentType)) {
    return json(request, env, { ok: false, error: `Tipo no permitido: ${contentType}` }, 400);
  }

  const usage = await getUploadUsage(env, user.id || "");
  if (usage.bucketBytes + file.size > bucketStorageBytes) {
    return json(request, env, { ok: false, error: `Limite global de almacenamiento alcanzado. Maximo ${Math.round(bucketStorageBytes / 1024 / 1024)} MB.` }, 429);
  }

  if (usage.totalBytes + file.size > userStorageBytes) {
    return json(request, env, { ok: false, error: `Limite total por usuario alcanzado. Maximo ${Math.round(userStorageBytes / 1024 / 1024)} MB.` }, 429);
  }

  if (usage.todayUploads >= dailyUploads) {
    return json(request, env, { ok: false, error: `Limite diario alcanzado. Maximo ${dailyUploads} subidas al dia.` }, 429);
  }

  if (usage.todayBytes + file.size > dailyBytes) {
    return json(request, env, { ok: false, error: `Limite diario alcanzado. Maximo ${Math.round(dailyBytes / 1024 / 1024)} MB al dia.` }, 429);
  }

  const extension = extensionFromName(file.name, contentType);
  const today = new Date().toISOString().slice(0, 10);
  const key = `wallpapers/${user.id}/${today}/${crypto.randomUUID()}${extension}`;

  await env.MOTIONWALL_R2.put(key, file.stream(), {
    httpMetadata: {
      contentType
    },
    customMetadata: {
      userId: user.id || "",
      originalName: sanitizeFileName(file.name),
      uploadedAt: new Date().toISOString()
    }
  });

  return json(request, env, {
    ok: true,
    key,
    url: fileUrl(request, key),
    contentType,
    size: file.size,
    originalName: file.name
  });
}

async function getUploadUsage(env: Env, userId: string) {
  const today = new Date().toISOString().slice(0, 10);
  const totalPrefix = `wallpapers/${userId}/`;
  const todayPrefix = `wallpapers/${userId}/${today}/`;
  let bucketBytes = 0;
  let totalBytes = 0;
  let todayBytes = 0;
  let todayUploads = 0;
  let cursor: string | undefined;

  do {
    const listed = await env.MOTIONWALL_R2.list({
      prefix: "wallpapers/",
      cursor,
      limit: 1000
    });

    for (const object of listed.objects) {
      bucketBytes += object.size;
      if (object.key.startsWith(totalPrefix)) {
        totalBytes += object.size;
        if (object.key.startsWith(todayPrefix)) {
          todayBytes += object.size;
          todayUploads += 1;
        }
      }
    }

    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);

  return { bucketBytes, totalBytes, todayBytes, todayUploads };
}

async function serveWallpaper(request: Request, env: Env, rawKey: string) {
  if (env.REQUIRE_AUTH_FOR_FILE_READS !== "false") {
    await requireSupabaseUser(request, env);
  }

  const key = decodeURIComponent(rawKey);
  const cache = caches.default;
  const cached = await cache.match(request);
  if (cached) {
    return cached;
  }

  const object = await env.MOTIONWALL_R2.get(key);

  if (!object) {
    return json(request, env, { ok: false, error: "Archivo no encontrado." }, 404);
  }

  const headers = new Headers(corsHeaders(request, env));
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("cache-control", "public, max-age=31536000, immutable");

  const response = new Response(object.body, { headers });
  await cache.put(request, response.clone());
  return response;
}

async function requireSupabaseUser(request: Request, env: Env): Promise<SupabaseUserResponse> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    throw new Error("Faltan SUPABASE_URL y SUPABASE_ANON_KEY en el Worker.");
  }

  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    throw new Error("Inicia sesion antes de subir archivos.");
  }

  const response = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: {
      authorization,
      apikey: env.SUPABASE_ANON_KEY
    }
  });

  if (!response.ok) {
    throw new Error("Sesion Supabase no valida.");
  }

  const user = await response.json<SupabaseUserResponse>();
  if (!user.id) {
    throw new Error("Usuario Supabase no valido.");
  }

  return user;
}

function json(request: Request, env: Env, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(request, env),
      "content-type": "application/json; charset=utf-8"
    }
  });
}

function corsHeaders(request: Request, env: Env) {
  const origin = request.headers.get("origin");
  const allowedOrigin = env.ALLOWED_ORIGIN || "*";
  return {
    "access-control-allow-origin": allowedOrigin === "*" ? (origin || "*") : allowedOrigin,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "authorization, content-type",
    "vary": "Origin"
  };
}

function fileUrl(request: Request, key: string) {
  const url = new URL(request.url);
  return `${url.origin}/file/${encodeURIComponent(key)}`;
}

function sanitizeFileName(name: string) {
  return name.replace(/[^\w.-]+/g, "-").slice(0, 120) || "wallpaper";
}

function extensionFromName(name: string, contentType: string) {
  const sanitized = sanitizeFileName(name);
  const match = sanitized.match(/\.[a-z0-9]{2,5}$/i);
  if (match) {
    return match[0].toLowerCase();
  }

  if (contentType === "image/jpeg") return ".jpg";
  if (contentType === "image/png") return ".png";
  if (contentType === "image/webp") return ".webp";
  if (contentType === "image/gif") return ".gif";
  return ".bin";
}

function guessMimeType(name: string) {
  const lower = name.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  return "application/octet-stream";
}
