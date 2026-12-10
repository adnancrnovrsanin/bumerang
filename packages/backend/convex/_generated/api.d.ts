/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as adminRentalClose from "../adminRentalClose.js";
import type * as adminRentals from "../adminRentals.js";
import type * as auth from "../auth.js";
import type * as catalog from "../catalog.js";
import type * as clock from "../clock.js";
import type * as counters from "../counters.js";
import type * as crons from "../crons.js";
import type * as dashboard from "../dashboard.js";
import type * as dev from "../dev.js";
import type * as equipment from "../equipment.js";
import type * as files from "../files.js";
import type * as inspections from "../inspections.js";
import type * as lib_accounts from "../lib/accounts.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_availability from "../lib/availability.js";
import type * as lib_convexErrors from "../lib/convexErrors.js";
import type * as lib_counters from "../lib/counters.js";
import type * as lib_equipmentDayAvailability from "../lib/equipmentDayAvailability.js";
import type * as lib_equipmentLifecycle from "../lib/equipmentLifecycle.js";
import type * as lib_equipmentMeta from "../lib/equipmentMeta.js";
import type * as lib_equipmentStatus from "../lib/equipmentStatus.js";
import type * as lib_errors from "../lib/errors.js";
import type * as lib_extensionInputs from "../lib/extensionInputs.js";
import type * as lib_finalizeRental from "../lib/finalizeRental.js";
import type * as lib_notificationMessages from "../lib/notificationMessages.js";
import type * as lib_notify from "../lib/notify.js";
import type * as lib_occupancy from "../lib/occupancy.js";
import type * as lib_pricing from "../lib/pricing.js";
import type * as lib_reference from "../lib/reference.js";
import type * as lib_rentalLifecycle from "../lib/rentalLifecycle.js";
import type * as lib_rentalListRead from "../lib/rentalListRead.js";
import type * as lib_rentalMeta from "../lib/rentalMeta.js";
import type * as lib_rentalTimeline from "../lib/rentalTimeline.js";
import type * as lib_reservationRules from "../lib/reservationRules.js";
import type * as lib_seedAssets from "../lib/seedAssets.js";
import type * as lib_time from "../lib/time.js";
import type * as lib_uploads from "../lib/uploads.js";
import type * as lib_validation from "../lib/validation.js";
import type * as notifications from "../notifications.js";
import type * as pickupPoints from "../pickupPoints.js";
import type * as problemReports from "../problemReports.js";
import type * as rentals from "../rentals.js";
import type * as reservations from "../reservations.js";
import type * as seed from "../seed.js";
import type * as timeEngine from "../timeEngine.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  adminRentalClose: typeof adminRentalClose;
  adminRentals: typeof adminRentals;
  auth: typeof auth;
  catalog: typeof catalog;
  clock: typeof clock;
  counters: typeof counters;
  crons: typeof crons;
  dashboard: typeof dashboard;
  dev: typeof dev;
  equipment: typeof equipment;
  files: typeof files;
  inspections: typeof inspections;
  "lib/accounts": typeof lib_accounts;
  "lib/auth": typeof lib_auth;
  "lib/availability": typeof lib_availability;
  "lib/convexErrors": typeof lib_convexErrors;
  "lib/counters": typeof lib_counters;
  "lib/equipmentDayAvailability": typeof lib_equipmentDayAvailability;
  "lib/equipmentLifecycle": typeof lib_equipmentLifecycle;
  "lib/equipmentMeta": typeof lib_equipmentMeta;
  "lib/equipmentStatus": typeof lib_equipmentStatus;
  "lib/errors": typeof lib_errors;
  "lib/extensionInputs": typeof lib_extensionInputs;
  "lib/finalizeRental": typeof lib_finalizeRental;
  "lib/notificationMessages": typeof lib_notificationMessages;
  "lib/notify": typeof lib_notify;
  "lib/occupancy": typeof lib_occupancy;
  "lib/pricing": typeof lib_pricing;
  "lib/reference": typeof lib_reference;
  "lib/rentalLifecycle": typeof lib_rentalLifecycle;
  "lib/rentalListRead": typeof lib_rentalListRead;
  "lib/rentalMeta": typeof lib_rentalMeta;
  "lib/rentalTimeline": typeof lib_rentalTimeline;
  "lib/reservationRules": typeof lib_reservationRules;
  "lib/seedAssets": typeof lib_seedAssets;
  "lib/time": typeof lib_time;
  "lib/uploads": typeof lib_uploads;
  "lib/validation": typeof lib_validation;
  notifications: typeof notifications;
  pickupPoints: typeof pickupPoints;
  problemReports: typeof problemReports;
  rentals: typeof rentals;
  reservations: typeof reservations;
  seed: typeof seed;
  timeEngine: typeof timeEngine;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authPassword: import("@convex-dev/auth/components/password/_generated/component.js").ComponentApi<"authPassword">;
  authUsername: import("@convex-dev/auth/components/username/_generated/component.js").ComponentApi<"authUsername">;
};
