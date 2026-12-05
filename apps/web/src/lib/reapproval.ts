import type { QuizListingStatus } from "@buzrr/contract";

/**
 * Owner-side copy for the reapproval notice (ADR-016): editing a quiz's
 * content (questions, title, description) sends a public quiz back to
 * review. Null when the quiz is private and nothing is reviewed.
 */
export function reapprovalNotice(
  status: QuizListingStatus,
): { title: string; body: string } | null {
  switch (status) {
    case "approved":
      return {
        title: "Editing sends this quiz back for review",
        body: "This quiz is live in Explore. Editing its contents sends it back for review — it will be hidden from Explore and go live again once an admin approves your changes. Deleting questions doesn't need review.",
      };
    case "pending":
      return {
        title: "This quiz is waiting for review",
        body: "Your edits will be included in the review. The quiz goes live in Explore once an admin approves it.",
      };
    case "rejected":
      return {
        title: "Your changes will be re-reviewed",
        body: "Editing this quiz resubmits it for review. It goes live in Explore once an admin approves your changes.",
      };
    case "none":
      return null;
  }
}

/**
 * Shown once per quiz *and listing status* per browser session, so it
 * informs without nagging — but dismissing the milder "waiting for review"
 * notice never hides the "this unlists your live quiz" one after approval.
 */
export function reapprovalAckKey(quizId: string, status: QuizListingStatus) {
  return `reapproval-ack:${quizId}:${status}`;
}

export function needsReapprovalNotice(
  status: QuizListingStatus,
  acknowledged: boolean,
): boolean {
  return !acknowledged && reapprovalNotice(status) !== null;
}
