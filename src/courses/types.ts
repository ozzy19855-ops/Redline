import type { RunnerType } from "../runners";

export type CourseRunner = RunnerType | "blocks";

export interface ForbiddenPattern {
  pattern: string;
  flags?: string;
  message?: string;
}

export interface StdoutRegex {
  regex: string;
  flags?: string;
}

export interface LessonValidation {
  testCode?: string;
  /** Hidden code run before the learner's, in both Run and Check (SQL lessons create their tables here). */
  setup?: string;
  expectedStdout?: string | StdoutRegex;
  forbiddenPatterns?: (string | ForbiddenPattern)[];
  /** Lines fed to input() while grading. */
  stdin?: string[];
  /** Compare output exactly, including capitals and punctuation. */
  strictOutput?: boolean;
}

export interface ReviewQuestion {
  id: string;
  prompt: string;
  code?: string;
  options: string[];
  answer: number;
  explanation: string;
  /** Marks output questions whose answer is verified by running `code`. */
  checkOutput?: boolean;
}

export interface Lesson {
  id: string;
  moduleId: string;
  order: number;
  title: string;
  xpReward: number;
  estimatedMinutes: number;
  theoryMarkdown: string;
  taskDescription: string;
  /** Short checklist items shown under the task. */
  checklist?: string[];
  starterCode: string;
  hints: string[];
  solutionCode: string;
  validation: LessonValidation;
  review?: ReviewQuestion[];
}

export interface CourseModule {
  id: string;
  title: string;
  description?: string;
  badge?: string;
  lessons: string[];
}

export interface CourseManifest {
  id: string;
  title: string;
  language: string;
  runnerType: CourseRunner;
  icon: string;
  accentColor: string;
  description?: string;
  fileName?: string;
  modules: CourseModule[];
}

export interface CourseSummary {
  id: string;
  title: string;
  language: string;
  runnerType: CourseRunner;
  icon: string;
  accentColor: string;
  description: string;
  moduleCount: number;
  lessonCount: number;
  totalMinutes: number;
}

export interface CourseSlot {
  language: string;
  title: string;
  icon: string;
  runnerType: string;
}

export interface CourseIndex {
  courses: CourseSummary[];
  slots: CourseSlot[];
}
