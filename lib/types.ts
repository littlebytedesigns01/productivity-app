export type Priority = 'high' | 'medium' | 'low';
export type TravelMode = 'car' | 'transit' | 'walking' | 'cycling';

export interface Category {
  id: string;
  user_id: string;
  name: string;
  colour: string;
  created_at: string;
}

export interface Task {
  id: string;
  user_id: string;
  title: string;
  description?: string;
  due_date?: string;
  priority: Priority;
  estimated_duration?: number; // minutes
  category_id?: string;
  category?: Category;
  completed_at?: string;
  is_recurring: boolean;
  recurrence_rule?: string;
  created_at: string;
  updated_at: string;
}

export interface Subtask {
  id: string;
  task_id: string;
  title: string;
  completed_at?: string;
  sort_order: number;
}

export interface TimeLog {
  id: string;
  user_id: string;
  task_id?: string;
  task?: Task;
  started_at: string;
  ended_at?: string;
  duration_seconds?: number;
}

export interface UserProfile {
  id: string;
  name: string;
  username: string;
  avatar_url?: string;
  bio?: string;
  goals: string[];
  created_at: string;
}

export interface UserPreferences {
  user_id: string;
  travel_mode: TravelMode;
  maps_app: 'google' | 'apple';
  completion_sound: string;
  sound_volume: number;
  encouragements_enabled: boolean;
  weekly_review_enabled: boolean;
  theme: 'light' | 'dark';
  font_scale: 'sm' | 'md' | 'lg' | 'xl';
  reduce_motion: boolean;
  calm_mode_task_ids: string[];
}

export interface Achievement {
  id: string;
  name: string;
  description: string;
  icon_url?: string;
}

export interface UserAchievement {
  user_id: string;
  achievement_id: string;
  achievement?: Achievement;
  unlocked_at: string;
}

export interface Streak {
  user_id: string;
  current_streak: number;
  longest_streak: number;
  last_completed_date?: string;
}

// Supabase DB types (simplified)
export type Database = {
  public: {
    Tables: {
      tasks: { Row: Task; Insert: Omit<Task, 'id' | 'created_at' | 'updated_at'>; Update: Partial<Task> };
      subtasks: { Row: Subtask; Insert: Omit<Subtask, 'id'>; Update: Partial<Subtask> };
      categories: { Row: Category; Insert: Omit<Category, 'id' | 'created_at'>; Update: Partial<Category> };
      time_logs: { Row: TimeLog; Insert: Omit<TimeLog, 'id'>; Update: Partial<TimeLog> };
      user_profiles: { Row: UserProfile; Insert: Omit<UserProfile, 'created_at'>; Update: Partial<UserProfile> };
      user_preferences: { Row: UserPreferences; Insert: UserPreferences; Update: Partial<UserPreferences> };
      user_achievements: { Row: UserAchievement; Insert: UserAchievement; Update: Partial<UserAchievement> };
      streaks: { Row: Streak; Insert: Streak; Update: Partial<Streak> };
    };
  };
};
