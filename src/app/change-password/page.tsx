import { redirect } from "next/navigation";

export const instant = false;

/** Legacy path — keep for bookmarks; mandatory first-login lives at /auth/change-password. */
export default function ChangePasswordRedirectPage() {
  redirect("/auth/change-password");
}
