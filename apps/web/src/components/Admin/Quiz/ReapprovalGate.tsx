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

export function ReapprovalGateProvider({
  quizId,
  status,
  children,
}: {
  quizId: string;
  status: QuizListingStatus;
  children: React.ReactNode;
}) {
  const [pending, setPending] = useState<(() => void) | null>(null);
  const notice = reapprovalNotice(status);

  const guard = useCallback<Guard>(
    (action) => {
      if (!needsReapprovalNotice(status, acknowledged(quizId, status))) {
        action();
        return;
      }
      setPending(() => action);
    },
    [quizId, status],
  );

  const proceed = () => {
    try {
      sessionStorage.setItem(reapprovalAckKey(quizId, status), "1");
    } catch {
      // storage unavailable: the notice just shows again next time
    }
    const action = pending;
    setPending(null);
    action?.();
  };

  return (
    <GateContext.Provider value={guard}>
      {children}
      {notice && (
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
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPending(null)}
              >
                Cancel
              </Button>
              <Button size="sm" onClick={proceed} autoFocus>
                Continue editing
              </Button>
            </div>
          </div>
        </BasicModal>
      )}
    </GateContext.Provider>
  );
}
