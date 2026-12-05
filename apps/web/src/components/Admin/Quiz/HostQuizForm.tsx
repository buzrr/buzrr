"use client";

import React from "react";
import { LuPlay } from "react-icons/lu";
import { useHostQuiz } from "@/hooks/useHostQuiz";
import HostSettingsModal from "./HostSettingsModal";

/** "Host quiz": pick the session's settings, then open its lobby. */
export default function HostQuizForm(props: {
  quizId: string;
  disabled?: boolean;
  className?: string;
}) {
  const host = useHostQuiz(props.quizId);
  const [open, setOpen] = React.useState(false);

  return (
    <div className={props.className}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={props.disabled || host.loading}
        className="w-full flex items-center justify-center gap-2.5 rounded-[15px] p-4 text-[17px] font-bold text-white bg-linear-to-br from-[#9a6cf5] to-[#7c4ddb] dark:from-accent dark:to-accent-deep shadow-[0_10px_26px_-10px_#8b5cf6] transition-[filter,transform] hover:brightness-107 active:translate-y-px cursor-pointer disabled:cursor-default disabled:bg-none disabled:bg-gray disabled:shadow-none disabled:hover:brightness-100"
      >
        <LuPlay size={18} className="fill-current" />
        {host.loading ? "Loading..." : "Host quiz"}
      </button>
      <HostSettingsModal
        open={open}
        onClose={() => setOpen(false)}
        onStart={host.start}
        // Stays pending through the navigation to the lobby.
        pending={host.pending}
      />
    </div>
  );
}
