"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { toast } from "react-toastify";
import type { GameSettings } from "@buzrr/contract";
import { getApiErrorMessage } from "@/lib/api/errors";
import { useMutation } from "@tanstack/react-query";
import { gameSessionsApi } from "@/lib/modules/game-sessions/api";
import { setPlayers } from "@/state/admin/playersSlice";
import { useAppDispatch } from "@/state/hooks";

/**
 * Open a lobby for a quiz — your own, or an approved public one — and go
 * to it. `pending` stays true through the navigation.
 */
export function useHostQuiz(quizId: string) {
  const router = useRouter();
  const dispatch = useAppDispatch();
  // Mutation-level callbacks, not per-`mutate` ones: those are dropped if
  // the caller unmounts mid-request (e.g. a virtualized Explore card scrolled
  // away), which would strand the new room without navigating to it.
  const mutation = useMutation({
    mutationFn: gameSessionsApi.create,
    onSuccess: (res) => {
      dispatch(setPlayers([]));
      router.push(`/admin/play/${res.id}`);
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err));
    },
  });

  const start = useCallback(
    (settings: GameSettings) => {
      mutation.mutate({ quizId, ...settings });
    },
    [mutation, quizId],
  );

  return {
    start,
    loading: mutation.isPending,
    pending: mutation.isPending || mutation.isSuccess,
  };
}
