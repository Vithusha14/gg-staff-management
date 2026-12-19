export type ConnectPerson = {
  id: string;
  name: string;
  positionCode: string | null;
  department: string | null;
  jobTitle: string | null;
  role: string;
};

export type ConnectChannel = {
  id: string;
  kind: "channel" | "dm" | "group";
  visibility: "public" | "private" | "announcement";
  slug: string | null;
  name: string | null;
  description: string | null;
  unread: number;
  peerId: string | null;
  memberRole: "member" | "admin" | null;
};

export type ConnectTeamMember = { userId: string; role: "member" | "leader" };

export type ConnectTeam = {
  id: string;
  name: string;
  description: string | null;
  departmentLabel: string | null;
  channelId: string | null;
  members: ConnectTeamMember[];
};

export type ConnectPresence = { userId: string; lastSeenAt: string };

export type ConnectCallParticipant = {
  userId: string;
  state: string;
  joinedAt?: string | null;
  leftAt?: string | null;
};

export type ConnectCall = {
  id: string;
  channelId: string;
  kind: "audio" | "video" | "meeting";
  status: "ringing" | "active" | "ended" | "missed" | "declined";
  startedBy: string;
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
  participants: ConnectCallParticipant[];
};

export type ConnectReaction = { emoji: string; userId: string };

export type ConnectAttachment = { id: string; name: string; mime: string | null; path: string };

export type ConnectMessage = {
  id: string;
  channelId: string;
  senderId: string;
  body: string;
  replyTo: string | null;
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  reactions: ConnectReaction[];
  attachments: ConnectAttachment[];
};

export type ConnectDetail = {
  members: { userId: string; role: "member" | "admin" }[];
  pins: { id: string; body: string; senderId: string; createdAt: string }[];
};

export type ConnectBootstrap = {
  people: ConnectPerson[];
  channels: ConnectChannel[];
  teams: ConnectTeam[];
  presence: ConnectPresence[];
  calls: ConnectCall[];
};

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function parseBootstrap(value: unknown): ConnectBootstrap {
  const row = (value ?? {}) as Record<string, unknown>;
  return {
    people: asArray<ConnectPerson>(row.people),
    channels: asArray<ConnectChannel>(row.channels).map((channel) => ({
      ...channel,
      unread: Number(channel.unread ?? 0),
    })),
    teams: asArray<ConnectTeam>(row.teams).map((team) => ({
      ...team,
      members: asArray<ConnectTeamMember>(team.members),
    })),
    presence: asArray<ConnectPresence>(row.presence),
    calls: asArray<ConnectCall>(row.calls).map((call) => ({
      ...call,
      participants: asArray<ConnectCallParticipant>(call.participants),
    })),
  };
}

export function parseMessages(value: unknown): ConnectMessage[] {
  return asArray<ConnectMessage>(value).map((message) => ({
    ...message,
    reactions: asArray<ConnectReaction>(message.reactions),
    attachments: asArray<ConnectAttachment>(message.attachments),
  }));
}

export function parseDetail(value: unknown): ConnectDetail {
  const row = (value ?? {}) as Record<string, unknown>;
  return {
    members: asArray<ConnectDetail["members"][number]>(row.members),
    pins: asArray<ConnectDetail["pins"][number]>(row.pins),
  };
}
