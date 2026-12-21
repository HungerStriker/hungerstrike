const CATEGORIES = new Set([
  "ai", "agents", "onion", "security", "marketing", "privacy", "blockchain", "workshops",
]);
const GOALS = CATEGORIES;
const EXTENSIONS = new Set([".pdf", ".md", ".txt", ".csv", ".png", ".jpg", ".jpeg", ".webp", ".zip"]);
const SITE_LIMITS = {
  announcement: 140,
  hero_eyebrow: 100,
  hero_title_first: 60,
  hero_title_second: 60,
  hero_intro: 500,
  newsletter_title_first: 60,
  newsletter_title_second: 60,
  newsletter_intro: 500,
  about: 800,
};
const SOCIAL_KEYS = new Set(["linkedin", "youtube", "instagram", "x"]);
const MAX_JSON_BYTES = 7 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const CHALLENGE_SECONDS = 10 * 60;

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
});
const error = (message, status = 400) => json({ error: message }, status);
const now = () => new Date().toISOString();
const expiredAt = (seconds) => new Date(Date.now() + seconds * 1000).toISOString();
const db = (env, sql, ...values) => env.DB.prepare(sql).bind(...values);
const all = async (statement) => (await statement.all()).results;
const randomBytes = (size = 32) => crypto.getRandomValues(new Uint8Array(size));
const hex = (bytes) => [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
const fromHex = (value) => new Uint8Array(value.match(/.{2}/g).map((part) => Number.parseInt(part, 16)));
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const sha256 = async (value) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
const emailOk = (value) => typeof value === "string" && value.length <= 254
  && /^[^@\s]{1,64}@[^@\s]{1,253}\.[^@\s]{2,63}$/.test(value);
const clean = (value, limit, field, required = true) => {
  if (typeof value !== "string") throw new InputError(`${field} must be text.`);
  const result = value.trim();
  if ((required && !result) || result.length > limit) {
    throw new InputError(required && !result ? `${field} is required.` : `${field} must be ${limit} characters or fewer.`);
  }
  return result;
};

class InputError extends Error {}

async function bodyJson(request) {
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > MAX_JSON_BYTES) throw new InputError("Request is too large.");
  const reader = request.body?.getReader();
  if (!reader) return {};
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_JSON_BYTES) {
      await reader.cancel();
      throw new InputError("Request is too large.");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const text = new TextDecoder().decode(bytes);
  try {
    const value = JSON.parse(text || "{}");
    if (!value || Array.isArray(value) || typeof value !== "object") throw new Error();
    return value;
  } catch {
    throw new InputError("Request body must be valid JSON.");
  }
}

function cookieMap(request) {
  return Object.fromEntries((request.headers.get("Cookie") || "").split(";").map((part) => {
    const separator = part.indexOf("=");
    return separator < 0 ? ["", ""] : [part.slice(0, separator).trim(), part.slice(separator + 1).trim()];
  }).filter(([key]) => key));
}

function cookieHeader(token, maxAge = SESSION_SECONDS) {
  return `hs_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function clearCookie() {
  return "hs_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
}

async function readSession(request, env) {
  const token = cookieMap(request).hs_session;
  if (!token || token.length > 200) return null;
  const session = await db(env, "SELECT * FROM sessions WHERE token_hash=? AND expires_at>?", await sha256(token), now()).first();
  if (!session) return null;
  const identity = session.role === "admin"
    ? await db(env, "SELECT id,email FROM admins WHERE id=?", session.identity_id).first()
    : await db(env, "SELECT id,email,goals,status,email_opt_in FROM subscribers WHERE id=?", session.identity_id).first();
  if (!identity) return null;
  return { ...session, identity };
}

async function requireCsrf(request, session) {
  const origin = request.headers.get("Origin");
  if (!origin || origin !== new URL(request.url).origin) return error("Request origin was not accepted.", 403);
  if (!session) return error("Sign-in required.", 401);
  const provided = request.headers.get("X-CSRF-Token") || "";
  if (!provided || provided !== session.csrf_token) return error("Your security token expired. Refresh and try again.", 403);
  return null;
}

async function requireAdmin(request, env, checkCsrf = true) {
  const session = await readSession(request, env);
  if (!session || session.role !== "admin") return { response: error("Administrator sign-in required.", 401) };
  if (checkCsrf) {
    const csrf = await requireCsrf(request, session);
    if (csrf) return { response: csrf };
  }
  return { session };
}

async function requireSubscriber(request, env) {
  const session = await readSession(request, env);
  if (!session || session.role !== "subscriber") return { response: error("Member sign-in required.", 401) };
  const csrf = await requireCsrf(request, session);
  if (csrf) return { response: csrf };
  return { session };
}

async function checkOrigin(request) {
  return request.headers.get("Origin") === new URL(request.url).origin
    ? null
    : error("Request origin was not accepted.", 403);
}

async function passwordHash(password) {
  if (typeof password !== "string" || password.length < 14 || password.length > 1024) {
    throw new InputError("Choose a password with at least 14 characters.");
  }
  const salt = randomBytes(16);
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 600_000 }, material, 256);
  return `pbkdf2_sha256$600000$${hex(salt)}$${hex(new Uint8Array(bits))}`;
}

async function verifyPassword(password, encoded) {
  if (typeof password !== "string" || typeof encoded !== "string") return false;
  const [algorithm, roundsText, saltText, expected] = encoded.split("$");
  const rounds = Number(roundsText);
  if (algorithm !== "pbkdf2_sha256" || !Number.isInteger(rounds) || rounds < 100_000 || rounds > 1_000_000
      || !/^[a-f0-9]{32}$/.test(saltText || "") || !/^[a-f0-9]{64}$/.test(expected || "")) return false;
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: fromHex(saltText), iterations: rounds }, material, 256);
  const actual = fromHex(hex(new Uint8Array(bits)));
  const wanted = fromHex(expected);
  let mismatch = 0;
  for (let index = 0; index < actual.length; index += 1) mismatch |= actual[index] ^ wanted[index];
  return mismatch === 0;
}

async function keyedHash(env, value) {
  if (!env.APP_SECRET || env.APP_SECRET.length < 32) throw new Error("APP_SECRET is not configured.");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.APP_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))));
}

async function sendEmail(env, recipient, subject, text) {
  if (!env.EMAIL_API_KEY || !env.EMAIL_FROM) throw new Error("Email delivery is not configured.");
  const endpoint = env.EMAIL_API_URL || "https://api.resend.com/emails";
  if (!endpoint.startsWith("https://")) throw new Error("Email API must use HTTPS.");
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.EMAIL_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [recipient], subject, text }),
  });
  if (!response.ok) throw new Error(`Email provider returned status ${response.status}.`);
}

async function rateLimit(env, bucket, key, limit, windowSeconds) {
  const keyHash = await sha256(key);
  const cutoff = new Date(Date.now() - windowSeconds * 1000).toISOString();
  const row = await db(env, `INSERT INTO rate_limits(bucket,key_hash,count,window_started_at)
    VALUES(?,?,1,?)
    ON CONFLICT(bucket,key_hash) DO UPDATE SET
      count=CASE WHEN window_started_at<? THEN 1 ELSE count+1 END,
      window_started_at=CASE WHEN window_started_at<? THEN excluded.window_started_at ELSE window_started_at END
    RETURNING count`, bucket, keyHash, now(), cutoff, cutoff).first();
  if (Math.random() < 0.02) await db(env, "DELETE FROM rate_limits WHERE window_started_at<?", cutoff).run();
  return row.count > limit;
}

function clientKey(request) {
  return request.headers.get("CF-Connecting-IP") || "unknown";
}

async function createChallenge(env, email, purpose, payload, message, deliver = true) {
  if (!env.EMAIL_API_KEY || !env.EMAIL_FROM) throw new InputError("Email verification is not configured yet.");
  if (await rateLimit(env, `email-${purpose}`, email.toLowerCase(), 5, 3600)) {
    throw new InputError("Too many email requests for this address. Please try again later.");
  }
  const challengeId = b64url(randomBytes(24));
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 100_000).padStart(5, "0");
  const codeHash = await keyedHash(env, `${challengeId}:${email.toLowerCase()}:${code}`);
  const created = now();
  await db(env, "DELETE FROM email_challenges WHERE email=? AND purpose=?", email, purpose).run();
  await db(env, `INSERT INTO email_challenges(id,email,purpose,code_hash,payload,attempts,expires_at,created_at)
    VALUES(?,?,?,?,?,0,?,?)`, challengeId, email, purpose, codeHash, JSON.stringify(payload), expiredAt(CHALLENGE_SECONDS), created).run();
  if (deliver) {
    try {
      await sendEmail(env, email, "Your Hunger Strike verification code", `Your code is ${code}.\n\n${message}\n\nIt expires in 10 minutes.`);
    } catch (cause) {
      await db(env, "DELETE FROM email_challenges WHERE id=?", challengeId).run();
      console.error("Email delivery failed.", { name: cause?.name || "Error" });
      throw new InputError("Email delivery is temporarily unavailable. Please try again later.");
    }
  }
  return challengeId;
}

async function consumeChallenge(env, challengeId, code, purpose) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(challengeId) || !/^\d{5}$/.test(code)) {
    throw new InputError("That verification request is invalid or expired.");
  }
  const challenge = await db(env, `SELECT * FROM email_challenges
    WHERE id=? AND (? IS NULL OR purpose=?) AND expires_at>?`,
  challengeId, purpose, purpose, now()).first();
  if (!challenge || challenge.attempts >= 5) throw new InputError("That verification request is invalid or expired.");
  await db(env, "UPDATE email_challenges SET attempts=attempts+1 WHERE id=? AND attempts<5", challengeId).run();
  const actual = await keyedHash(env, `${challenge.id}:${challenge.email.toLowerCase()}:${code}`);
  let mismatch = 0;
  for (let index = 0; index < actual.length; index += 1) mismatch |= actual.charCodeAt(index) ^ challenge.code_hash.charCodeAt(index);
  if (mismatch !== 0) throw new InputError("That verification code is incorrect.");
  await db(env, "DELETE FROM email_challenges WHERE id=?", challengeId).run();
  return { ...challenge, payload: JSON.parse(challenge.payload) };
}

async function createSession(env, role, identity) {
  const token = b64url(randomBytes());
  const csrfToken = b64url(randomBytes(24));
  const createdAt = now();
  await db(env, `INSERT INTO sessions(token_hash,role,identity_id,csrf_token,expires_at,created_at)
    VALUES(?,?,?,?,?,?)`, await sha256(token), role, identity.id, csrfToken, expiredAt(SESSION_SECONDS), createdAt).run();
  const result = {
    authenticated: true,
    role,
    email: identity.email,
    csrfToken,
  };
  if (role === "subscriber") {
    result.goals = JSON.parse(identity.goals || "[]");
    result.status = identity.status;
  }
  return { result, cookie: cookieHeader(token) };
}

async function getPublicContent(env) {
  const [topics, posts, resources, settingRows] = await Promise.all([
    all(db(env, "SELECT id,category,title,description,icon FROM topics ORDER BY position,title")),
    all(db(env, "SELECT id,category,title,excerpt,body,published_at FROM posts WHERE status='published' ORDER BY published_at DESC,created_at DESC,id DESC")),
    all(db(env, "SELECT id,category,title,description,url,file_name,source FROM resources ORDER BY created_at,title")),
    all(db(env, "SELECT key,value FROM settings")),
  ]);
  const site = {};
  const social = {};
  for (const row of settingRows) {
    if (row.key.startsWith("site:")) site[row.key.slice(5)] = row.value;
    if (row.key.startsWith("social:")) social[row.key.slice(7)] = row.value;
  }
  return {
    topics,
    posts,
    resources: resources.map(({ id, ...resource }) => ({ ...resource, fileUrl: resource.file_name ? `/uploads/${id}` : "" })),
    site,
    social,
  };
}

function validCategory(value, field = "Category") {
  const category = clean(value, 32, field);
  if (!CATEGORIES.has(category)) throw new InputError("Choose a valid topic category.");
  return category;
}

function validHttpsUrl(value, optional = false) {
  if (optional && (value === "" || value == null)) return "";
  const text = clean(value, 2048, "URL");
  let url;
  try { url = new URL(text); } catch { throw new InputError("Links must be valid HTTPS URLs."); }
  if (url.protocol !== "https:" || url.username || url.password) throw new InputError("Links must be valid HTTPS URLs.");
  return text;
}

function contentDispositionFilename(value) {
  return String(value || "download").normalize("NFKD").replaceAll(/[^\x20-\x7E]/g, "_")
    .replaceAll(/[\r\n"\\]/g, "_").slice(0, 180);
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

async function adminContent(env) {
  const [topics, posts, resources, rows] = await Promise.all([
    all(db(env, "SELECT id,category,title,description,icon FROM topics ORDER BY position,title")),
    all(db(env, "SELECT id,category,title,excerpt,body,status,created_at,updated_at,published_at FROM posts ORDER BY updated_at DESC")),
    all(db(env, "SELECT id,category,title,description,url,file_name,source FROM resources ORDER BY created_at,title")),
    all(db(env, "SELECT key,value FROM settings")),
  ]);
  const site = {};
  const social = {};
  for (const row of rows) {
    if (row.key.startsWith("site:")) site[row.key.slice(5)] = row.value;
    if (row.key.startsWith("social:")) social[row.key.slice(7)] = row.value;
  }
  return {
    topics,
    posts,
    resources: resources.map((resource) => ({ ...resource, fileUrl: resource.file_name ? `/uploads/${resource.id}` : "" })),
    site,
    social,
  };
}

async function handleApi(request, env, url) {
  const path = url.pathname;
  const method = request.method;

  if (method === "GET" && path === "/api/services") {
    return json({
      emailEnabled: Boolean(env.EMAIL_API_KEY && env.EMAIL_FROM),
      aiEnabled: false,
      googleEnabled: false,
      githubEnabled: false,
    });
  }
  if (method === "GET" && path === "/api/session") {
    const session = await readSession(request, env);
    if (!session) return json({ authenticated: false });
    const result = {
      authenticated: true, role: session.role, email: session.identity.email, csrfToken: session.csrf_token,
    };
    if (session.role === "subscriber") {
      result.goals = JSON.parse(session.identity.goals || "[]");
      result.status = session.identity.status;
    }
    return json(result);
  }
  if (method === "GET" && path === "/api/account") {
    const session = await readSession(request, env);
    if (!session) return error("Sign in to view your account.", 401);
    if (session.role === "admin") return json({ role: "admin", redirect: "/admin" });
    return json({
      role: "subscriber",
      email: session.identity.email,
      goals: JSON.parse(session.identity.goals || "[]"),
      status: session.identity.status,
    });
  }
  if (method === "GET" && path === "/api/public/content") return json(await getPublicContent(env));
  if (method === "GET" && path.startsWith("/api/public/topics/")) {
    const category = decodeURIComponent(path.slice("/api/public/topics/".length));
    if (!CATEGORIES.has(category)) return error("Topic not found.", 404);
    const content = await getPublicContent(env);
    const topics = content.topics.filter((topic) => topic.category === category);
    if (!topics.length) return error("Topic not found.", 404);
    return json({ topics, posts: content.posts.filter((post) => post.category === category), resources: content.resources.filter((resource) => resource.category === category) });
  }
  if (method === "GET" && path.startsWith("/api/public/posts/")) {
    const id = decodeURIComponent(path.slice("/api/public/posts/".length));
    if (!/^[A-Za-z0-9-]{1,80}$/.test(id)) return error("Story not found.", 404);
    const post = await db(env, "SELECT id,category,title,excerpt,body,published_at FROM posts WHERE id=? AND status='published'", id).first();
    return post ? json({ post }) : error("Story not found.", 404);
  }

  if (method === "POST") {
    const originFailure = await checkOrigin(request);
    if (originFailure) return originFailure;
    if (path === "/api/admin/claim") return claimAdmin(request, env);
    if (path === "/api/register") return register(request, env);
    if (path === "/api/login") return login(request, env);
    if (path === "/api/verify-code") return verifyCode(request, env);
    if (path === "/api/password-reset") return startPasswordReset(request, env);
    if (path === "/api/password-reset/verify") return finishPasswordReset(request, env);
    if (path === "/api/logout") {
      const session = await readSession(request, env);
      if (session) {
        const failure = await requireCsrf(request, session);
        if (failure) return failure;
        await db(env, "DELETE FROM sessions WHERE token_hash=?", session.token_hash).run();
      }
      return json({ loggedOut: true }, 200, { "Set-Cookie": clearCookie() });
    }
    if (path === "/api/admin/updates") {
      const auth = await requireAdmin(request, env);
      if (auth.response) return auth.response;
      return sendUpdate(request, env);
    }
    if (path === "/api/admin/topics") {
      const auth = await requireAdmin(request, env);
      if (auth.response) return auth.response;
      return createTopic(request, env);
    }
    if (path === "/api/admin/posts") {
      const auth = await requireAdmin(request, env);
      if (auth.response) return auth.response;
      return createPost(request, env);
    }
    if (path === "/api/admin/resources") {
      const auth = await requireAdmin(request, env);
      if (auth.response) return auth.response;
      return createResource(request, env);
    }
  }

  if (method === "PUT") {
    if (path === "/api/account") {
      const auth = await requireSubscriber(request, env);
      if (auth.response) return auth.response;
      const data = await bodyJson(request);
      const goals = validateGoals(data.goals);
      await db(env, "UPDATE subscribers SET goals=?,updated_at=? WHERE id=?", JSON.stringify(goals), now(), auth.session.identity_id).run();
      return json({ updated: true, goals });
    }
    if (path.startsWith("/api/admin/")) {
      const auth = await requireAdmin(request, env);
      if (auth.response) return auth.response;
      if (path === "/api/admin/site-settings") return updateSettings(request, env, "site");
      if (path === "/api/admin/social") return updateSettings(request, env, "social");
      const [, , , kind, id] = path.split("/");
      if (kind === "topics") return updateTopic(request, env, id);
      if (kind === "posts") return updatePost(request, env, id);
      if (kind === "resources") return updateResource(request, env, id);
    }
  }

  if (method === "DELETE") {
    if (path === "/api/account") {
      const auth = await requireSubscriber(request, env);
      if (auth.response) return auth.response;
      await db(env, "UPDATE subscribers SET status='unsubscribed',email_opt_in=0,updated_at=? WHERE id=?", now(), auth.session.identity_id).run();
      await db(env, "DELETE FROM sessions WHERE token_hash=?", auth.session.token_hash).run();
      return json({ unsubscribed: true }, 200, { "Set-Cookie": clearCookie() });
    }
    if (path.startsWith("/api/admin/")) {
      const auth = await requireAdmin(request, env);
      if (auth.response) return auth.response;
      const [, , , kind, id] = path.split("/");
      if (kind === "topics") return deleteById(env, "topics", id, "Topic");
      if (kind === "posts") return deleteById(env, "posts", id, "Post");
      if (kind === "resources") return deleteResource(env, id);
      if (kind === "subscribers") return deleteSubscriber(env, id);
    }
  }

  if (method === "GET" && path.startsWith("/api/admin/")) {
    const auth = await requireAdmin(request, env, false);
    if (auth.response) return auth.response;
    if (path === "/api/admin/content") return json(await adminContent(env));
    if (path === "/api/admin/subscribers") return listSubscribers(request, env);
  }
  if (path.startsWith("/api/")) return error("Not found.", 404);
  return null;
}

function validateGoals(value) {
  if (!Array.isArray(value) || value.length > GOALS.size || value.some((goal) => !GOALS.has(goal))) {
    throw new InputError("Choose valid areas of interest.");
  }
  return [...new Set(value)];
}

async function register(request, env) {
  if (await rateLimit(env, "register", clientKey(request), 8, 3600)) return error("Too many sign-up attempts. Please try again later.", 429);
  const data = await bodyJson(request);
  if (data.website) return json({ registered: true }, 201);
  const email = clean(data.email, 254, "Email").toLowerCase();
  if (!emailOk(email)) throw new InputError("Enter a valid email address.");
  if (data.consent !== true) throw new InputError("Please agree to receive community updates.");
  const goals = validateGoals(data.goals ?? []);
  const hash = await passwordHash(data.password);
  if (await db(env, "SELECT 1 FROM admins WHERE email=? COLLATE NOCASE", email).first()) return error("An account already uses that email. Sign in instead.", 409);
  const existing = await db(env, "SELECT id,password_hash FROM subscribers WHERE email=? COLLATE NOCASE", email).first();
  if (existing?.password_hash) return error("An account already uses that email. Sign in instead.", 409);
  const challengeId = await createChallenge(env, email, "signup", { password_hash: hash, goals }, "Enter this code to finish creating your account.");
  return json({ verificationRequired: true, challengeId, message: "A five-digit code has been sent to your email. Enter it to finish creating your account." }, 202);
}

async function login(request, env) {
  if (await rateLimit(env, "login", clientKey(request), 12, 900)) return error("Too many sign-in attempts. Try again in 15 minutes.", 429);
  const data = await bodyJson(request);
  const email = clean(data.email, 254, "Email").toLowerCase();
  if (typeof data.password !== "string" || data.password.length > 1024) throw new InputError("Enter your email and password.");
  const admin = await db(env, "SELECT id,email,password_hash FROM admins WHERE email=? COLLATE NOCASE", email).first();
  const subscriber = admin ? null : await db(env, "SELECT id,email,password_hash,email_verified_at FROM subscribers WHERE email=? COLLATE NOCASE", email).first();
  const identity = admin || subscriber;
  if (!identity?.password_hash || !(await verifyPassword(data.password, identity.password_hash))) return error("Email or password is incorrect.", 401);
  if (subscriber && !subscriber.email_verified_at) return error("Verify your email address before signing in.", 401);
  const role = admin ? "admin" : "subscriber";
  const challengeId = await createChallenge(env, email, "login", { role, id: identity.id }, "Enter this code to finish signing in.");
  return json({ verificationRequired: true, challengeId, message: "A five-digit sign-in code has been sent to your email." }, 202);
}

async function verifyCode(request, env) {
  if (await rateLimit(env, "verify", clientKey(request), 20, 900)) return error("Too many code attempts. Please wait and try again.", 429);
  const data = await bodyJson(request);
  const challenge = await consumeChallenge(env, clean(data.challengeId, 100, "Verification request"), clean(data.code, 5, "Verification code"), null)
    .catch(async (failure) => {
      if (!(failure instanceof InputError) || !/invalid or expired/.test(failure.message)) throw failure;
      return null;
    });
  if (!challenge) return error("That verification request is invalid or expired.", 400);
  const { email, purpose, payload } = challenge;
  if (purpose === "login") {
    const identity = payload.role === "admin"
      ? await db(env, "SELECT id,email FROM admins WHERE id=? AND email=? COLLATE NOCASE", payload.id, email).first()
      : await db(env, "SELECT id,email,goals,status FROM subscribers WHERE id=? AND email=? COLLATE NOCASE", payload.id, email).first();
    if (!identity) throw new InputError("That verification request is invalid. Sign in again.");
    if (payload.role === "subscriber") await db(env, "UPDATE subscribers SET email_verified_at=COALESCE(email_verified_at,?) WHERE id=?", now(), identity.id).run();
    const created = await createSession(env, payload.role, identity);
    return json({ ...created.result, email }, 200, { "Set-Cookie": created.cookie });
  }
  if (purpose === "signup") {
    const current = await db(env, "SELECT id,password_hash FROM subscribers WHERE email=? COLLATE NOCASE", email).first();
    if (current?.password_hash || await db(env, "SELECT 1 FROM admins WHERE email=? COLLATE NOCASE", email).first()) {
      throw new InputError("An account already uses that email. Sign in instead.");
    }
    const createdAt = now();
    let subscriberId;
    if (current) {
      subscriberId = current.id;
      await db(env, `UPDATE subscribers SET password_hash=?,goals=?,status='active',consent_at=?,
        email_verified_at=?,email_opt_in=1,updated_at=? WHERE id=?`,
      payload.password_hash, JSON.stringify(payload.goals), createdAt, createdAt, createdAt, subscriberId).run();
    } else {
      const result = await db(env, `INSERT INTO subscribers(email,password_hash,goals,tier,status,consent_at,
        email_verified_at,email_opt_in,created_at,updated_at) VALUES(?,?,?,'community','active',?,?,1,?,?)`,
      email, payload.password_hash, JSON.stringify(payload.goals), createdAt, createdAt, createdAt, createdAt).run();
      subscriberId = result.meta.last_row_id;
    }
    const identity = await db(env, "SELECT id,email,goals,status FROM subscribers WHERE id=?", subscriberId).first();
    const created = await createSession(env, "subscriber", identity);
    return json({ ...created.result, registered: true }, 201, { "Set-Cookie": created.cookie });
  }
  if (purpose === "password-reset") {
    const identity = await db(env, "SELECT id,email FROM subscribers WHERE id=? AND email=? COLLATE NOCASE", payload.id, email).first();
    if (!identity) throw new InputError("That verification request is invalid or expired.");
    return json({ verified: true, challengeId: challenge.id });
  }
  throw new InputError("That verification request is invalid or expired.");
}

async function startPasswordReset(request, env) {
  if (await rateLimit(env, "reset", clientKey(request), 8, 3600)) return error("Too many password reset attempts. Try again later.", 429);
  const data = await bodyJson(request);
  const email = clean(data.email, 254, "Email").toLowerCase();
  if (!emailOk(email)) throw new InputError("Enter a valid email address.");
  const identity = await db(env, "SELECT id FROM subscribers WHERE email=? COLLATE NOCASE AND password_hash IS NOT NULL", email).first();
  const challengeId = await createChallenge(
    env,
    email,
    "password-reset",
    { id: identity?.id || 0 },
    "Use this code to reset your Hunger Strike password.",
    Boolean(identity),
  );
  return json({ challengeId, message: "If an account exists for that address, a reset code has been sent." }, 202);
}

async function finishPasswordReset(request, env) {
  const data = await bodyJson(request);
  const challenge = await consumeChallenge(env, clean(data.challengeId, 100, "Verification request"), clean(data.code, 5, "Verification code"), "password-reset");
  const hash = await passwordHash(data.password);
  await db(env, "UPDATE subscribers SET password_hash=?,updated_at=? WHERE id=? AND email=? COLLATE NOCASE", hash, now(), challenge.payload.id, challenge.email).run();
  await db(env, "UPDATE admins SET password_hash=? WHERE email=? COLLATE NOCASE", hash, challenge.email).run();
  await db(env, "DELETE FROM sessions WHERE role='subscriber' AND identity_id=?", challenge.payload.id).run();
  const admin = await db(env, "SELECT id FROM admins WHERE email=? COLLATE NOCASE", challenge.email).first();
  if (admin) await db(env, "DELETE FROM sessions WHERE role='admin' AND identity_id=?", admin.id).run();
  return json({ reset: true, message: "Your password was updated. Sign in with your new password." });
}

async function claimAdmin(request, env) {
  if (!env.BOOTSTRAP_TOKEN || env.BOOTSTRAP_TOKEN.length < 32) return error("Admin bootstrap is not configured.", 503);
  if (request.headers.get("Authorization") !== `Bearer ${env.BOOTSTRAP_TOKEN}`) return error("Not found.", 404);
  const email = (env.ADMIN_EMAIL || "").trim().toLowerCase();
  if (!emailOk(email)) return error("Set ADMIN_EMAIL in Worker settings first.", 503);
  if (await db(env, "SELECT 1 FROM admins LIMIT 1").first()) return error("Admin setup is already complete.", 409);
  const subscriber = await db(env, "SELECT id,email,password_hash,email_verified_at FROM subscribers WHERE email=? COLLATE NOCASE", email).first();
  if (!subscriber?.password_hash || !subscriber.email_verified_at) return error("First create and verify the configured admin email account at /account.", 409);
  await db(env, "INSERT INTO admins(email,password_hash,created_at) VALUES(?,?,?)", email, subscriber.password_hash, now()).run();
  await db(env, "DELETE FROM sessions WHERE identity_id=? AND role='subscriber'", subscriber.id).run();
  await db(env, "UPDATE subscribers SET status='unsubscribed',email_opt_in=0,updated_at=? WHERE id=?", now(), subscriber.id).run();
  return json({ claimed: true, message: "Admin access is enabled. Sign in again at /account." });
}

async function createTopic(request, env) {
  const data = await bodyJson(request);
  const category = validCategory(data.category);
  const title = clean(data.title, 60, "Topic name");
  const description = clean(data.description, 180, "Description");
  const icon = clean(data.icon ?? "✳", 8, "Icon", false) || "✳";
  const position = await db(env, "SELECT COALESCE(MAX(position),-1)+1 AS position FROM topics").first();
  const id = crypto.randomUUID();
  await db(env, "INSERT INTO topics(id,category,title,description,icon,position,created_at) VALUES(?,?,?,?,?,?,?)", id, category, title, description, icon, position.position, now()).run();
  return json({ id }, 201);
}

async function updateTopic(request, env, id) {
  const data = await bodyJson(request);
  const result = await db(env, "UPDATE topics SET category=?,title=?,description=?,icon=? WHERE id=?",
    validCategory(data.category), clean(data.title, 60, "Topic name"), clean(data.description, 180, "Description"),
    clean(data.icon ?? "✳", 8, "Icon", false) || "✳", id).run();
  return result.meta.changes ? json({ updated: true }) : error("Topic not found.", 404);
}

async function createPost(request, env) {
  const data = await bodyJson(request);
  const category = validCategory(data.category, "Post category");
  const title = clean(data.title, 120, "Post title");
  const excerpt = clean(data.excerpt, 280, "Summary");
  const body = clean(data.body, 20_000, "Post body");
  const status = clean(data.status, 16, "Post status");
  if (!["draft", "published"].includes(status)) throw new InputError("Choose draft or published for the post status.");
  const created = now();
  const id = crypto.randomUUID();
  await db(env, "INSERT INTO posts(id,category,title,excerpt,body,status,created_at,updated_at,published_at) VALUES(?,?,?,?,?,?,?,?,?)",
    id, category, title, excerpt, body, status, created, created, status === "published" ? created : null).run();
  return json({ id }, 201);
}

async function updatePost(request, env, id) {
  const data = await bodyJson(request);
  const category = validCategory(data.category, "Post category");
  const title = clean(data.title, 120, "Post title");
  const excerpt = clean(data.excerpt, 280, "Summary");
  const body = clean(data.body, 20_000, "Post body");
  const status = clean(data.status, 16, "Post status");
  if (!["draft", "published"].includes(status)) throw new InputError("Choose draft or published for the post status.");
  const stamp = now();
  const result = await db(env, `UPDATE posts SET category=?,title=?,excerpt=?,body=?,status=?,updated_at=?,
    published_at=CASE WHEN ?='published' THEN COALESCE(published_at,?) ELSE NULL END WHERE id=?`,
  category, title, excerpt, body, status, stamp, status, stamp, id).run();
  return result.meta.changes ? json({ updated: true }) : error("Post not found.", 404);
}

async function deleteById(env, table, id, label) {
  if (!/^[A-Za-z0-9-]{1,80}$/.test(id || "")) return error(`${label} not found.`, 404);
  const result = await db(env, `DELETE FROM ${table} WHERE id=?`, id).run();
  return result.meta.changes ? json({ deleted: true }) : error(`${label} not found.`, 404);
}

function decodeBase64(value) {
  if (typeof value !== "string" || value.length > Math.ceil(MAX_UPLOAD_BYTES * 4 / 3) + 16) {
    throw new InputError("File is too large. The maximum upload size is 5 MB.");
  }
  let binary;
  try { binary = atob(value); } catch { throw new InputError("The uploaded file could not be read."); }
  if (binary.length > MAX_UPLOAD_BYTES) throw new InputError("File is too large. The maximum upload size is 5 MB.");
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function fileExtension(name) {
  const extension = name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] || "";
  if (!EXTENSIONS.has(extension)) throw new InputError("Choose a PDF, text, CSV, image, or ZIP file.");
  return extension;
}

async function createResource(request, env) {
  const data = await bodyJson(request);
  const category = validCategory(data.category, "Resource category");
  const title = clean(data.title, 80, "Resource title");
  const description = clean(data.description, 180, "Description");
  const url = validHttpsUrl(data.url ?? "", true);
  const source = clean(data.source ?? "", 120, "Source", false);
  let fileName = "";
  const id = crypto.randomUUID();
  let uploaded = false;
  if (data.fileData) {
    if (!env.UPLOADS) return error("File storage is not configured.", 503);
    const requested = clean(data.fileName, 180, "File name").split(/[\\/]/).pop().replaceAll(/[\r\n]/g, "");
    const extension = fileExtension(requested);
    const bytes = decodeBase64(data.fileData);
    uploaded = true;
    fileName = requested.slice(0, 180);
    await env.UPLOADS.put(id, bytes, { httpMetadata: { contentType: mimeFor(extension), cacheControl: "public, max-age=3600" } });
  }
  if (!url && !uploaded) throw new InputError("Add a trusted HTTPS link, choose a file, or both.");
  try {
    await db(env, "INSERT INTO resources(id,category,title,description,url,file_name,source,created_at) VALUES(?,?,?,?,?,?,?,?)",
      id, category, title, description, url, fileName, source, now()).run();
  } catch (cause) {
    if (uploaded) await env.UPLOADS.delete(id);
    throw cause;
  }
  return json({ id }, 201);
}

function mimeFor(extension) {
  return ({
    ".pdf": "application/pdf", ".md": "text/markdown; charset=utf-8", ".txt": "text/plain; charset=utf-8",
    ".csv": "text/csv; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg", ".webp": "image/webp", ".zip": "application/zip",
  })[extension] || "application/octet-stream";
}

async function updateResource(request, env, id) {
  const data = await bodyJson(request);
  const current = await db(env, "SELECT file_name FROM resources WHERE id=?", id).first();
  if (!current) return error("Resource not found.", 404);
  const category = validCategory(data.category, "Resource category");
  const title = clean(data.title, 80, "Resource title");
  const description = clean(data.description, 180, "Description");
  const url = validHttpsUrl(data.url ?? "", true);
  const source = clean(data.source ?? "", 120, "Source", false);
  if (!url && !current.file_name) throw new InputError("A resource must keep an HTTPS link or an uploaded file.");
  await db(env, "UPDATE resources SET category=?,title=?,description=?,url=?,source=? WHERE id=?",
    category, title, description, url, source, id).run();
  return json({ updated: true });
}

async function deleteResource(env, id) {
  const resource = await db(env, "SELECT file_name FROM resources WHERE id=?", id).first();
  if (!resource) return error("Resource not found.", 404);
  await db(env, "DELETE FROM resources WHERE id=?", id).run();
  if (resource.file_name && env.UPLOADS) await env.UPLOADS.delete(id);
  return json({ deleted: true });
}

async function updateSettings(request, env, kind) {
  const data = await bodyJson(request);
  const limits = kind === "site" ? SITE_LIMITS : Object.fromEntries([...SOCIAL_KEYS].map((key) => [key, 2048]));
  const prefix = kind === "site" ? "site:" : "social:";
  for (const [key, value] of Object.entries(data)) {
    if (!Object.hasOwn(limits, key)) throw new InputError("Unknown setting.");
    const checked = kind === "social" ? validHttpsUrl(value, true) : clean(value, limits[key], key);
    await db(env, "INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      `${prefix}${key}`, checked).run();
  }
  return json({ updated: true });
}

async function listSubscribers(request, env) {
  const rows = await all(db(env, `SELECT s.id,s.email,s.goals,s.tier,s.status,s.email_opt_in,s.created_at
    FROM subscribers s WHERE NOT EXISTS (SELECT 1 FROM admins a WHERE a.email=s.email COLLATE NOCASE)
    ORDER BY s.created_at DESC`));
  if ((request.headers.get("Accept") || "").includes("text/csv")) {
    const lines = [["email", "goals", "tier", "status", "joined_at"], ...rows.map((row) => [
      row.email, JSON.parse(row.goals).join("; "), row.tier, row.status, row.created_at,
    ])].map((row) => row.map(csvCell).join(",")).join("\r\n");
    return new Response(lines, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="hunger-strike-subscribers.csv"',
        "Cache-Control": "no-store",
      },
    });
  }
  return json({
    subscribers: rows.map((row) => ({ ...row, goals: JSON.parse(row.goals) })),
    activeCount: rows.filter((row) => row.status === "active" && row.email_opt_in).length,
  });
}

async function deleteSubscriber(env, id) {
  if (!/^\d+$/.test(id || "")) return error("Subscriber not found.", 404);
  const result = await db(env, "DELETE FROM subscribers WHERE id=?", Number(id)).run();
  return result.meta.changes ? json({ deleted: true }) : error("Subscriber not found.", 404);
}

async function sendUpdate(request, env) {
  if (!env.EMAIL_API_KEY || !env.EMAIL_FROM) return error("Email delivery is not configured yet.", 503);
  const data = await bodyJson(request);
  const subject = clean(data.subject, 120, "Subject");
  if (/[\r\n]/.test(subject)) throw new InputError("Subject must be a single line.");
  const message = clean(data.message, 6000, "Message");
  const total = await db(env, "SELECT COUNT(*) AS count FROM subscribers WHERE status='active' AND email_opt_in=1").first();
  const rows = await all(db(env, "SELECT email FROM subscribers WHERE status='active' AND email_opt_in=1 ORDER BY id LIMIT 100"));
  let delivered = 0;
  let failed = Math.max(0, total.count - rows.length);
  for (const row of rows) {
    try {
      await sendEmail(env, row.email, subject, `${message}\n\nYou are receiving this message because you joined the Hunger Strike community and agreed to receive updates. To manage your interests or unsubscribe, visit ${env.PUBLIC_BASE_URL || new URL(request.url).origin}/account and sign in.`);
      delivered += 1;
    } catch (cause) {
      failed += 1;
      console.error("Community email delivery failed.", { name: cause?.name || "Error" });
    }
  }
  return json({ delivered, failed });
}

async function uploadResponse(id, env) {
  const resource = await db(env, "SELECT file_name FROM resources WHERE id=?", id).first();
  if (!resource?.file_name || !env.UPLOADS) return error("File not found.", 404);
  const object = await env.UPLOADS.get(id);
  if (!object) return error("File not found.", 404);
  const extension = fileExtension(resource.file_name);
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("Content-Type", mimeFor(extension));
  headers.set("Content-Disposition", `attachment; filename="${contentDispositionFilename(resource.file_name)}"`);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Cache-Control", "public, max-age=3600");
  return new Response(object.body, { headers });
}

async function staticResponse(request, env, url) {
  if (url.pathname === "/") return env.ASSETS.fetch(new Request(new URL("/index.html", url), request));
  if (url.pathname === "/account" || url.pathname === "/account/") {
    return env.ASSETS.fetch(new Request(new URL("/account.html", url), request));
  }
  if (url.pathname === "/admin" || url.pathname === "/admin/" || url.pathname === "/admin.html") {
    const session = await readSession(request, env);
    if (!session || session.role !== "admin") return Response.redirect(new URL("/account", url), 303);
    return env.ASSETS.fetch(new Request(new URL("/admin.html", url), request));
  }
  if (url.pathname.startsWith("/topics/")) {
    const category = decodeURIComponent(url.pathname.slice("/topics/".length));
    if (!CATEGORIES.has(category)) return new Response("Not found", { status: 404 });
    return env.ASSETS.fetch(new Request(new URL("/topic.html", url), request));
  }
  if (url.pathname.startsWith("/posts/")) {
    const id = decodeURIComponent(url.pathname.slice("/posts/".length));
    if (!/^[A-Za-z0-9-]{1,80}$/.test(id)) return new Response("Not found", { status: 404 });
    return env.ASSETS.fetch(new Request(new URL("/post.html", url), request));
  }
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (url.pathname.startsWith("/api/")) {
        const response = await handleApi(request, env, url);
        return response || error("Not found.", 404);
      }
      if (url.pathname.startsWith("/uploads/") && request.method === "GET") {
        return uploadResponse(decodeURIComponent(url.pathname.slice("/uploads/".length)), env);
      }
      if (["GET", "HEAD"].includes(request.method)) return staticResponse(request, env, url);
      return error("Method not allowed.", 405);
    } catch (cause) {
      if (cause instanceof InputError) return error(cause.message, 400);
      console.error("Worker request failed.", { name: cause?.name || "Error" });
      return error("The server could not complete that request.", 500);
    }
  },
};
