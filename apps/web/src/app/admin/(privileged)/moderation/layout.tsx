import NavbarToggle from "@/components/Admin/NavbarToggle";
import ReviewHubTabs from "@/components/Admin/ReviewHub/ReviewHubTabs";

/**
 * Review Hub: quizzes waiting for the Explore library, plus the duel content
 * tools (question pool, bulk upload, categories).
 */
export default function ReviewHubLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="p-6 w-full">
      <div className="flex items-center">
        <span className="md:hidden inline">
          <NavbarToggle />
        </span>
        <h1 className="text-md md:text-3xl font-black md:py-2 dark:text-white">
          Review Hub
        </h1>
      </div>
      <ReviewHubTabs />
      {children}
    </div>
  );
}
