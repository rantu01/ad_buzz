import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fetchWithFirebaseAuth } from "../lib/firebaseAuthFetch.js";

describe("fetchWithFirebaseAuth", () => {
  it("refreshes and retries once when the server rejects an ID token", async () => {
    const originalFetch = globalThis.fetch;
    const tokenCalls = [];
    const requests = [];
    const user = {
      async getIdToken(forceRefresh = false) {
        tokenCalls.push(forceRefresh);
        return forceRefresh ? "fresh-token" : "cached-token";
      },
    };

    globalThis.fetch = async (_url, options) => {
      requests.push(options.headers.get("Authorization"));
      return new Response(null, { status: requests.length === 1 ? 401 : 200 });
    };

    try {
      const response = await fetchWithFirebaseAuth("/api/protected", {}, user);
      assert.equal(response.status, 200);
      assert.deepEqual(tokenCalls, [false, true]);
      assert.equal(requests.length, 2);
      assert.equal(requests[0], "Bearer cached-token");
      assert.equal(requests[1], "Bearer fresh-token");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("does not refresh or retry a request without a Firebase user", async () => {
    const originalFetch = globalThis.fetch;
    let requestCount = 0;
    globalThis.fetch = async () => {
      requestCount += 1;
      return new Response(null, { status: 401 });
    };

    try {
      const response = await fetchWithFirebaseAuth("/api/protected");
      assert.equal(response.status, 401);
      assert.equal(requestCount, 1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("does not retry authorization failures", async () => {
    const originalFetch = globalThis.fetch;
    let tokenCalls = 0;
    let requestCount = 0;
    const user = {
      async getIdToken() {
        tokenCalls += 1;
        return "valid-token";
      },
    };
    globalThis.fetch = async () => {
      requestCount += 1;
      return new Response(null, { status: 403 });
    };

    try {
      const response = await fetchWithFirebaseAuth("/api/protected", {}, user);
      assert.equal(response.status, 403);
      assert.equal(tokenCalls, 1);
      assert.equal(requestCount, 1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
