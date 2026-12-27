export const dynamic = "force-dynamic";

import SessionProvider from "@/components/SessionProvider";
import { redirect } from "next/navigation";
import ClientImage from "@/components/ClientImage";
import SupportNudge from "@/components/SupportNudge";
import ToastViewport from "@/components/ToastViewport";
import type { Metadata } from "next";
import { NOINDEX_METADATA } from "@/lib/seo/metadata";

import { getServerSession } from "@/lib/session";
import { getUserRole } from "@/lib/get-current-role";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Admin Panel",
  ...NOINDEX_METADATA,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await getServerSession();
  if (!session?.user) {
    redirect("/auth/login");
  }
  const role = await getUserRole(session.user.id);
  return (
    <SessionProvider
      role={role}
      session={{ user: session.user }}
      refreshCookie={session.source === "database"}
    >
      {/* pb-12: room for the fixed site footer (48px) so it never covers the
          bottom of a page. Full-height screens subtract the same 3rem. */}
      <div className="group/admin flex flex-col w-screen pb-12">
        {/* Pages with the sidebar show the logo there instead. */}
        <div className="p-2 bg-light-bg dark:bg-dark-bg hidden md:block md:group-has-data-admin-shell/admin:hidden">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <Link href="/" className="inline-block">
              <ClientImage
                props={{
                  src: "/images/logo.svg",
                  darksrc: "/images/logo-dark.svg",
                  alt: "Buzrr Logo",
                  width: 80,
                  height: 80,
                }}
              />
            </Link>
          </div>
        </div>
        {children}
        <ToastViewport />
        <SupportNudge />
      </div>
    </SessionProvider>
  );
}
