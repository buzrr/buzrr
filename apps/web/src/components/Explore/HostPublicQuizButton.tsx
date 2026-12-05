"use client";

import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import { LuPlay } from "react-icons/lu";
import HostSettingsModal from "@/components/Admin/Quiz/HostSettingsModal";
import { useHostQuiz } from "@/hooks/useHostQuiz";
import { useAuthSession } from "@/hooks/useAuthSession";
import { hostHref, loginHref } from "./paths";

const primaryClass =
  "flex items-center justify-center gap-2.5 rounded-[15px] px-6 py-4 text-[17px] font-bold text-white bg-linear-to-br from-[#9a6cf5] to-[#7c4ddb] dark:from-accent dark:to-accent-deep shadow-[0_10px_26px_-10px_#8b5cf6] transition-[filter,transform] hover:brightness-107 active:translate-y-px cursor-pointer disabled:cursor-default disabled:opacity-60";
const compactClass =
  "relative z-10 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-bold text-white bg-lprimary dark:bg-dprimary dark:text-dark transition-[filter] hover:brightness-110 cursor-pointer disabled:opacity-60";

/**
 * Host someone's public quiz. Signed in: the usual settings modal, then the
 * lobby. Signed out: sign in, then land on the quiz with this modal open.
 */
export default function HostPublicQuizButton(props: {
  quizId: string;
  variant?: "primary" | "compact";
  /** Open the settings modal on mount (after the sign-in round trip). */
  autoOpen?: boolean;
  className?: string;
}) {
  const { data: session, isPending } = useAuthSession();
  const host = useHostQuiz(props.quizId);
  const [open, setOpen] = useState(Boolean(props.autoOpen));
  const compact = props.variant === "compact";
  const cls = clsx(compact ? compactClass : primaryClass, props.className);
  const label = compact ? "Host" : "Host this quiz";

  if (!session && !isPending) {
    return (
      <Link
        href={loginHref(hostHref(props.quizId))}
        prefetch={false}
        className={cls}
        onClick={(e) => e.stopPropagation()}
      >
        <LuPlay size={compact ? 12 : 18} className="fill-current" />
        {label}
      </Link>
    );
  }

  return (
    <>
      <button
        type="button"
        disabled={!session || host.loading}
        className={cls}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <LuPlay size={compact ? 12 : 18} className="fill-current" />
        {host.loading ? "Opening…" : label}
      </button>
      {session && (
        <HostSettingsModal
          open={open}
          onClose={() => setOpen(false)}
          onStart={host.start}
          pending={host.pending}
        />
      )}
    </>
  );
}
