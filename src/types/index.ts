export interface User {
  id: number;
  email: string;
  firstName: string;
  lastName?: string;
  surname?: string;
  role: 'teacher' | 'student' | 'admin' | 'super_admin' | 'bursar' | 'director' | 'principal';
  teacherId?: string;
  studentId?: string;
  schoolName?: string;
  currentClass?: string;
  school?: string;
  session?: string;
  parentName?: string | null;
  parentPhone?: string | null;
  assignedClass?: string | null;
  isClassTeacher?: boolean;
  photoUrl?: string | null;
}

export interface Student {
  id: number;
  studentId: string;
  firstName: string;
  middleName?: string | null;
  surname: string;
  gender: string;
  dateOfBirth?: string | null;
  currentClass: string;
  email?: string | null;
  password?: string | null;
  parentName?: string | null;
  parentPhone?: string | null;
  school: string;
  session: string;
  createdAt: string;
  photoUrl?: string | null;
  feeLocked?: boolean;
  feeLockReason?: string | null;
  amountPaid?: number;
  feeBalance?: number;
  residenceType?: 'day' | 'hostel';
  hostelFee?: number;
  scholarshipType?: 'none' | 'full' | 'half' | 'percentage' | 'fixed';
  scholarshipPercentage?: number;
  scholarshipAmount?: number;
  scholarshipName?: string;
}

export interface StudentFeeAdjustment {
  studentId: string;
  studentDbId?: number;
  customTuitionFee?: number; // Optional custom baseline tuition fee for this scholar
  residenceType: 'day' | 'hostel'; // 'day' (Day Student, default) | 'hostel' (Boarder, +hostel fee)
  hostelFee?: number; // Optional custom hostel fee, or null to use school default (e.g. ₦80,000)
  scholarshipType: 'none' | 'full' | 'half' | 'percentage' | 'fixed';
  scholarshipPercentage?: number; // e.g. 25, 50, 75, 100
  scholarshipAmount?: number; // e.g. 50000 (₦50,000 fixed reduction)
  scholarshipName?: string; // e.g. "Founder's Merit Award", "State Subsidy"
  scholarshipAppliesTo?: 'tuition_only' | 'all_fees';
  notes?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface FeeLockRecord {
  studentId: string;
  studentDbId?: number;
  locked: boolean;
  reason?: string;
  balance?: string;
  updatedBy: string;
  updatedAt: string;
}

export interface StudentPaymentRecord {
  studentId: string;
  studentDbId?: number;
  amountPaid: number;
  lastPaymentDate?: string;
  history?: {
    id: string;
    amount: number;
    date: string;
    receiptNo?: string;
    note?: string;
    recordedBy?: string;
  }[];
  updatedAt: string;
}

export interface ClassFeeConfig {
  classLevel: string;
  amount: number;
  term?: string;
  session?: string;
}

export interface AnonymousComplaint {
  id: string;
  referenceNo: string;
  category: 'suggestion' | 'academic' | 'facility' | 'welfare' | 'complaint' | 'appreciation';
  title: string;
  message: string;
  priority: 'routine' | 'important' | 'urgent';
  targetOffice: 'director' | 'principal' | 'super_admin' | 'general';
  status: 'pending' | 'under_review' | 'resolved' | 'archived';
  adminNotes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface Subject {
  id: number;
  name: string;
  code: string;
  description?: string | null;
  status: string;
  isCompulsory?: boolean;
  defaultMaxRawScore?: number;
}

export interface AssessmentRecord {
  id: number;
  studentId: string;
  studentDbId?: number;
  studentName?: string;
  class?: string;
  subjectId: number;
  subjectName: string;
  subjectCode: string;
  assessmentTitle: string;
  assessmentType: string;
  score: string | number;
  maxScore: string | number;
  percentage: string | number;
  grade: string;
  session: string;
  term: string;
  teacherComment?: string | null;
  teacherName?: string;
  createdAt: string;
}

export interface Question {
  id?: number;
  subjectId?: number;
  subjectName?: string;
  topic: string;
  classLevel: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  questionText: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctAnswer: 'A' | 'B' | 'C' | 'D';
  explanation: string;
  source?: string;
}

export interface Quiz {
  id: number;
  title: string;
  subjectId: number;
  subjectName: string;
  topic?: string | null;
  targetClass: string;
  durationMinutes: number;
  instructions?: string | null;
  passMark: number;
  totalMarks: number;
  status: string;
  questionCount?: number;
  attemptsCount?: number;
  createdAt: string;
}

export interface SS3MockSubjectScore {
  id?: number;
  studentId: number;
  studentNumber?: string;
  studentName?: string;
  studentClass?: string;
  subjectId: number;
  subjectName: string;
  subjectCode?: string;
  isEnglish: boolean;
  rawScore: number;
  maxRawScore: number; // 60 for English, 40 for others
  score: number; // scaled score / 100
  maxScore: number; // 100
  percentage: number;
  formula: string; // e.g. (48 ÷ 60) × 100 = 80
  grade: string;
  remark: string;
  weekNumber: number;
  mockSeriesTitle?: string;
  session?: string;
  term?: string;
  examDate?: string;
}

export interface SS3MockWeeklySummary {
  weekNumber: number;
  mockSeriesTitle: string;
  session: string;
  term: string;
  examDate?: string;
  subjects: SS3MockSubjectScore[];
  totalScore400: number; // over 400
  maxPossibleScore: number; // 400
  averagePercentage: number;
  overallGrade: string;
  overallRemark: string;
  targetBenchmarkRemark?: string;
  creditsCount: number;
  distinctionsCount: number;
}

export interface SS3MockProgressPoint {
  weekNumber: number;
  weekLabel: string;
  totalScore400: number;
  percentage: number;
  targetScore: number;
  examDate?: string;
  subjectsCount: number;
}

// ====================================================
// ASSESSMENT, ONLINE EXAMINATION & QUESTION BANK MODULE TYPES
// ====================================================

export type OnlineQuestionType = 'mcq' | 'true_false' | 'fill_blank' | 'short_answer' | 'essay';
export type DifficultyLevel = 'Easy' | 'Medium' | 'Hard';
export type ExtractionConfidence = 'high' | 'medium' | 'low';

export interface QuestionOptionItem {
  key: string; // 'A', 'B', 'C', 'D', or 'True', 'False'
  text: string;
  imageUrl?: string | null;
}

export interface AssessmentCategory {
  id: number;
  name: string;
  slug: string;
  description?: string | null;
  isDefault: boolean;
  assessmentCount?: number;
  createdBy?: string | null;
  createdAt?: string;
}

export interface QuestionBankItem {
  id: number;
  subjectId: number;
  subjectName?: string;
  classLevel: string;
  topic: string;
  difficulty: DifficultyLevel;
  questionType: OnlineQuestionType;
  marks: number;
  questionText: string;
  options: QuestionOptionItem[];
  correctAnswer?: string | null;
  acceptedAnswers: string[];
  caseSensitive: boolean;
  explanation?: string | null;
  mediaUrl?: string | null;
  source: string;
  extractionConfidence?: ExtractionConfidence;
  createdByName?: string | null;
  createdAt: string;
}

export interface AssessmentQuestionSnapshot {
  id?: number;
  assessmentId?: number;
  sourceBankQuestionId?: number | null;
  orderIndex: number;
  questionType: OnlineQuestionType;
  topic: string;
  difficulty: DifficultyLevel;
  marks: number;
  questionText: string;
  options: QuestionOptionItem[];
  correctAnswer?: string | null;
  acceptedAnswers: string[];
  caseSensitive: boolean;
  explanation?: string | null;
  mediaUrl?: string | null;
  needsReview: boolean;
  extractionConfidence: ExtractionConfidence;
  reviewNote?: string | null;
}

export interface OnlineAssessment {
  id: number;
  title: string;
  categoryId: number;
  categoryName?: string;
  subjectId: number;
  subjectName?: string;
  targetClass: string;
  session: string;
  term: string;
  instructions?: string | null;
  durationMinutes: number;
  totalMarks: number;
  opensAt?: string | null;
  closesAt?: string | null;
  maxAttempts: number;
  randomiseQuestions: boolean;
  randomiseOptions: boolean;
  poolCount?: number | null;
  distributionConfig?: {
    byDifficulty?: Record<string, number>;
    byTopic?: Record<string, number>;
  } | null;
  allowStudentReview: boolean;
  publishMode: 'immediate' | 'after_approval';
  status: 'draft' | 'published' | 'archived';
  approvedBy?: string | null;
  approvedAt?: string | null;
  questionCount?: number;
  lowConfidenceCount?: number;
  attemptCount?: number;
  createdByName?: string | null;
  createdAt: string;
  // Student contextual fields
  computedStatus?: 'Upcoming' | 'Available' | 'In Progress' | 'Submitted' | 'Pending Grading' | 'Completed' | 'Closed';
  attemptsUsed?: number;
  activeAttemptId?: number | null;
  latestAttemptId?: number | null;
}

export interface OnlineAttemptRecord {
  id: number;
  assessmentId: number;
  assessmentTitle?: string;
  categoryName?: string;
  subjectId?: number;
  subjectName?: string;
  targetClass?: string;
  session?: string;
  term?: string;
  studentId: number;
  studentNumber?: string;
  studentName?: string;
  studentClass?: string;
  attemptNumber: number;
  startedAt: string;
  expiresAt: string;
  submittedAt?: string | null;
  timeTakenSeconds: number;
  status: 'in_progress' | 'submitted' | 'pending_grading' | 'graded';
  isPublishedToStudent: boolean;
  objectiveMarks: number;
  subjectiveMarks: number;
  totalMarksObtained: number;
  totalAvailableMarks: number;
  percentage: number;
  teacherFeedback?: string | null;
  gradedBy?: string | null;
  gradedAt?: string | null;
  allowStudentReview?: boolean;
}


