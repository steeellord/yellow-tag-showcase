import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

// Pages that require a signed-in user. Guests are redirected to /sign-in
// by Clerk instead of seeing a form they cannot submit or a guest fallback.
const isProtectedRoute = createRouteMatcher([
    '/create(.*)',
    '/my-rides(.*)',
    '/trips(.*)',
    '/inbox(.*)',
    '/profile(.*)',
    '/chats(.*)',
    '/admin(.*)',
    '/complete-profile(.*)',
]);

export default clerkMiddleware(async (auth, req) => {
    if (isProtectedRoute(req)) {
        // Do not use auth.protect() here: for requests that are not
        // document navigations (curl, non-browser clients, Accept: */*)
        // it answers 404 instead of redirecting, so a guest curling
        // /create saw a bare 404 rather than the sign-in page. Check the
        // session directly and redirect to /sign-in ourselves, exactly
        // like the browser flow, regardless of the Accept header.
        const { userId } = await auth();
        if (!userId) {
            const signInUrl = new URL('/sign-in', req.url);
            signInUrl.searchParams.set(
                'redirect_url',
                req.nextUrl.pathname + req.nextUrl.search,
            );
            return NextResponse.redirect(signInUrl);
        }
    }
});

export const config = {
    matcher: [
        // Skip Next.js internals and all static files, unless found in search params
        '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
        // Always run for API routes
        '/(api|trpc)(.*)',
    ],
};
