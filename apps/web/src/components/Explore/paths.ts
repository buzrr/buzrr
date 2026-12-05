/** Where Explore lives: inside the admin shell, or the public pages. */
export type ExploreBase = "/admin/explore" | "/explore";

/** Admin preview that opens the host modal straight away (`?host=1`). */
export function hostHref(quizId: string): string {
  return `/admin/explore/${quizId}?host=1`;
}

/** Sign in, then come back to `next`. */
export function loginHref(next: string): string {
  return `/auth/login?callbackURL=${encodeURIComponent(next)}`;
}
