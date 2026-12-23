import { redirect } from "next/navigation";
import AdminShell from "@/components/Admin/AdminShell";
import { getServerSession } from "@/lib/session";
import { getUserRole } from "@/lib/get-current-role";

/** Gate for anything only admins/superadmins may reach (e.g. the moderation queue). */
export default async function PrivilegedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession();
  if (!session?.user) {
    redirect("/auth/login");
  }
  const role = await getUserRole(session.user.id);
  if (role !== "admin" && role !== "superadmin") {
    redirect("/admin");
  }
  return <AdminShell>{children}</AdminShell>;
}
