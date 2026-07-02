import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";

function NotFoundComponent() {
  const canGoBack = typeof window !== "undefined" && window.history.length > 1;
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <main className="flex flex-1 items-center justify-center px-4 py-16">
        <div className="w-full max-w-lg text-center">
          <div
            className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-muted/30 ring-1 ring-border/60"
            aria-hidden="true"
          >
            <span className="text-2xl font-semibold tracking-tight text-muted-foreground">404</span>
          </div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Page not found</h1>
          <p className="mx-auto mt-3 max-w-md text-balance text-sm text-muted-foreground">
            The page you're looking for doesn't exist or may have been removed. If you followed a
            dashboard link, it may have already expired.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link
              to="/"
              className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 sm:min-w-[160px]"
            >
              Go home
            </Link>
            <Link
              to="/create"
              className="inline-flex h-11 items-center justify-center rounded-full border border-input bg-background px-5 text-sm font-medium text-foreground transition-colors hover:bg-accent sm:min-w-[180px]"
            >
              Create Dashboard
            </Link>
            <Link
              to="/unlock"
              className="inline-flex h-11 items-center justify-center rounded-full px-5 text-sm font-medium text-foreground transition-colors hover:bg-accent sm:min-w-[160px]"
            >
              Unlock Dashboard
            </Link>
          </div>
          {canGoBack ? (
            <div className="mt-4">
              <button
                type="button"
                onClick={() => window.history.back()}
                className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
              >
                Go back
              </button>
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}


function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "NoTraceChat — Temporary, anonymous messaging" },
      { name: "description", content: "Create a temporary PIN-protected dashboard, share a chat link, and receive anonymous conversations. Everything is removed when the session ends." },
      { property: "og:title", content: "NoTraceChat — Temporary, anonymous messaging" },
      { property: "og:description", content: "Create a temporary PIN-protected dashboard, share a chat link, and receive anonymous conversations. Everything is removed when the session ends." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "NoTraceChat — Temporary, anonymous messaging" },
      { name: "twitter:description", content: "Create a temporary PIN-protected dashboard, share a chat link, and receive anonymous conversations. Everything is removed when the session ends." },
      { property: "og:image", content: "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/4327a5d8-2d45-461a-b435-9ef4890f10dc/id-preview-1a60adc1--60f0dca8-759f-4a43-8c29-5f0a24532505.lovable.app-1782995145463.png" },
      { name: "twitter:image", content: "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/4327a5d8-2d45-461a-b435-9ef4890f10dc/id-preview-1a60adc1--60f0dca8-759f-4a43-8c29-5f0a24532505.lovable.app-1782995145463.png" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </QueryClientProvider>
  );
}
