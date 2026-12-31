"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { markNotificationRead } from "@/app/notification-actions";

export function NotificationOpenLink({
  href,
  id,
  unread,
  className,
  children,
}: {
  href: string;
  id: string;
  unread: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={className}
      onClick={() => {
        if (!unread) return;
        void markNotificationRead(id).then((result) => {
          if (result.status === "success") {
            window.dispatchEvent(new Event("gg-notifications-changed"));
          }
        });
      }}
    >
      {children}
    </Link>
  );
}
