import {
  EQUIPMENT_STATUSES,
  EQUIPMENT_TYPES,
  type EquipmentStatus,
  type EquipmentType,
} from "@bumerang/backend/convex/lib/equipmentMeta";

export type EquipmentTableColumnKind =
  | "identifier_image"
  | "enum"
  | "money"
  | "status"
  | "date_status"
  | "quantity"
  | "actions";

export type EquipmentTableMobilePriority = "high" | "medium" | "low";

export type EquipmentTableColumnId =
  | "name"
  | "type"
  | "pricePerHour"
  | "status"
  | "inspectionDueAt"
  | "newReportsCount"
  | "actions";

export interface EquipmentTableColumnDef {
  id: EquipmentTableColumnId;
  sourceField:
    | "name"
    | "type"
    | "pricePerHour"
    | "status"
    | "inspectionDueAt"
    | "newReportsCount"
    | "_id";
  kind: EquipmentTableColumnKind;
  label: string;
  filterable: boolean;
  sortable: boolean;
  mobilePriority: EquipmentTableMobilePriority;
  isRowHeader: boolean;
  align: "start" | "end";
  visuallyHiddenHeader?: boolean;
  mobileClassName?: string;
}

/**
 * Canonical column registry for the W5 equipment overview DataGrid.
 * Derived UI columns and filter allow-lists read from this single source.
 */
export const EQUIPMENT_TABLE_COLUMNS: readonly EquipmentTableColumnDef[] = [
  {
    id: "name",
    sourceField: "name",
    kind: "identifier_image",
    label: "Oprema",
    filterable: true,
    sortable: false,
    mobilePriority: "high",
    isRowHeader: true,
    align: "start",
  },
  {
    id: "type",
    sourceField: "type",
    kind: "enum",
    label: "Tip",
    filterable: true,
    sortable: false,
    mobilePriority: "medium",
    isRowHeader: false,
    align: "start",
    mobileClassName: "hidden sm:table-cell",
  },
  {
    id: "pricePerHour",
    sourceField: "pricePerHour",
    kind: "money",
    label: "Cena po satu (din)",
    filterable: false,
    sortable: false,
    mobilePriority: "medium",
    isRowHeader: false,
    align: "end",
    mobileClassName: "hidden md:table-cell",
  },
  {
    id: "status",
    sourceField: "status",
    kind: "status",
    label: "Status",
    filterable: true,
    sortable: false,
    mobilePriority: "high",
    isRowHeader: false,
    align: "start",
  },
  {
    id: "inspectionDueAt",
    sourceField: "inspectionDueAt",
    kind: "date_status",
    label: "Sledeća kontrola",
    filterable: false,
    sortable: false,
    mobilePriority: "high",
    isRowHeader: false,
    align: "start",
  },
  {
    id: "newReportsCount",
    sourceField: "newReportsCount",
    kind: "quantity",
    label: "Nove prijave",
    filterable: false,
    sortable: false,
    mobilePriority: "low",
    isRowHeader: false,
    align: "end",
    mobileClassName: "hidden lg:table-cell",
  },
  {
    id: "actions",
    sourceField: "_id",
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

export const EQUIPMENT_FILTER_TYPES = EQUIPMENT_TYPES;
export const EQUIPMENT_FILTER_STATUSES = EQUIPMENT_STATUSES;

const EQUIPMENT_TYPE_SET = new Set<string>(EQUIPMENT_FILTER_TYPES);
const EQUIPMENT_STATUS_SET = new Set<string>(EQUIPMENT_FILTER_STATUSES);

export function isEquipmentTypeFilter(value: string): value is EquipmentType {
  return EQUIPMENT_TYPE_SET.has(value);
}

export function isEquipmentStatusFilter(value: string): value is EquipmentStatus {
  return EQUIPMENT_STATUS_SET.has(value);
}

export type EquipmentListFilters = {
  q: string;
  tip?: EquipmentType;
  status?: EquipmentStatus;
};

/** Parses `?q=&tip=&status=` URL search params, dropping unknown enum values. */
export function parseEquipmentSearchParams(params: URLSearchParams): EquipmentListFilters {
  const q = params.get("q")?.trim() ?? "";
  const rawTip = params.get("tip");
  const rawStatus = params.get("status");

  return {
    q,
    tip: rawTip !== null && isEquipmentTypeFilter(rawTip) ? rawTip : undefined,
    status: rawStatus !== null && isEquipmentStatusFilter(rawStatus) ? rawStatus : undefined,
  };
}

/** Serializes only active equipment filters into a query string (`""` or `"?..."`). */
export function buildEquipmentSearchParams(filters: EquipmentListFilters): string {
  const params = new URLSearchParams();
  const q = filters.q.trim();
  if (q.length > 0) {
    params.set("q", q);
  }
  if (filters.tip !== undefined) {
    params.set("tip", filters.tip);
  }
  if (filters.status !== undefined) {
    params.set("status", filters.status);
  }
  const serialized = params.toString();
  return serialized.length > 0 ? `?${serialized}` : "";
}

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;
const SANITIZE_BASE_ORIGIN = "https://bumerang.local";

/** Accepts only same-origin relative paths starting with `/` and not `//`, else returns `"/"`. */
export function sanitizeReturnPath(raw: string | null): string {
  if (raw === null) {
    return "/";
  }
  const trimmed = raw.trim();
  if (
    trimmed.length === 0 ||
    CONTROL_CHARS_RE.test(trimmed) ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\")
  ) {
    return "/";
  }
  try {
    const parsed = new URL(trimmed, SANITIZE_BASE_ORIGIN);
    if (parsed.origin !== SANITIZE_BASE_ORIGIN) {
      return "/";
    }
  } catch {
    return "/";
  }
  return trimmed;
}
