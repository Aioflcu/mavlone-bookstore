import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { z } from "zod";
import { Loader2 } from "lucide-react";

const searchSchema = z.object({
  next: z.string().optional(),
  code: z.string().optional(),
  error: z.string().optional(),
  error_description: z.string().optional(),
});

/** Supabase detects and establishes the OAuth or email confirmation session before redirecting. */
export const Route = createFileRoute("/auth/callback")({
  validateSearch: searchSchema,
  ssr: false,
  component: AuthCallback,
});

function safeNext(next?: string): string {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return "/";
  return next;
}

function AuthCallback() {
  const navigate = useNavigate();
  const { next, error, error_description } = Route.useSearch();

  useEffect(() => {
    if (error) {
      const message = error_description?.replaceAll("+", " ") || error;
      sessionStorage.setItem("authCallbackError", message);
      void navigate({ to: "/auth", replace: true });
      return;
    }

    const timeout = window.setTimeout(() => {
      void navigate({ to: safeNext(next), replace: true });
    }, 150);

    return () => window.clearTimeout(timeout);
  }, [navigate, next, error, error_description]);

  return (
    <div className="mx-auto flex min-h-[50vh] max-w-md items-center justify-center px-4">
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <Loader2 className="size-5 animate-spin" aria-hidden />
        Completing sign-in…
      </div>
    </div>
  );
}
