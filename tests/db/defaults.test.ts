import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect, IDS } from "./helpers";

let db: Client;
beforeAll(async () => {
  db = await connect();
});
afterAll(async () => {
  await db.end();
});

describe("default settings and switches (docs/07)", () => {
  it("min_age_live is 13", async () => {
    const r = await db.query("select value from public.platform_settings where key = 'min_age_live'");
    expect(r.rows[0].value).toBe(13);
  });

  it("access and audience switches match Milestone 1", async () => {
    const r = await db.query("select key, enabled, is_sensitive from public.feature_switches");
    const s = Object.fromEntries(r.rows.map((x) => [x.key, x]));
    expect(s["access.private_testing"]).toMatchObject({ enabled: true, is_sensitive: true });
    expect(s["app.tutoring"]).toMatchObject({ enabled: true, is_sensitive: true });
    expect(s["app.signup"]).toMatchObject({ enabled: true, is_sensitive: true });
    expect(s["audience.child_10_12"]).toMatchObject({ enabled: false, is_sensitive: true });
    expect(s["audience.teen_13_17"]).toMatchObject({ enabled: false, is_sensitive: true });
    expect(s["audience.adult"]).toMatchObject({ enabled: true, is_sensitive: true });
    expect(s["country.US"]).toMatchObject({ enabled: true });
    expect(s["language.en"]).toMatchObject({ enabled: true });
    expect(s["mode.tutor"].enabled).toBe(true);
    expect(s["mode.quiz_me"].enabled).toBe(true);
    for (const m of ["check_writing", "walk_through", "devils_advocate", "spot_the_mistake", "study_plan"]) {
      expect(s[`mode.${m}`].enabled, m).toBe(false);
    }
    const enabledCountries = r.rows.filter((x) => x.key.startsWith("country.") && x.enabled).map((x) => x.key);
    expect(enabledCountries).toEqual(["country.US"]);
  });
});

describe("synthetic seed (local and test databases only)", () => {
  it("every seeded account is synthetic and uses a reserved .invalid address", async () => {
    const r = await db.query(
      "select a.id, a.is_synthetic, u.email from public.accounts a join auth.users u on u.id = a.id where a.id = any($1)",
      [Object.values(IDS)],
    );
    expect(r.rows).toHaveLength(Object.keys(IDS).length);
    for (const row of r.rows) {
      expect(row.is_synthetic).toBe(true);
      expect(row.email).toMatch(/\.invalid$/);
    }
  });

  it("the teen uses a parent-managed username linked to the synthetic parent", async () => {
    const r = await db.query("select username_normalized, managed_by_parent from public.learner_logins where learner_id = $1", [IDS.teen]);
    expect(r.rows[0]).toEqual({ username_normalized: "synth_teen", managed_by_parent: IDS.parent });
  });
});
