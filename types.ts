export interface GenerativeState {
  phrase: string;
  colors: string[];
  mood: string;
  timestamp: number;
}

export interface AnalysisResponse {
  phrase: string;
  colors: string[];
  mood: string;
}

export enum AppMode {
  IDLE = 'IDLE',
  ACTIVE = 'ACTIVE',
  ERROR = 'ERROR'
}
