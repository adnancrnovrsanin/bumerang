"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuthActions } from "@convex-dev/auth/react";
import { useQuery } from "convex/react";
import {
  ArrowRightFromSquare,
  Box,
  Calendar,
  Clock,
  Person,
  ShieldCheck,
  TriangleExclamation,
} from "@gravity-ui/icons";
import { Alert, Avatar, Button, Chip, Dropdown, Label, Toast } from "@heroui/react";
import { Sidebar, useSidebar } from "@heroui-pro/react";
import { api } from "@bumerang/backend/convex/_generated/api";
import { BrandLogo } from "@/components/brand-logo";
import { useConnectionStatus } from "@/lib/connection-gate";
import type { Viewer } from "@/lib/convexAuth";
import { useBelgradeTodayStartMs } from "@/lib/today";

type CounterKey = "inspectionsDue" | "newReports" | "overdueRentals";

type NavItem = {
  id: string;
  label: string;
  href: string;
  Icon: typeof Box;
  counterKey?: CounterKey;
};

const NAV_ITEMS: readonly NavItem[] = [
  { id: "equipment", label: "Oprema", href: "/", Icon: Box },
  {
    id: "inspections",
    label: "Kontrola opreme",
    href: "/kontrola",
    Icon: ShieldCheck,
    counterKey: "inspectionsDue",
  },
  {
    id: "reports",
    label: "Prijave problema",
    href: "/prijave",
    Icon: TriangleExclamation,
    counterKey: "newReports",
  },
  {
    id: "rentals",
    label: "Iznajmljivanja",
    href: "/iznajmljivanja",
    Icon: Clock,
    counterKey: "overdueRentals",
  },
  {
    id: "calendar",
    label: "Kalendar rezervacija",
    href: "/kalendar",
    Icon: Calendar,
  },
];

function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return (
      pathname === "/" ||
      pathname === "/oprema" ||
      pathname.startsWith("/oprema/")
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function getViewerDisplay(viewer: Viewer): { fullName: string; initials: string } {
  const fullName =
    [viewer.firstName, viewer.lastName].filter(Boolean).join(" ") ||
    viewer.username;
  const initials =
    [viewer.firstName?.[0], viewer.lastName?.[0]]
      .filter(Boolean)
      .join("")
      .toUpperCase() || viewer.username.slice(0, 2).toUpperCase();
  return { fullName, initials };
}

function SidebarBrand() {
  const { isOpen, isMobile } = useSidebar();
  const isCollapsedIcon = !isMobile && !isOpen;

  if (isCollapsedIcon) {
    return (
      <Link
        href="/"
        aria-label="Bumerang — početna"
        className="flex size-8 items-center justify-center rounded-lg"
      >
        <Image
          src="/bumerang-logo/bumerang-ikonica.svg"
          alt="Bumerang"
          width={24}
          height={24}
          className="size-6 shrink-0"
          priority
        />
      </Link>
    );
  }

  return (
    <Link
      href="/"
      aria-label="Bumerang — početna"
      className="inline-flex items-center px-1 py-1"
    >
      <BrandLogo />
    </Link>
  );
}

function SidebarUserMenu({ viewer }: { viewer: Viewer }) {
  const router = useRouter();
  const { signOut } = useAuthActions();
  const { isOpen, isMobile, setMobileOpen } = useSidebar();
  const [signingOut, setSigningOut] = useState(false);

  const isCollapsedIcon = !isMobile && !isOpen;
  const { fullName, initials } = getViewerDisplay(viewer);

  async function handleSignOut() {
    if (signingOut) {
      return;
    }
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
      if (isMobile) {
        setMobileOpen(false);
      }
      router.replace("/prijava");
    }
  }

  return (
    <Dropdown>
      <Button
        variant="ghost"
        fullWidth={!isCollapsedIcon}
        isIconOnly={isCollapsedIcon}
        className={
          isCollapsedIcon
            ? "mx-auto justify-center"
            : "h-auto justify-start gap-2.5 px-2 py-2"
        }
        aria-label={`Korisnički meni: ${fullName}`}
      >
        <Avatar size="sm" className="shrink-0">
          <Avatar.Fallback>{initials}</Avatar.Fallback>
        </Avatar>
        <span
          className="flex min-w-0 flex-1 flex-col items-start text-left"
          data-sidebar="label"
        >
          <span className="w-full truncate text-sm font-medium text-foreground">
            {fullName}
          </span>
          <span className="w-full truncate text-xs text-muted">
            @{viewer.username}
          </span>
        </span>
      </Button>
      <Dropdown.Popover aria-label="Korisnički meni" placement="top start" offset={6}>
        <Dropdown.Menu
          aria-label="Korisnički meni"
          onAction={(key) => {
            if (key === "profile") {
              if (isMobile) {
                setMobileOpen(false);
              }
              router.push("/profil");
              return;
            }
            if (key === "signout") {
              void handleSignOut();
            }
          }}
        >
          <Dropdown.Item id="profile" textValue="Moj profil">
            <Person className="size-4 shrink-0 text-muted" aria-hidden="true" />
            <Label>Moj profil</Label>
          </Dropdown.Item>
          <Dropdown.Item
            id="signout"
            textValue="Odjavi se"
            variant="danger"
            isDisabled={signingOut}
          >
            <ArrowRightFromSquare
              className="size-4 shrink-0 text-danger"
              aria-hidden="true"
            />
            <Label>{signingOut ? "Odjavljivanje..." : "Odjavi se"}</Label>
          </Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

function SidebarContentParts({
  idPrefix = "",
  pathname,
  counters,
  viewer,
}: {
  idPrefix?: string;
  pathname: string;
  counters:
    | {
        inspectionsDue: number;
        newReports: number;
        overdueRentals: number;
      }
    | undefined;
  viewer: Viewer;
}) {
  return (
    <>
      <Sidebar.Header>
        <SidebarBrand />
      </Sidebar.Header>
      <Sidebar.Content>
        <Sidebar.Group>
          <Sidebar.GroupLabel>Upravljanje</Sidebar.GroupLabel>
          <Sidebar.Menu aria-label="Upravljanje">
            {NAV_ITEMS.map((item) => {
              const badgeCount = item.counterKey
                ? (counters?.[item.counterKey] ?? 0)
                : 0;
              return (
                <Sidebar.MenuItem
                  key={`${idPrefix}${item.id}`}
                  id={`${idPrefix}${item.id}`}
                  href={item.href}
                  isCurrent={isNavItemActive(pathname, item.href)}
                  textValue={item.label}
                  tooltip={item.label}
                >
                  <Sidebar.MenuIcon>
                    <item.Icon className="size-4" aria-hidden="true" />
                  </Sidebar.MenuIcon>
                  <Sidebar.MenuLabel>{item.label}</Sidebar.MenuLabel>
                  {badgeCount > 0 ? (
                    <Sidebar.MenuChip>
                      <Chip color="warning" size="sm" variant="soft">
                        <Chip.Label className="tabular-nums">
                          {badgeCount}
                        </Chip.Label>
                      </Chip>
                    </Sidebar.MenuChip>
                  ) : null}
                </Sidebar.MenuItem>
              );
            })}
          </Sidebar.Menu>
        </Sidebar.Group>
      </Sidebar.Content>
      <Sidebar.Footer>
        <SidebarUserMenu viewer={viewer} />
      </Sidebar.Footer>
    </>
  );
}

export function AdminShell({
  initialViewer,
  children,
}: {
  initialViewer: Viewer;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const todayStartMs = useBelgradeTodayStartMs();
  const counters = useQuery(api.dashboard.counters, { todayStartMs });
  const liveViewer = useQuery(api.users.viewer, {});
  const viewer = liveViewer ?? initialViewer;
  const { showOfflineBanner } = useConnectionStatus();

  return (
    <Sidebar.Provider navigate={(href) => router.push(href)}>
      <Sidebar>
        <SidebarContentParts
          pathname={pathname}
          counters={counters}
          viewer={viewer}
        />
        <Sidebar.Rail />
      </Sidebar>
      <Sidebar.Mobile>
        <SidebarContentParts
          idPrefix="mobile-"
          pathname={pathname}
          counters={counters}
          viewer={viewer}
        />
      </Sidebar.Mobile>
      <Sidebar.Main>
        <header className="flex items-center gap-3 px-6 pt-4">
          <Sidebar.Trigger aria-label="Otvori navigaciju" />
        </header>
        {showOfflineBanner ? (
          <div className="mx-auto w-full max-w-6xl px-6 pt-4">
            <Alert status="warning">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>Nema veze sa serverom</Alert.Title>
                <Alert.Description>
                  Podaci možda nisu ažurni, a izmene nisu moguće dok se veza ne
                  uspostavi.
                </Alert.Description>
              </Alert.Content>
            </Alert>
          </div>
        ) : null}
        <div className="mx-auto w-full max-w-6xl flex-1 px-6 pt-8 pb-12">
          {children}
        </div>
        <Toast.Provider placement="bottom end" />
      </Sidebar.Main>
    </Sidebar.Provider>
  );
}
