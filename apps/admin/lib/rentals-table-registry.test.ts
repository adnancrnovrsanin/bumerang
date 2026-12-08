import assert from "node:assert/strict";
import { test } from "node:test";
import {
  PAYMENT_STATUS_FILTERS,
  RENTAL_STATE_FILTERS,
  RENTALS_TABLE_COLUMNS,
  buildRentalsSearchParams,
  hasActiveRentalsFilters,
  parseRentalsSearchParams,
  pruneMissingEquipmentFilter,
} from "./rentals-table-registry";

test("declares the canonical 8 columns and filter allow-lists", () => {
  assert.equal(RENTALS_TABLE_COLUMNS.length, 8);
  assert.equal(RENTALS_TABLE_COLUMNS.find((c) => c.id === "user")?.isRowHeader, true);
  assert.equal(RENTALS_TABLE_COLUMNS.find((c) => c.id === "end")?.mobileClassName, "hidden md:table-cell");
  assert.equal(RENTALS_TABLE_COLUMNS.find((c) => c.id === "payment")?.mobileClassName, "hidden lg:table-cell");
  assert.deepEqual(
    RENTALS_TABLE_COLUMNS.filter((c) => c.filterable).map((c) => c.id),
    ["user", "equipment", "state", "payment"],
  );
  assert.deepEqual(RENTAL_STATE_FILTERS, ["reserved", "active", "completed", "closed", "cancelled", "expired"]);
  assert.deepEqual(PAYMENT_STATUS_FILTERS, ["unpaid", "paid"]);
});

test("parses known values, drops unknown enums, and serializes active filters", () => {
  assert.deepEqual(
    parseRentalsSearchParams(
      new URLSearchParams("q=97&stanje=active&placanje=paid&oprema=abc&korisnik=Ivana"),
    ),
    { q: "97", stanje: "active", placanje: "paid", oprema: "abc", korisnik: "Ivana" },
  );
  assert.deepEqual(
    parseRentalsSearchParams(new URLSearchParams("stanje=bogus&placanje=nope")),
    { q: "", stanje: undefined, placanje: undefined, oprema: undefined, korisnik: "" },
  );
  assert.equal(buildRentalsSearchParams({ q: " 97 ", korisnik: "", stanje: "active" }), "?q=97&stanje=active");
  assert.equal(buildRentalsSearchParams({ q: "", korisnik: "" }), "");
  assert.equal(hasActiveRentalsFilters({ q: "", korisnik: "" }), false);
  assert.equal(hasActiveRentalsFilters({ q: "", korisnik: "", oprema: "e1" }), true);
});

test("drops an equipment filter that is no longer in the options", () => {
  const filters = { q: "", korisnik: "", oprema: "gone" };
  assert.deepEqual(pruneMissingEquipmentFilter(filters, ["e1"]), { q: "", korisnik: "", oprema: undefined });
  assert.equal(pruneMissingEquipmentFilter(filters, ["gone"]), filters);
});
