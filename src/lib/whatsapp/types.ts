export type WhatsAppAccountPublic = {
  id: string;
  staff_id: string;
  staff_name?: string | null;
  waba_id: string;
  phone_number_id: string;
  display_phone_number: string | null;
  verified_name: string | null;
  onboarding_type: string;
  status: string;
  last_error: string | null;
  connected_at: string | null;
  last_webhook_at: string | null;
};

export type WhatsAppSyncJob = {
  sync_type: string;
  status: string;
  progress: number;
  last_error: string | null;
  requested_at: string | null;
  completed_at: string | null;
};

export type WhatsAppConversation = {
  id: string;
  account_id: string;
  staff_id: string;
  staff_name?: string | null;
  display_phone_number?: string | null;
  customer_key: string;
  customer_phone: string | null;
  customer_name: string | null;
  last_message_preview: string | null;
  last_message_at: string | null;
  last_inbound_at: string | null;
  unread_count: number;
};

export type WhatsAppMessage = {
  id: string;
  conversation_id: string;
  wa_message_id: string | null;
  direction: "inbound" | "outbound";
  source: string;
  message_type: string;
  body_text: string | null;
  media_mime: string | null;
  media_filename: string | null;
  media_caption: string | null;
  media_status: string;
  status: string;
  error_message: string | null;
  wa_timestamp: string;
};

export type WhatsAppInboxSetup = {
  sqlReady: boolean;
  signupReady: boolean;
  webhookReady: boolean;
  testNumberReady: boolean;
  gaps: string[];
  appId: string;
  configId: string;
  graphVersion: string;
  webhookUrl: string;
  billingNote: string;
};
