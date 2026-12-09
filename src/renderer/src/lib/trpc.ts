import { createTRPCClient } from "@trpc/client";
import { createTRPCContext } from "@trpc/tanstack-react-query";
import { QueryClient } from "@tanstack/react-query";
import { ipcLink } from "electron-trpc/renderer";
import type { AppRouter } from "../../../main/ipc/router";

export const { TRPCProvider, useTRPC } = createTRPCContext<AppRouter>();

export function createQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
}

export function createClient() {
  return createTRPCClient<AppRouter>({ links: [ipcLink()] });
}
