import test from "node:test";
import assert from "node:assert/strict";
import { invitationTokenFromLink, pinPairValid } from "../src/auth-input";

test("invitation parser accepts only correctly shaped fragment tokens", () => {
  const token = "a".repeat(43);
  assert.equal(invitationTokenFromLink(`https://example.invalid/#invite=${token}`), token);
  assert.equal(invitationTokenFromLink(`https://example.invalid/?invite=${token}`), null);
  assert.equal(invitationTokenFromLink(`javascript:alert(1)#invite=${token}`), null);
  assert.equal(invitationTokenFromLink("not a link"), null);
  assert.equal(invitationTokenFromLink("https://example.invalid/#invite=short"), null);
  assert.equal(invitationTokenFromLink(`https://example.invalid/#invite=${"a".repeat(44)}`), null);
});
test("PIN confirmation is exactly four ASCII digits, including leading zeroes", () => {
  assert.equal(pinPairValid("0123", "0123"), true);
  assert.equal(pinPairValid("0123", "1230"), false);
  assert.equal(pinPairValid("12345", "12345"), false);
  assert.equal(pinPairValid("123", "123"), false);
  assert.equal(pinPairValid("abcd", "abcd"), false);
  assert.equal(pinPairValid("١٢٣٤", "١٢٣٤"), false);
});
