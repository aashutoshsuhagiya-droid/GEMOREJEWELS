import assert from "node:assert/strict";

// Configure content through the existing admin API; never rewrite repository data.
const origin = process.env.CJ_ORIGIN || "http://localhost:3000";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname), "This helper is for the local demo only.");
const login = await fetch(origin + "/api/auth/login", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: "storefront-review@example.test", password: "demo123", role: "Admin" }),
});
assert.ok(login.ok, "Local demo login failed.");
const cookie = login.headers.get("set-cookie").split(";")[0];
const response = await fetch(origin + "/api/admin/settings", { headers: { cookie } });
assert.ok(response.ok);
const before = await response.json();
const cities = ["Mumbai", "Delhi NCR", "Bengaluru", "Hyderabad", "Pune"];
const updated = await fetch(origin + "/api/admin/settings", {
  method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ value: { cities } }),
});
assert.ok(updated.ok, "City configuration failed.");
const after = await updated.json();
const { cities: previousCities, ...previousSettings } = before;
const { cities: nextCities, ...nextSettings } = after;
assert.deepEqual(nextSettings, previousSettings, "Other store settings must stay unchanged.");
assert.deepEqual(nextCities, cities);
const live = await (await fetch(origin + "/api/storefront/settings")).json();
assert.deepEqual(live.cities, cities);
console.log("Configured live showroom cities at " + origin + ": " + cities.join(", ") + ". Other settings preserved.");
