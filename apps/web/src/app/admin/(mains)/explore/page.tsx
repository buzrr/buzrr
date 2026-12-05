import NavbarToggle from "@/components/Admin/NavbarToggle";
import ExploreClient from "@/components/Explore/ExploreClient";

export default function AdminExplorePage() {
  return (
    <div className="p-4 md:p-6 w-full">
      <div className="flex items-center gap-2">
        <span className="md:hidden inline">
          <NavbarToggle />
        </span>
        <div>
          <h1 className="text-xl md:text-3xl font-black dark:text-white">
            Explore
          </h1>
          <p className="text-sm text-off-dark dark:text-muted-dark">
            Community quizzes, ready to host in one click.
          </p>
        </div>
      </div>
      <div className="mt-4 bg-white dark:bg-dark rounded-2xl p-4 md:p-6 min-h-[60vh]">
        <ExploreClient base="/admin/explore" />
      </div>
    </div>
  );
}
