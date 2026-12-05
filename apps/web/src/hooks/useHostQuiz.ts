"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { toast } from "react-toastify";
import type { GameSettings } from "@buzrr/contract";
import { getApiErrorMessage } from "@/lib/api/errors";
import { useCreateGameSessionMutation } from "@/lib/modules/game-sessions/hooks";
import { setPlayers } from "@/state/admin/playersSlice";
import { useAppDispatch } from "@/state/hooks";

/**
 * Open a lobby for a quiz — your own, or an approved public one — and go
 * to it. `pending` stays true through the navigation.
 */
export function useHostQuiz(quizId: string) {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const mutation = useCreateGameSessionMutation();

  const start = useCallback(
    (settings: GameSettings) => {
      mutation.mutate(
        { quizId, ...settings },
        {
          onSuccess: (res) => {
            dispatch(setPlayers([]));
            router.push(`/admin/play/${res.id}`);
          },
          onError: (err) => {
            toast.error(getApiErrorMessage(err));
          },
        },
      );
    },
    [dispatch, mutation, quizId, router],
  );

  return {
    start,
    loading: mutation.isPending,
    pending: mutation.isPending || mutation.isSuccess,
  };
}
