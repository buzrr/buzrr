import LandingFooter from "@/components/Landing/LandingFooter";
import LandingNavbar from "@/components/Landing/LandingNavbar";
import ToastViewport from "@/components/ToastViewport";

/** Public quiz library: browsable and indexable without an account. */
export default function ExploreLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh flex flex-col bg-light-bg dark:bg-dark-bg">
      <LandingNavbar />
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-14">
        {children}
      </main>
      <LandingFooter />
      <ToastViewport />
    </div>
  );
}
