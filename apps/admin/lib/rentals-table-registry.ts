import type { RentalState } from "@bumerang/backend/convex/lib/occupancy";
import type { PaymentStatus } from "@bumerang/backend/convex/lib/rentalMeta";

export type RentalsTableColumnKind =
  | "user"
  | "equipment"
  | "timestamp"
  | "end"
  | "money"
  | "state"
  | "payment"
  | "actions";

export type RentalsTableMobilePriority = "high" | "medium" | "low";

export type RentalsTableColumnId =
  | "user"
  | "equipment"
  | "start"
  | "end"
  | "amount"
  | "state"
  | "payment"
  | "actions";

export interface RentalsTableColumnDef {
  id: RentalsTableColumnId;
  kind: RentalsTableColumnKind;
  label: string;
  filterable: boolean;
  sortable: boolean;
  mobilePriority: RentalsTableMobilePriority;
  isRowHeader: boolean;
  align: "start" | "end";
  visuallyHiddenHeader?: boolean;
  mobileClassName?: string;
}

/**
 * Canonical column registry for the W11 rentals overview DataGrid.
 * Derived UI columns and filter allow-lists read from this single source.
 */
export const RENTALS_TABLE_COLUMNS: readonly RentalsTableColumnDef[] = [
  {
    id: "user",
    kind: "user",
    label: "Korisnik",
    filterable: true,
    sortable: false,
    mobilePriority: "high",
    isRowHeader: true,
    align: "start",
  },
  {
    id: "equipment",
    kind: "equipment",
    label: "Oprema",
    filterable: true,
    sortable: false,
    mobilePriority: "high",
    isRowHeader: false,
    align: "start",
  },
  {
    id: "start",
    kind: "timestamp",
    label: "Početak",
    filterable: false,
    sortable: false,
    mobilePriority: "high",
    isRowHeader: false,
    align: "start",
  },
  {
    id: "end",
    kind: "end",
    label: "Kraj",
    filterable: false,
    sortable: false,
    mobilePriority: "medium",
    isRowHeader: false,
    align: "start",
    mobileClassName: "hidden md:table-cell",
  },
  {
    id: "amount",
    kind: "money",
    label: "Iznos",
    filterable: false,
    sortable: false,
    mobilePriority: "medium",
    isRowHeader: false,
    align: "end",
  },
  {
    id: "state",
    kind: "state",
    label: "Stanje",
    filterable: true,
    sortable: false,
    mobilePriority: "high",
    isRowHeader: false,
    align: "start",
  },
  {
    id: "payment",
    kind: "payment",
    label: "Plaćanje",
    filterable: true,
    sortable: false,
    mobilePriority: "low",
    isRowHeader: false,
    align: "start",
    mobileClassName: "hidden lg:table-cell",
  },
  {
    id: "actions",
    kind: "actions",
    label: "Akcije",
    filterable: false,
    sortable: false,
    mobilePriority: "high",
    isRowHeader: false,
    align: "end",
    visuallyHiddenHeader: true,
  },
] as const;

/** Label for the per-row link to the rental detail page. */
export const RENTALS_TABLE_ACTION_LABEL = "Detalj";

export const RENTAL_STATE_FILTERS = [
  "reserved",
  "active",
  "completed",
  "closed",
  "cancelled",
  "expired",
] as const satisfies readonly RentalState[];

export const PAYMENT_STATUS_FILTERS = ["unpaid", "paid"] as const satisfies readonly PaymentStatus[];

const RENTAL_STATE_SET = new Set<string>(RENTAL_STATE_FILTERS);
const PAYMENT_STATUS_SET = new Set<string>(PAYMENT_STATUS_FILTERS);

export function isRentalStateFilter(value: string): value is RentalState {
  return RENTAL_STATE_SET.has(value);
}

export function isPaymentStatusFilter(value: string): value is PaymentStatus {
  return PAYMENT_STATUS_SET.has(value);
}

export type RentalsListFilters = {
  q: string;
  stanje?: RentalState;
  placanje?: PaymentStatus;
  oprema?: string;
  korisnik: string;
};

/** Parses `?q=&stanje=&placanje=&oprema=&korisnik=` URL params, dropping unknown enum values. */
export function parseRentalsSearchParams(params: URLSearchParams): RentalsListFilters {
  const rawStanje = params.get("stanje");
  const rawPlacanje = params.get("placanje");
  const oprema = params.get("oprema")?.trim() ?? "";

  return {
    q: params.get("q")?.trim() ?? "",
    stanje: rawStanje !== null && isRentalStateFilter(rawStanje) ? rawStanje : undefined,
    placanje: rawPlacanje !== null && isPaymentStatusFilter(rawPlacanje) ? rawPlacanje : undefined,
    oprema: oprema.length > 0 ? oprema : undefined,
    korisnik: params.get("korisnik")?.trim() ?? "",
  };
}

/** Serializes only active rentals filters into a query string (`""` or `"?..."`). */
export function buildRentalsSearchParams(filters: RentalsListFilters): string {
  const params = new URLSearchParams();
  const q = filters.q.trim();
  if (q.length > 0) {
    params.set("q", q);
  }
  if (filters.stanje !== undefined) {
    params.set("stanje", filters.stanje);
  }
  if (filters.placanje !== undefined) {
    params.set("placanje", filters.placanje);
  }
  const oprema = filters.oprema?.trim() ?? "";
  if (oprema.length > 0) {
    params.set("oprema", oprema);
  }
  const korisnik = filters.korisnik.trim();
  if (korisnik.length > 0) {
    params.set("korisnik", korisnik);
  }
  const serialized = params.toString();
  return serialized.length > 0 ? `?${serialized}` : "";
}

/** True when any search text or filter would narrow the rentals list. */
export function hasActiveRentalsFilters(filters: RentalsListFilters): boolean {
  return buildRentalsSearchParams(filters) !== "";
}

/** Drops `oprema` when the id is not among the loaded equipment options; otherwise returns the same object. */
export function pruneMissingEquipmentFilter(
  filters: RentalsListFilters,
  equipmentIds: readonly string[],
): RentalsListFilters {
  if (filters.oprema === undefined || equipmentIds.includes(filters.oprema)) {
    return filters;
  }
  return { ...filters, oprema: undefined };
}
