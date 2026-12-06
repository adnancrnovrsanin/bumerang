import { convexAuthNextjsProxy, nextjsProxyRedirect } from "@/lib/convexAuth";

const PUBLIC_PATHS = ["/prijava"];

export default convexAuthNextjsProxy(async (request, { isAuthenticated }) => {
  if (PUBLIC_PATHS.includes(request.nextUrl.pathname)) {
    // The login page itself sends signed-in admins on to the app. It can't be
    // done here: a signed-in non-admin must still reach it to be signed out.
    return;
  }
  if (!(await isAuthenticated())) {
    return nextjsProxyRedirect(request, "/prijava");
  }
});

export const config = {
  // Everything except the /auth handlers (they own their cookies), Next
  // internals, and static files.
  matcher: [
    "/((?!auth(?:/|$)|_next/static|_next/image|favicon.ico|bumerang-logo/|.*\\.(?:svg|png|ico|jpg|jpeg|webp)$).*)",
  ],
};
