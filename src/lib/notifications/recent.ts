export type RecentNotification = {
  id: string;
  title: string;
  body: string;
  type: string;
  createdAt: string;
  unread: boolean;
  href: string | null;
};

export type RecentNotifications = {
  unread: number;
  total: number;
  items: RecentNotification[];
};
