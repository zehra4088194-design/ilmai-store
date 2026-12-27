import test from "node:test";
import assert from "node:assert/strict";
import { mobileCallback, sameStorePost, validMobileCode } from "./mobile";

test("Only the mobile Google marker can return a PKCE code to the fixed app scheme", () => {
  const state = "b".repeat(64);
  const path = "/mobile/google/" + state;
  const code = "abcd-efgh-1234567";
  for (const next of [null, "/auth/reset-password", "/account", path + "/x", path + "\n", "//evil", path + "?url=https://evil"]) {
    assert.equal(mobileCallback(next, code), null);
  }
  assert.equal(mobileCallback(path, code), "ilmaistore://auth/finish?state=" + state + "&code=" + code);
  assert.equal(mobileCallback(path, null), "ilmaistore://auth/finish?state=" + state + "&error=cancelled");
  for (const value of [null, 1, "", "a".repeat(513), code + "&redirect=evil"]) assert.equal(validMobileCode(value), false);
});

test("Mobile session posts require a Store origin, app header and JSON", () => {
  const origin = "https://ilmai.store";
  const headers = {origin, "x-ilmai-mobile": "1", "content-type":"application/json"};
  for (const [changes, expected] of [[{},true],[{origin:"https://evil.test"},false],[{"x-ilmai-mobile":""},false],[{"content-type":"text/plain"},false]] as const) {
    assert.equal(sameStorePost(new Request(origin, {method:"POST",headers:{...headers,...changes}}), origin), expected);
  }
});
