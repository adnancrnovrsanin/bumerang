/// <reference types="vite/client" />
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { registerPassword } from "@convex-dev/auth/components/password/test";
import { registerUsername } from "@convex-dev/auth/components/username/test";
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import * as authModule from "./auth";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

function setup() {
  const t = convexTest(schema, modules);
  registerCore(t);
  registerPassword(t);
  registerUsername(t);
  return t;
}

const valid = {
  firstName: "Marko",
  lastName: "Marković",
  phone: "+381641234567",
  email: "mm210123d@student.etf.bg.ac.rs",
  username: "marko_m",
  password: "lozinka123",
};

describe("seed.createAdmin", () => {
  test("creates an Administrator account that can sign in", async () => {
    const t = setup();

    await t.mutation(internal.seed.createAdmin, {
      username: "admin",
      password: "admin-lozinka",
      firstName: "Ana",
      lastName: "Petrović",
      email: "admin@etf.bg.ac.rs",
      phone: "+381601112233",
    });

    const signIn = await t.mutation(api.auth.signInWithUsernamePassword, {
      username: "admin",
      password: "admin-lozinka",
    });
    if (signIn.status !== "complete") {
      throw new Error(`sign-in failed: ${JSON.stringify(signIn)}`);
    }
    const viewer = await t
      .withIdentity(sessionIdentity(signIn.tokens))
      .query(api.users.viewer, {});
    expect(viewer).toMatchObject({ username: "admin", role: "admin" });
  });

  test("resets the password of an existing Administrator", async () => {
    const t = setup();
    await t.mutation(internal.seed.createAdmin, {
      username: "admin",
      password: "admin-lozinka",
      firstName: "Ana",
      lastName: "Petrović",
      email: "admin@etf.bg.ac.rs",
      phone: "+381601112233",
    });

    const second = await t.mutation(internal.seed.createAdmin, {
      username: "admin",
      password: "nova-admin-lozinka",
      firstName: "Ana",
      lastName: "Petrović",
      email: "admin@etf.bg.ac.rs",
      phone: "+381601112233",
    });

    expect(second.created).toBe(false);
    const signIn = await t.mutation(api.auth.signInWithUsernamePassword, {
      username: "admin",
      password: "nova-admin-lozinka",
    });
    expect(signIn.status).toBe("complete");
  });
});

describe("users.register", () => {
  test("creates a Korisnik account that can sign in", async () => {
    const t = setup();

    const result = await t.mutation(api.users.register, valid);
    expect(result).toEqual({ status: "complete" });

    const signIn = await t.mutation(api.auth.signInWithUsernamePassword, {
      username: "marko_m",
      password: "lozinka123",
    });
    if (signIn.status !== "complete") {
      throw new Error(`sign-in failed: ${JSON.stringify(signIn)}`);
    }
    const viewer = await t
      .withIdentity(sessionIdentity(signIn.tokens))
      .query(api.users.viewer, {});
    expect(viewer).toMatchObject({
      username: "marko_m",
      role: "user",
      firstName: "Marko",
      lastName: "Marković",
    });
  });

  test("rejects an email outside the faculty domains", async () => {
    const t = setup();

    const result = await t.mutation(api.users.register, {
      ...valid,
      email: "marko@gmail.com",
    });

    expect(result).toEqual({
      status: "error",
      errors: [
        {
          field: "email",
          message:
            "Email mora biti na domenu etf.bg.ac.rs ili student.etf.bg.ac.rs.",
        },
      ],
    });
    const signIn = await t.mutation(api.auth.signInWithUsernamePassword, {
      username: "marko_m",
      password: "lozinka123",
    });
    expect(signIn).toEqual({
      status: "error",
      userError: { error: "USER_NOT_FOUND" },
    });
  });

  test("rejects a username another account uses, in any letter case", async () => {
    const t = setup();
    await t.mutation(api.users.register, valid);

    const result = await t.mutation(api.users.register, {
      ...valid,
      email: "drugi@etf.bg.ac.rs",
      username: "Marko_M",
    });

    expect(result).toEqual({
      status: "error",
      errors: [{ field: "username", message: "Korisničko ime je zauzeto." }],
    });
  });

  test("rejects an email another account uses, in any letter case", async () => {
    const t = setup();
    await t.mutation(api.users.register, valid);

    const result = await t.mutation(api.users.register, {
      ...valid,
      email: "MM210123D@student.etf.bg.ac.rs",
      username: "drugi",
    });

    expect(result).toEqual({
      status: "error",
      errors: [{ field: "email", message: "Ovaj email već koristi drugi nalog." }],
    });
  });

  test.each(["ab", "a".repeat(21), "marko m", "marko.m", "šime"])(
    "rejects the username %j",
    async (username) => {
      const t = setup();

      const result = await t.mutation(api.users.register, {
        ...valid,
        username,
      });

      expect(result).toEqual({
        status: "error",
        errors: [
          {
            field: "username",
            message:
              "Korisničko ime ima od 3 do 20 znakova: slova, cifre i donja crta.",
          },
        ],
      });
    },
  );

  test.each(["06412345", "+3816412345678901", "+38164abc123", "381+641234567"])(
    "rejects the phone %j",
    async (phone) => {
      const t = setup();

      const result = await t.mutation(api.users.register, { ...valid, phone });

      expect(result).toEqual({
        status: "error",
        errors: [
          {
            field: "phone",
            message: "Telefon ima od 9 do 15 cifara, sa opcionim + na početku.",
          },
        ],
      });
    },
  );

  test("stores a phone typed with spaces, dashes and parentheses as digits", async () => {
    const t = setup();

    const result = await t.mutation(api.users.register, {
      ...valid,
      phone: "+381 (64) 123-4567",
    });
    expect(result).toEqual({ status: "complete" });

    const signIn = await t.mutation(api.auth.signInWithUsernamePassword, {
      username: "marko_m",
      password: "lozinka123",
    });
    if (signIn.status !== "complete") {
      throw new Error(`sign-in failed: ${JSON.stringify(signIn)}`);
    }
    const viewer = await t
      .withIdentity(sessionIdentity(signIn.tokens))
      .query(api.users.viewer, {});
    expect(viewer?.phone).toBe("+381641234567");
  });

  test("requires first and last name", async () => {
    const t = setup();

    const result = await t.mutation(api.users.register, {
      ...valid,
      firstName: "",
      lastName: "   ",
    });

    expect(result).toEqual({
      status: "error",
      errors: [
        { field: "firstName", message: "Unesi ime." },
        { field: "lastName", message: "Unesi prezime." },
      ],
    });
  });

  test("rejects an email with no part before or after the @", async () => {
    const t = setup();

    const result = await t.mutation(api.users.register, {
      ...valid,
      email: "@etf.bg.ac.rs",
    });

    expect(result).toEqual({
      status: "error",
      errors: [{ field: "email", message: "Unesi ispravan email." }],
    });
  });

  test("rejects a password shorter than 8 characters", async () => {
    const t = setup();

    const result = await t.mutation(api.users.register, {
      ...valid,
      password: "kratka7",
    });

    expect(result).toEqual({
      status: "error",
      errors: [
        { field: "password", message: "Lozinka ima najmanje 8 znakova." },
      ],
    });
  });

  test("rejects a very common password without creating the account", async () => {
    const t = setup();

    const result = await t.mutation(api.users.register, {
      ...valid,
      password: "12345678",
    });

    expect(result).toEqual({
      status: "error",
      errors: [
        {
          field: "password",
          message: "Ova lozinka je previše česta. Izaberi drugu.",
        },
      ],
    });
    const retry = await t.mutation(api.users.register, valid);
    expect(retry).toEqual({ status: "complete" });
  });
});

describe("auth and schema guards", () => {
  test("does not export library changePassword from api.auth", () => {
    expect("changePassword" in api.auth).toBe(false);
    expect("changePassword" in authModule).toBe(false);
  });

  test("rejects direct createUser callback", async () => {
    const t = setup();
    await expect(
      t.mutation(internal.users.createUser, {
        method: { name: "usernamePassword", profile: {} },
      }),
    ).rejects.toThrow();
  });

  test("seed.createAdmin validates required fields and email uniqueness", async () => {
    const t = setup();
    await expect(
      t.mutation(internal.seed.createAdmin, {
        username: "admin",
        password: "admin-lozinka",
        firstName: "",
        lastName: "Petrović",
        email: "admin@etf.bg.ac.rs",
        phone: "+381601112233",
      }),
    ).rejects.toThrow("Unesi ime.");

    await t.mutation(api.users.register, valid);
    await expect(
      t.mutation(internal.seed.createAdmin, {
        username: "admin",
        password: "admin-lozinka",
        firstName: "Ana",
        lastName: "Petrović",
        email: valid.email.toUpperCase(),
        phone: "+381601112233",
      }),
    ).rejects.toThrow("Ovaj email već koristi drugi nalog.");
  });
});

describe("users.updateProfile", () => {
  test("updates admin profile with any valid email, keeps username immutable, and refreshes searchText", async () => {
    const t = setup();
    const { userId } = await t.mutation(internal.seed.createAdmin, {
      username: "admin",
      password: "admin-lozinka",
      firstName: "Ana",
      lastName: "Petrović",
      email: "admin@etf.bg.ac.rs",
      phone: "+381601112233",
    });
    const signIn = await t.mutation(api.auth.signInWithUsernamePassword, {
      username: "admin",
      password: "admin-lozinka",
    });
    if (signIn.status !== "complete") throw new Error("sign-in failed");
    const asAdmin = t.withIdentity(sessionIdentity(signIn.tokens));

    expect(
      await asAdmin.mutation(api.users.updateProfile, {
        firstName: "Anja",
        lastName: "Petrović",
        phone: "+381601112233",
        email: "admin@etf.bg.ac.rs",
      }),
    ).toEqual({ status: "complete" });

    const result = await asAdmin.mutation(api.users.updateProfile, {
      firstName: "Anja",
      lastName: "Kovačević",
      phone: "+381 64 987-6543",
      email: "anja@gmail.com",
    });
    expect(result).toEqual({ status: "complete" });

    const viewer = await asAdmin.query(api.users.viewer, {});
    expect(viewer).toMatchObject({
      username: "admin",
      firstName: "Anja",
      lastName: "Kovačević",
      phone: "+381649876543",
      email: "anja@gmail.com",
    });
    const stored = await t.run(async (ctx) => ctx.db.get("users", userId));
    expect(stored?.searchText).toBe("anja kovačević admin anja@gmail.com");
  });

  test("enforces faculty email for Korisnik and rejects duplicate emails across accounts", async () => {
    const t = setup();
    await t.mutation(internal.seed.createAdmin, {
      username: "admin",
      password: "admin-lozinka",
      firstName: "Ana",
      lastName: "Petrović",
      email: "admin@etf.bg.ac.rs",
      phone: "+381601112233",
    });
    await t.mutation(api.users.register, valid);
    const signIn = await t.mutation(api.auth.signInWithUsernamePassword, {
      username: valid.username,
      password: valid.password,
    });
    if (signIn.status !== "complete") throw new Error("sign-in failed");
    const asUser = t.withIdentity(sessionIdentity(signIn.tokens));

    expect(
      await asUser.mutation(api.users.updateProfile, {
        firstName: "Marko",
        lastName: "Marković",
        phone: valid.phone,
        email: "marko@gmail.com",
      }),
    ).toEqual({
      status: "error",
      errors: [
        {
          field: "email",
          message:
            "Email mora biti na domenu etf.bg.ac.rs ili student.etf.bg.ac.rs.",
        },
      ],
    });

    expect(
      await asUser.mutation(api.users.updateProfile, {
        firstName: "Marko",
        lastName: "Marković",
        phone: valid.phone,
        email: "ADMIN@etf.bg.ac.rs",
      }),
    ).toEqual({
      status: "error",
      errors: [
        { field: "email", message: "Ovaj email već koristi drugi nalog." },
      ],
    });
  });

  test("rejects unauthenticated callers with UNAUTHENTICATED", async () => {
    const t = setup();
    await expect(
      t.mutation(api.users.updateProfile, {
        firstName: "A",
        lastName: "B",
        phone: "+381601112233",
        email: "a@etf.bg.ac.rs",
      }),
    ).rejects.toMatchObject({ data: { code: "UNAUTHENTICATED" } });
  });
});

describe("users.changePassword", () => {
  test("accepts an 8-character password, keeps active session, and applies on next sign-in", async () => {
    const t = setup();
    await t.mutation(internal.seed.createAdmin, {
      username: "admin",
      password: "admin-lozinka",
      firstName: "Ana",
      lastName: "Petrović",
      email: "admin@etf.bg.ac.rs",
      phone: "+381601112233",
    });
    const signIn = await t.mutation(api.auth.signInWithUsernamePassword, {
      username: "admin",
      password: "admin-lozinka",
    });
    if (signIn.status !== "complete") throw new Error("sign-in failed");
    const asAdmin = t.withIdentity(sessionIdentity(signIn.tokens));

    expect(
      await asAdmin.mutation(api.users.changePassword, {
        currentPassword: "admin-lozinka",
        newPassword: "kratka7",
      }),
    ).toEqual({
      status: "error",
      errors: [
        { field: "newPassword", message: "Lozinka ima najmanje 8 znakova." },
      ],
    });

    expect(
      await asAdmin.mutation(api.users.changePassword, {
        currentPassword: "pogresna-lozinka",
        newPassword: "novaloz8",
      }),
    ).toEqual({
      status: "error",
      errors: [
        {
          field: "currentPassword",
          message: "Trenutna lozinka nije tačna.",
        },
      ],
    });

    expect(
      await asAdmin.mutation(api.users.changePassword, {
        currentPassword: "admin-lozinka",
        newPassword: "novaloz8",
      }),
    ).toEqual({ status: "complete" });

    // Current session remains valid
    expect(await asAdmin.query(api.users.viewer, {})).toMatchObject({
      username: "admin",
    });

    // Old password fails, new 8-char password signs in
    expect(
      await t.mutation(api.auth.signInWithUsernamePassword, {
        username: "admin",
        password: "admin-lozinka",
      }),
    ).toMatchObject({ status: "error" });
    expect(
      await t.mutation(api.auth.signInWithUsernamePassword, {
        username: "admin",
        password: "novaloz8",
      }),
    ).toMatchObject({ status: "complete" });
  });

  test("rejects a very common new password", async () => {
    const t = setup();
    await t.mutation(internal.seed.createAdmin, {
      username: "admin",
      password: "admin-lozinka",
      firstName: "Ana",
      lastName: "Petrović",
      email: "admin@etf.bg.ac.rs",
      phone: "+381601112233",
    });
    const signIn = await t.mutation(api.auth.signInWithUsernamePassword, {
      username: "admin",
      password: "admin-lozinka",
    });
    if (signIn.status !== "complete") throw new Error("sign-in failed");
    const asAdmin = t.withIdentity(sessionIdentity(signIn.tokens));

    expect(
      await asAdmin.mutation(api.users.changePassword, {
        currentPassword: "admin-lozinka",
        newPassword: "12345678",
      }),
    ).toEqual({
      status: "error",
      errors: [
        {
          field: "newPassword",
          message: "Ova lozinka je previše česta. Izaberi drugu.",
        },
      ],
    });
  });

  test("throws RATE_LIMITED when password verification exceeds the rate limit", async () => {
    const t = setup();
    await t.mutation(internal.seed.createAdmin, {
      username: "admin",
      password: "admin-lozinka",
      firstName: "Ana",
      lastName: "Petrović",
      email: "admin@etf.bg.ac.rs",
      phone: "+381601112233",
    });
    const signIn = await t.mutation(api.auth.signInWithUsernamePassword, {
      username: "admin",
      password: "admin-lozinka",
    });
    if (signIn.status !== "complete") throw new Error("sign-in failed");
    const asAdmin = t.withIdentity(sessionIdentity(signIn.tokens));

    // 1st verifyPassword was signIn; 4 more failed attempts exhaust the 5-token bucket.
    for (let i = 0; i < 4; i++) {
      expect(
        await asAdmin.mutation(api.users.changePassword, {
          currentPassword: "pogresna-lozinka",
          newPassword: "novaloz8",
        }),
      ).toEqual({
        status: "error",
        errors: [
          {
            field: "currentPassword",
            message: "Trenutna lozinka nije tačna.",
          },
        ],
      });
    }

    await expect(
      asAdmin.mutation(api.users.changePassword, {
        currentPassword: "pogresna-lozinka",
        newPassword: "novaloz8",
      }),
    ).rejects.toMatchObject({ data: { code: "RATE_LIMITED" } });
  });
});
