import type { MeResponse } from "@tikklok/shared";
import { useQuery } from "@tanstack/react-query";
import { ApiError, api } from "./api";

/**
 * The signed-in user and their effective permissions. Refetched on focus and
 * every minute, so role changes reach open sessions quickly. The UI only uses
 * this to hide things; the server checks every request.
 */
export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return await api.get<MeResponse>("/api/auth/me");
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    staleTime: 10_000,
  });
}

export function can(me: MeResponse | null | undefined, permission: string): boolean {
  return Boolean(me?.permissions.includes(permission));
}
