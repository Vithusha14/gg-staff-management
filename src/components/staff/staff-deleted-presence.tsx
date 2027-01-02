"use client";

import { useEffect, useState, type ReactNode } from "react";

export const STAFF_DELETED_EVENT = "gg-staff-deleted";

export function announceStaffDeleted(staffId: string) {
  window.dispatchEvent(new CustomEvent(STAFF_DELETED_EVENT, { detail: staffId }));
}

export function HideWhenStaffDeleted({
  staffId,
  children,
}: {
  staffId: string;
  children: ReactNode;
}) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const onDeleted = (event: Event) => {
      if ((event as CustomEvent<string>).detail === staffId) setHidden(true);
    };
    window.addEventListener(STAFF_DELETED_EVENT, onDeleted);
    return () => window.removeEventListener(STAFF_DELETED_EVENT, onDeleted);
  }, [staffId]);

  if (hidden) return null;
  return children;
}

export function StaffDirectoryCount({ count }: { count: number }) {
  const [removed, setRemoved] = useState(0);

  useEffect(() => {
    const onDeleted = () => setRemoved((value) => value + 1);
    window.addEventListener(STAFF_DELETED_EVENT, onDeleted);
    return () => window.removeEventListener(STAFF_DELETED_EVENT, onDeleted);
  }, []);

  const visible = Math.max(0, count - removed);
  return (
    <>
      {visible} {visible === 1 ? "person" : "people"}
    </>
  );
}
