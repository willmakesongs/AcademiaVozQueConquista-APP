
export enum Screen {
  LOGIN = 'LOGIN',
  STUDENT_DASHBOARD = 'STUDENT_DASHBOARD',
  TEACHER_DASHBOARD = 'TEACHER_DASHBOARD',
  LIBRARY = 'LIBRARY',
  PLAYER = 'PLAYER',
  TWISTERS = 'TWISTERS',
  BREATHING = 'BREATHING',
  CHAT = 'CHAT',
  HARMONIA = 'HARMONIA',
  ROUTINE = 'ROUTINE',
  PROFILE = 'PROFILE',
  CALENDAR = 'CALENDAR',
  ADMIN_DASHBOARD = 'ADMIN_DASHBOARD',
  ADMIN_SETTINGS = 'ADMIN_SETTINGS',
  CONTRACT = 'CONTRACT',
  ONBOARDING = 'ONBOARDING',
  STUDIO = 'STUDIO',
  STUDENT_DETAIL = 'STUDENT_DETAIL'
}

export interface Vocalize {
  id: string;
  moduleId: string;
  title: string;
  category: string;
  difficulty: 'Iniciante' | 'Intermediário' | 'Avançado';
  duration: string;
  bpm: number;
  key: string;
  description: string;
  audioUrl?: string;
  audioUrlMale?: string;
  exampleUrl?: string;
  isBreathing?: boolean;
}

export interface TwisterExercise {
  id: string;
  module: string;
  moduleTitle: string;
  focus: string;
  title: string;
  text: string;
  difficulty: 'Nível 1' | 'Nível 2' | 'Desafio';
  instructions: string;
  targetBpm?: number;
}

export interface Module {
  id: string;
  courseId?: string; // e.g., "canto", "violao"
  category?: string; // e.g., "Técnica e Treino"
  number: string;
  title: string;
  subtitle: string;
  description: string;
  icon?: string;
  topics: {
    id: string;
    title: string;
    description: string;
    content?: string;
  }[];
}

export type SubscriptionStatus = 'active' | 'overdue' | 'blocked' | 'trial' | 'inactive';
export type UserRole = 'student' | 'teacher' | 'admin';

export interface User {
  id: string;
  name: string;
  email?: string;
  role: UserRole;
  avatarUrl: string;
  status: 'active' | 'overdue' | 'blocked' | 'trial' | 'inactive';
  plan?: string;
  nextDueDate?: string;
  amount?: string;
  onboardingCompleted?: boolean;
  phone?: string;
  bio?: string;
  address?: string;
  age?: string;
  instagram?: string;
  modality?: 'Online' | 'Presencial';
  level_name?: string; // Original, renamed to avoid conflict
  scheduleDay?: string;
  scheduleTime?: string;
  contractAgreed?: boolean;
  contractAgreedAt?: string;
  signatureUrl?: string;
  lastPaymentDate?: string;
  // Gamification
  xp?: number;
  level?: number;
  streak?: number;
  lastPracticeDate?: string;
  badges?: string[];
  teacher_id?: string;
  push_token?: string;
}

export interface PaymentReceipt {
  id: string;
  userId: string;
  userName?: string;
  userAvatar?: string;
  amount: number;
  receiptUrl: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export interface StudentSummary {
  id: string;
  name: string;
  avatarUrl: string;
  level: string;
  lastPractice: string;
  progress: number;
  status: 'active' | 'overdue' | 'blocked' | 'trial' | 'inactive';
  phone: string;
  age: string;
  paymentDay?: string;
  notes?: string;
  modality?: 'Online' | 'Presencial';
  scheduleDay?: string;
  scheduleTime?: string;
  amount?: number;
  instrument?: string; // e.g., "Canto", "Piano"
  address?: string;
  instagram?: string;
  courses?: StudentCourse[];
  // Gamification
  xp?: number;
  streak?: number;
  teacher_id?: string;
  push_token?: string;
}

export interface Appointment {
  id: string;
  studentId: string;
  studentName: string;
  avatarUrl: string;
  time: string; // e.g., "09:00"
  endTime?: string; // e.g., "10:00"
  type: string; // e.g., "Canto - Avançado"
  status: 'confirmed' | 'pending' | 'finished';
  paymentStatus: 'active' | 'overdue'; // From mockup
}

export interface Task {
  id: string | number;
  time: string;
  title: string;
  duration: string;
  status: 'pending' | 'completed' | 'locked';
  category: string;
  date: string;
  description?: string;
  audio_url?: string;
  video_url?: string;
  registration_url?: string;
  registration_date?: string;
  is_guidance?: boolean;
}

export interface Course {
  id: string;
  slug: string;
  nome: string;
  ativo: boolean;
  created_at?: string;
}

export interface StudentCourse {
  id: string;
  student_id: string;
  course_id: string;
  status: 'ativo' | 'bloqueado';
  created_at?: string;
  course?: Course;
  amount?: number;
  schedule_day?: string;
  schedule_time?: string;
  repasse_fixed_amount?: number;
  repasse_custom_percentage?: number;
}

export type FretboardMode = 'notes' | 'fingers' | 'intervals';

export interface SelectedNote {
  stringIndex: number;
  fret: number;
  finger?: number;
}

export type NoteName = 'C' | 'C#' | 'D' | 'D#' | 'E' | 'F' | 'F#' | 'G' | 'G#' | 'A' | 'A#' | 'B';

export interface ChordResult {
  root: string;
  suffix: string;
  fullName: string;
  notes: NoteName[];
  score: number;
}

export interface CustomChordOverride {
  id: string; // "C-major-A" format
  notes: SelectedNote[];
}

export const GUITAR_STRINGS: NoteName[] = ['E', 'B', 'G', 'D', 'A', 'E'];
export const NOTES: NoteName[] = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const CHORD_TYPES = [
  'Maior', 'Menor', '7', 'maj7', 'm7',
  'sus4', 'sus2', 'add9',
  'dim', 'dim7', 'aug',
  '6', 'm6',
  '9', 'maj9', 'm9',
  'm7b5', '5', '7b9'
];

export interface StudyPlan {
  id: string;
  student_id: string;
  teacher_id: string;
  title: string;
  content: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface LessonReport {
  id: string;
  student_id: string;
  teacher_id: string;
  course_id?: string;
  lesson_date: string;
  summary: string;
  homework: string;
  created_at: string;
}

export interface AttendanceRecord {
  id: string;
  student_id: string;
  teacher_id: string;
  course_id?: string;
  date: string;
  status: 'present' | 'absent' | 'replaced' | 'to_be_replaced';
  notes?: string;
  created_at: string;
}
