export type GranolaTool = 'get_account_info' | 'list_meetings' | 'get_meetings' | 'get_meeting_transcript' | 'sign_out';

export interface GranolaParticipant {
  name: string;
  email: string;
  creator: boolean;
}

export interface GranolaSection {
  name: string;
  text: string;
}

export interface GranolaMeetingNote {
  id: string;
  title: string;
  at: string;
  url: string | null;
  organizer: string | null;
  participants: GranolaParticipant[];
  sections: GranolaSection[];
}

export interface GranolaListPage {
  meetings: Array<{ id: string; at: string }>;
  nextCursor: string;
}

export interface GranolaToolResult {
  text: string;
  isError: boolean;
}

export interface GranolaAccount {
  email?: string;
  mcp_plan?: string;
}

export interface GranolaTranscript {
  id?: string;
  transcript?: string;
}
