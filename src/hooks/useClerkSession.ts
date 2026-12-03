"use client";

import { useClerk, useUser } from "@clerk/nextjs";
import { useMemo } from "react";

import { parseRole, toAccessRole } from "@/lib/auth/roles";

export function useSession() {
  const { user, isLoaded, isSignedIn } = useUser();

  const session = useMemo(() => {
    if (!isLoaded || !isSignedIn || !user) return null;
    return {
      user: {
        id: (user.publicMetadata?.supabaseUserId as number) || 0,
        name: user.fullName || null,
        email: user.primaryEmailAddress?.emailAddress || null,
        image: user.imageUrl || null,
        // Same mapping as the server session: SUPER_ADMIN is treated as ADMIN.
        role: toAccessRole(parseRole(user.publicMetadata?.role) ?? "USER") as string,
        emailVerified: user.primaryEmailAddress?.verification?.status === "verified",
      },
    };
  }, [user, isLoaded, isSignedIn]);

  if (!isLoaded) return { data: null, status: "loading" as const };
  if (!isSignedIn || !user) return { data: null, status: "unauthenticated" as const };
  return { data: session, status: "authenticated" as const };
}

export type SessionData = ReturnType<typeof useSession>["data"];

/** Ends the Clerk session and then navigates to `redirectUrl`. */
export function useSignOut() {
  const { signOut } = useClerk();
  return (redirectUrl = "/") => signOut({ redirectUrl });
}
