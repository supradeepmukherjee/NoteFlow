const windowMs = 60_000;
const requests = new Map<string, number>();
let resetAt = 0;

// Per-process guard. Multi-instance deployments also need a shared gateway limit.
export function checkRequestLimit(userId: string, operation: string, now = Date.now()) {
    if (now >= resetAt) {
        requests.clear();
        resetAt = now + windowMs;
    }
    const key = operation + ":" + userId;
    const count = requests.get(key) ?? 0;
    if (count >= 30) {
        return Response.json({ error: "Too many requests. Try again in a minute." }, {
            status: 429,
            headers: { "Retry-After": String(Math.ceil((resetAt - now) / 1000)) },
        });
    }
    requests.set(key, count + 1);
}
