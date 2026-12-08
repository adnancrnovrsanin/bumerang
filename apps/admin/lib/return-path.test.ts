import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { sanitizeReturnPath } from "./return-path";

describe("sanitizeReturnPath", () => {
  test("keeps same-origin relative paths", () => {
    assert.equal(sanitizeReturnPath("/?tip=camera&status=available"), "/?tip=camera&status=available");
    assert.equal(sanitizeReturnPath("/kalendar?dan=2026-12-07"), "/kalendar?dan=2026-12-07");
  });

  test("falls back for unsafe input and honours the fallback", () => {
    assert.equal(sanitizeReturnPath(null), "/");
    assert.equal(sanitizeReturnPath("//evil.example/steal"), "/");
    assert.equal(sanitizeReturnPath("/\\evil.example"), "/");
    assert.equal(sanitizeReturnPath("/\t/evil.example"), "/");
    assert.equal(sanitizeReturnPath("/\n/evil.example"), "/");
    assert.equal(sanitizeReturnPath("https://evil.example"), "/");
    assert.equal(sanitizeReturnPath("javascript:alert(1)"), "/");
    assert.equal(sanitizeReturnPath(""), "/");
    assert.equal(sanitizeReturnPath(null, "/iznajmljivanja"), "/iznajmljivanja");
    assert.equal(sanitizeReturnPath("//evil.example", "/iznajmljivanja"), "/iznajmljivanja");
  });
});
