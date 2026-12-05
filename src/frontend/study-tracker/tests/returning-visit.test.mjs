import test from "node:test";
import assert from "node:assert/strict";
import * as tracker from "../app/components/auth/returningVisit.ts";
import * as challenge from "../../acedemic-challenge/app/components/auth/returningVisit.ts";

class Storage {
  #values = new Map();
  getItem(key) { return this.#values.get(key) ?? null; }
  setItem(key, value) { this.#values.set(key, String(value)); }
  removeItem(key) { this.#values.delete(key); }
}

function resetStorage() {
  globalThis.localStorage = new Storage();
  globalThis.sessionStorage = new Storage();
}

for (const [name, app] of [["tracker", tracker], ["challenge", challenge]]) {
  test(`${name}: first visit shows welcome; authenticated return attempts SSO once`, () => {
    resetStorage();
    assert.equal(app.returningVisitAction(), "welcome");
    app.markVisitAuthenticated();
    assert.equal(app.returningVisitAction(), "sso");
    assert.equal(app.returningVisitAction(), "manual");
    app.markAuthenticationSucceeded();
    assert.equal(app.returningVisitAction(), "sso");
  });

  test(`${name}: explicit logout requires manual authentication until success`, () => {
    resetStorage();
    app.markVisitAuthenticated();
    app.markExplicitLogout();
    assert.equal(app.returningVisitAction(), "manual");
    globalThis.sessionStorage = new Storage();
    assert.equal(app.returningVisitAction(), "manual");
    app.markAuthenticationSucceeded();
    assert.equal(app.returningVisitAction(), "sso");
  });

  test(`${name}: authentication alone does not skip incomplete first-time setup`, () => {
    resetStorage();
    app.markAuthenticationSucceeded();
    assert.equal(app.returningVisitAction(), "welcome");
    app.markVisitAuthenticated();
    assert.equal(app.returningVisitAction(), "sso");
  });
}

test("each app independently tracks visits, logout, and attempts", () => {
  resetStorage();
  tracker.markVisitAuthenticated();
  assert.equal(challenge.returningVisitAction(), "welcome");
  challenge.markVisitAuthenticated();
  assert.equal(challenge.returningVisitAction(), "sso");
  tracker.markExplicitLogout();
  assert.equal(tracker.returningVisitAction(), "manual");
  assert.equal(challenge.returningVisitAction(), "manual");
  challenge.markAuthenticationSucceeded();
  assert.equal(challenge.returningVisitAction(), "sso");
  assert.equal(tracker.returningVisitAction(), "manual");
});
