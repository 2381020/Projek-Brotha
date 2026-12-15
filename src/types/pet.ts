export type PetCode = 'monyet' | 'kucing' | 'anjing' | 'bebek';

export type StrictnessMode = 'santai' | 'seimbang' | 'galak';

export type PetExpression = 'info1' | 'info2' | 'senang' | 'marah' | 'cool';

export type TimerState = 'READY' | 'RUNNING' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';

export type SessionMode = 'focus' | 'break';

export type WorkspaceView = 'dashboard' | 'focus' | 'pet' | 'history' | 'settings';

export type HistoryFilter = 'all' | 'Completed' | 'Cancelled';

export interface UserProfile {
  username: string;
  email: string;
  pet: PetCode;
  petName: string;
  dailyLimit: string;
  strictness: StrictnessMode;
  focusApp: string;
  ageGroup?: string;
  sessionDurationMin: number;
  breakDurationMin: number;
  dailyTargetSessions: number;
}

export interface FocusStats {
  sessions: number;
  urges: number;
  minutes: number;
}

export interface SessionRecord {
  id: number;
  dateKey: string;
  timestamp: string;
  durationMin: number;
  targetApp: string;
  status: 'Completed' | 'Cancelled';
  urges: number;
}

export interface ChatResponse {
  ekspresi: PetExpression;
  balasan: string;
}

export interface CompanionConfig {
  code: PetCode;
  nama: string;
  tagline: string;
  bio: string;
  portrait3d: string;
  dashboardPortrait: string;
  fallbackImg: string;
  galleryPhotos: string[];
  ekspresi: PetExpression;
  teguran: string;
  reaksi: Record<StrictnessMode, string>;
}
