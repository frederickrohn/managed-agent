export type Message = {
  role: "user" | "assistant";
  content: string;
};

export type SessionStatus = "idle" | "running" | "paused";

export type SessionSummary = {
  id: string;
  title: string;
  status: SessionStatus;
  created_at: number;
  message_count: number;
};
