import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSundusWorkspace, useSundusWorkspaceCommand, getSundusWorkspaceQueryKey } from "@workspace/api-client-react";
import { inventoryFor, type State, type Command } from "./workflow";
import type { Reservation } from "./data";

export type CommandResult = { state: State; record?: Reservation; error?: string };
export type RunCommand = (command: Command) => Promise<CommandResult>;
export function useInventory(accountId: string) {
  const mutation = useSundusWorkspaceCommand();
  const queryKey = [...getSundusWorkspaceQueryKey(), accountId];
  const query = useSundusWorkspace({ query: { queryKey, refetchInterval: mutation.isPending ? false : 5000, refetchOnWindowFocus: true, retry: false } });
  const cache = useQueryClient();
  const [error, setError] = useState("");
  const state = (query.data?.actor === accountId ? query.data.state : undefined) as State | undefined;
  const run: RunCommand = async command => {
    setError("");
    try {
      await cache.cancelQueries({ queryKey });
      const response = await mutation.mutateAsync({ data: { command: command as unknown as Record<string, unknown>, requestId: crypto.randomUUID() } });
      cache.setQueryData(queryKey, response);
      return { state: response.state as State, error: response.error, record: response.record as Reservation | undefined };
    } catch (error) {
      const message = (error as { data?: { error?: string } }).data?.error;
      setError(message || "Unable to save. Refresh and retry; no partial transaction was committed.");
      await query.refetch();
      return { state: state!, error: "server" };
    }
  };
  return { state, actor: query.data?.actor ?? "", now: query.data?.now ?? Date.now(),
    inventory: state ? inventoryFor(state) : [], records: state?.records ?? [], activities: state?.activities ?? [],
    members: state?.members ?? [], run, loading: query.isLoading, failed: query.isError, error,
    pending: mutation.isPending, refresh: () => query.refetch() };
}
