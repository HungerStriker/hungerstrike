import worker from "../src/index.js";

function mockEnvironment(adminAuthenticated = false) {
  return {
    DB: {
      prepare(sql) {
        return {
          bind() {
            return {
              async first() {
                if (sql.includes("FROM sessions WHERE token_hash")) {
                  return adminAuthenticated
                    ? {
                      token_hash: "session-hash",
                      role: "admin",
                      identity_id: 1,
                      csrf_token: "csrf",
                      expires_at: "2999-01-01T00:00:00Z",
                    }
                    : null;
                }
                if (sql.includes("SELECT id,email FROM admins")) {
                  return adminAuthenticated ? { id: 1, email: "owner@example.test" } : null;
                }
                return null;
              },
              async all() {
                return { results: [] };
              },
              async run() {
                return { meta: { changes: 0, last_row_id: 1 } };
              },
            };
          },
        };
      },
    },
    ASSETS: {
      async fetch(request) {
        return new Response(`asset:${new URL(request.url).pathname}`);
      },
    },
  };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

let response = await worker.fetch(new Request("https://site.test/"), mockEnvironment());
assert(response.status === 200 && await response.text() === "asset:/index.html", "home asset routing");

response = await worker.fetch(new Request("https://site.test/topics/ai"), mockEnvironment());
assert(response.status === 200 && await response.text() === "asset:/topic.html", "topic template routing");

response = await worker.fetch(new Request("https://site.test/admin"), mockEnvironment());
assert(response.status === 303 && response.headers.get("Location") === "https://site.test/account", "admin page is gated");

response = await worker.fetch(new Request("https://site.test/api/admin/content"), mockEnvironment());
assert(response.status === 401, "admin API is gated");

response = await worker.fetch(new Request("https://site.test/api/services"), mockEnvironment());
const services = await response.json();
assert(response.status === 200 && !services.emailEnabled && !services.aiEnabled, "unconfigured services stay disabled");

response = await worker.fetch(new Request("https://site.test/api/register", {
  method: "POST",
  headers: { Origin: "https://attacker.test" },
}), mockEnvironment());
assert(response.status === 403, "cross-origin mutations are rejected");

response = await worker.fetch(new Request("https://site.test/api/admin/content", {
  headers: { Cookie: "hs_session=valid-session" },
}), mockEnvironment(true));
assert(response.status === 200, "authorized admin can load dashboard content without a mutating CSRF check");

console.log("Cloudflare Worker smoke tests passed.");
