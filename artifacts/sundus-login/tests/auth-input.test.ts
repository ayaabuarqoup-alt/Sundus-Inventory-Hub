import test from "node:test";
import assert from "node:assert/strict";
import { invitationTokenFromLink, pinPairValid } from "../src/auth-input";
test("only reset-token fragments are accepted; query and old invitation links rejected",()=>{
  const token="a".repeat(43);
  assert.equal(invitationTokenFromLink(`https://example.invalid/#reset=${token}`),token);
  assert.equal(invitationTokenFromLink(`https://example.invalid/#invite=${token}`),null);
  assert.equal(invitationTokenFromLink(`https://example.invalid/?reset=${token}`),null);
  assert.equal(invitationTokenFromLink(`javascript:alert(1)#reset=${token}`),null);
  assert.equal(invitationTokenFromLink("not a link"),null);
});
test("six-digit PIN confirmation accepts leading zeroes and rejects four digits",()=>{
  assert.equal(pinPairValid("019283","019283"),true);
  assert.equal(pinPairValid("019283","019284"),false);
  assert.equal(pinPairValid("1937","1937"),false);
  assert.equal(pinPairValid("abcxyz","abcxyz"),false);
  assert.equal(pinPairValid("٠١٩٢٨٣","٠١٩٢٨٣"),false);
});
