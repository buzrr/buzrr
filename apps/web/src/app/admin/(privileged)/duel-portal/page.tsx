import { redirect } from "next/navigation";

/** The Duel Portal is now the Review Hub's "Duel questions" tab. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  redirect(
    `/admin/moderation/questions${status ? `?status=${encodeURIComponent(status)}` : ""}`,
  );
}
