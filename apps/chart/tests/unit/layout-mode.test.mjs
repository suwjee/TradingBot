import assert from "node:assert/strict";
import test from "node:test";
import { browserRequestsDesktopSite, workstationScale } from "../../src/platform/layout-mode.js";

test("desktop site identity on a touch device uses desktop layout", () => {
  const environment = (userAgent, coarse, maxTouchPoints = 0) => ({
    navigator: { userAgent, maxTouchPoints },
    matchMedia: () => ({ matches: coarse }),
  });
  assert.equal(browserRequestsDesktopSite(environment("Mozilla/5.0 (X11; Linux x86_64)", true, 5)), true);
  assert.equal(browserRequestsDesktopSite(environment("Mozilla/5.0 (Macintosh; Intel Mac OS X)", false, 5)), true);
  assert.equal(browserRequestsDesktopSite(environment("Mozilla/5.0 (Linux; Android 14) Mobile", true, 5)), false);
  assert.equal(browserRequestsDesktopSite(environment("Mozilla/5.0 (Linux; Android 14)", true, 5)), false);
  assert.equal(browserRequestsDesktopSite(environment("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", false)), false);
});

test("desktop site scales the current desktop layout to the available viewport", () => {
  assert.equal(workstationScale(100, 390, true), 390 / 1440);
  assert.equal(workstationScale(150, 720, true), .75);
  assert.equal(workstationScale(100, 1920, true), 1);
  assert.equal(workstationScale(150, 390, false), 1.5);
});
