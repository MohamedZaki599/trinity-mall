import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const vercelConfig = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));

test("schedules lead notifications daily and leaves retention unscheduled", () => {
  assert.deepEqual(vercelConfig.crons, [
    { path: "/api/cron/lead-notifications", schedule: "5 3 * * *" },
  ]);
  assert.equal(vercelConfig.crons.some(({ path }) => path === "/api/cron/retention"), false);
});
