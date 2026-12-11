---
tags: [tldr]
max_turns: 12
timeout_seconds: 300
allowed_tools: [Skill]
---

Can you give me a short summary of this change that I can paste at the top of the PR for the reviewer?

```diff
--- a/src/api/client.ts
+++ b/src/api/client.ts
@@ -10,10 +10,16 @@ type Opts = { maxRetries?: number };
 export async function fetchJson(url: string, opts: Opts = {}) {
-  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
-  if (!res.ok) throw new HttpError(res.status);
-  return res.json();
+  const maxRetries = opts.maxRetries ?? 3;
+  for (let attempt = 0; ; attempt++) {
+    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
+    if (res.ok) return res.json();
+    if (res.status < 500 || attempt >= maxRetries) {
+      throw new HttpError(res.status);
+    }
+    await sleep(200 * 2 ** attempt);
+  }
 }
--- a/src/api/client.test.ts
+++ b/src/api/client.test.ts
@@ -20,3 +20,16 @@ describe('fetchJson', () => {
+  it('retries a 503 and then succeeds', async () => {
+    mockFetch([503, 503, 200]);
+    await expect(fetchJson('/a')).resolves.toEqual({ ok: true });
+    expect(fetch).toHaveBeenCalledTimes(3);
+  });
+  it('does not retry a 404', async () => {
+    mockFetch([404]);
+    await expect(fetchJson('/a')).rejects.toThrow(HttpError);
+    expect(fetch).toHaveBeenCalledTimes(1);
+  });
+  it('gives up after maxRetries', async () => {
+    mockFetch([500, 500, 500, 500]);
+    await expect(fetchJson('/a')).rejects.toThrow(HttpError);
+  });
 });
```
