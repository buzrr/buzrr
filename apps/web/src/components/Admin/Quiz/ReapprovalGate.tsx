"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { LuShieldAlert } from "react-icons/lu";
import type { QuizListingStatus } from "@buzrr/contract";
import BasicModal from "@/components/Modal";
import { Button } from "@/components/ui/Button";
import {
  needsReapprovalNotice,
  reapprovalAckKey,
  reapprovalNotice,
} from "@/lib/reapproval";

type Guard = (action: () => void) => void;

const GateContext = createContext<Guard>((action) => action());

/**
 * Wrap a content-edit entry point (add question, edit question, edit quiz
 * info): runs the action straight away for a private quiz, otherwise first
 * explains that the edit sends the quiz back for review (once per session).
 */
export function useReapprovalGate(): Guard {
  return useContext(GateContext);
}

function acknowledged(quizId: string, status: QuizListingStatus) {
  try {
    return sessionStorage.getItem(reapprovalAckKey(quizId, status)) === "1";
  } catch {
    return false;
  }
}

/**
 * The notice itself, for a list of quizzes (e.g. the home cards' Edit):
 * `guard(quizId, status, action)` runs the action or first shows `modal`.
 */
export function useReapprovalPrompt() {
  const [pending, setPending] = useState<{
    quizId: string;
    status: QuizListingStatus;
    action: () => void;
  } | null>(null);
  // Keep the copy while the modal animates closed.
  const [shownStatus, setShownStatus] = useState<QuizListingStatus>("none");
  const notice = reapprovalNotice(shownStatus);

  const guard = useCallback(
    (quizId: string, status: QuizListingStatus, action: () => void) => {
      if (!needsReapprovalNotice(status, acknowledged(quizId, status))) {
        action();
        return;
      }
      setShownStatus(status);
      setPending({ quizId, status, action });
    },
    [],
  );

  const proceed = () => {
    if (!pending) return;
    try {
      sessionStorage.setItem(
        reapprovalAckKey(pending.quizId, pending.status),
        "1",
      );
    } catch {
      // storage unavailable: the notice just shows again next time
    }
    setPending(null);
    pending.action();
  };

  const modal = notice ? (
    <BasicModal
      btnTitle={notice.title}
      icon={<LuShieldAlert size={22} />}
      open={pending !== null}
      onClose={() => setPending(null)}
    >
      <div className="px-5 pt-3 pb-6 md:px-7 flex flex-col gap-5">
        <p className="text-[15px] leading-relaxed text-off-dark dark:text-muted-dark">
          {notice.body}
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setPending(null)}>
            Cancel
          </Button>
          <Button size="sm" onClick={proceed} autoFocus>
            Continue editing
          </Button>
        </div>
      </div>
    </BasicModal>
  ) : null;

  return { guard, modal };
}

export function ReapprovalGateProvider({
  quizId,
  status,
  children,
}: {
  quizId: string;
  status: QuizListingStatus;
  children: React.ReactNode;
}) {
  const prompt = useReapprovalPrompt();
  const { guard: promptGuard } = prompt;
  const guard = useCallback<Guard>(
    (action) => promptGuard(quizId, status, action),
    [promptGuard, quizId, status],
  );

  return (
    <GateContext.Provider value={guard}>
      {children}
      {prompt.modal}
    </GateContext.Provider>
  );
}
