import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { FIS_LOGOS } from '../constants/branding.ts';
import {
  FileSpreadsheet,
  Printer,
  Edit2,
  Trash2,
  Plus,
  Save,
  X,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Search,
  Filter,
  Layers,
  ChevronDown,
  BookOpen,
  Calendar,
  Sparkles,
  Users,
  Award,
  RefreshCw,
  Clock,
  ShieldCheck,
  Eye,
  EyeOff,
  MapPin,
  GraduationCap,
  FileText,
  MessageSquare,
  User,
  ExternalLink,
} from 'lucide-react';
import {
  SCHOOL_CLASSES,
  isSameClass,
  isSecondaryClass,
  isSeniorSecondaryClass,
  calculateCgpa,
  calculateJuniorAverage,
  calculateGradePoint5,
  getGradePointLabel,
  getExamStageOrder,
  getStageScopeLabel,
  computeCumulativeCgpaForStudent,
  detectAssessmentExamPeriod,
  formatStudentFullName,
} from '../constants/classes.ts';
import { Subject, Student } from '../types/index.ts';
import { fetchAllSubjectsUnified } from '../lib/subjectStore.ts';
import {
  fetchAllStudentsUnified,
  getLocalStudents,
  getClassTeachers,
  getClassTeacherForClass,
  fetchClassTeacherAssignments,
  fetchStudentComments,
  saveStudentComments,
  fetchAllStudentComments,
  getCachedProfilePhoto,
  fetchClassAssessmentsFromSupabase,
} from '../lib/schoolStore.ts';
import { EditStudentModal } from './EditStudentModal.tsx';
import { OfficialStampSignature } from './OfficialStampSignature.tsx';
import { supabase } from '../supabaseConfig.ts';

export { isSecondaryClass };

// Canonical Subject Key Resolution
// Prevents collisions between 'Home Economics' and 'Economics', 'Further Mathematics' and 'Mathematics',
// while correctly mapping aliases like 'CRS' <-> 'Christian Religious Studies', 'PHE' <-> 'Physical and Health Education', etc.
export function getSubjectCanonicalKey(id?: number | string | null, code?: string | null, name?: string | null): string {
  const cleanId = id !== undefined && id !== null ? Number(id) : NaN;
  const n = (name || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const c = (code || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

  // Strict distinction for Home Economics vs Economics
  if (n.includes('homeecon') || c === 'hec') return 'home_economics';
  if (n === 'economics' || n === 'economic' || c === 'eco') return 'economics';

  // Strict distinction for Further Mathematics vs General Mathematics
  if (n.includes('furthermath') || n.includes('addmath') || c === 'fmth' || c === 'fmath') return 'further_maths';
  if (n.includes('math') || c === 'mth' || c === 'math' || c === 'maths') return 'mathematics';

  // Strict distinction for English Language vs Literature in English
  if (n.includes('literature') || c === 'lit') return 'literature';
  if (n.includes('english') || c === 'eng') return 'english';

  // Religious Studies
  if (n.includes('christian') || n.includes('crs') || n.includes('crk') || c === 'crs' || c === 'crk') return 'crs';
  if (n.includes('islamic') || n.includes('irs') || n.includes('irk') || c === 'irs' || c === 'irk') return 'irs';

  // Physical & Health Education
  if (n.includes('physical') || n.includes('health') || n === 'phe' || c === 'phe' || c === 'pe') return 'phe';

  // Basic Science vs Basic Technology
  if (n.includes('basictech') || n.includes('btech') || c === 'btech' || c === 'tech') return 'basic_technology';
  if (n.includes('basicsci') || n.includes('bst') || c === 'bst' || n.includes('integratedsci')) return 'basic_science';

  // Cultural and Creative Arts
  if (n.includes('cultural') || n.includes('creative') || n === 'cca' || c === 'cca' || n.includes('fineart')) return 'cca';

  // Civic & Values Education
  if (n.includes('nationalvalue') || n === 'nve' || c === 'nve') return 'nve';
  if (n.includes('civic') || c === 'civ') return 'civic_education';
  if (n.includes('social') || c === 'sos') return 'social_studies';

  // Computer / Digital Tech
  if (n.includes('computer') || n.includes('data') || n.includes('ict') || n.includes('dtech') || c === 'dtech' || c === 'ict' || c === 'cmp' || c === 'dp') return 'computer_studies';

  // Languages
  if (n.includes('yoruba') || c === 'yor') return 'yoruba';
  if (n.includes('igbo') || c === 'igb') return 'igbo';
  if (n.includes('hausa') || c === 'hau') return 'hausa';
  if (n.includes('french') || c === 'fre' || c === 'frc') return 'french';

  // Sciences & Social Sciences
  if (n.includes('biology') || c === 'bio') return 'biology';
  if (n.includes('chemistry') || c === 'chm') return 'chemistry';
  if (n.includes('physics') || c === 'phy') return 'physics';
  if (n.includes('agric') || c === 'agr') return 'agric';
  if (n.includes('commerce') || c === 'com') return 'commerce';
  if (n.includes('account') || n.includes('bookkeep') || c === 'acc') return 'accounting';
  if (n.includes('government') || c === 'gov') return 'government';
  if (n.includes('geography') || c === 'geo') return 'geography';
  if (n.includes('business') || c === 'bus') return 'business_studies';

  if (!isNaN(cleanId) && cleanId > 0) return `id_${cleanId}`;
  return n || c || (cleanId ? `id_${cleanId}` : 'unknown');
}

export function isSameAcademicSubject(
  subA: { id?: number | string | null; code?: string | null; name?: string | null },
  subB: { id?: number | string | null; code?: string | null; name?: string | null }
): boolean {
  const idA = subA.id !== undefined && subA.id !== null ? Number(subA.id) : NaN;
  const idB = subB.id !== undefined && subB.id !== null ? Number(subB.id) : NaN;
  if (!isNaN(idA) && !isNaN(idB) && idA > 0 && idB > 0 && idA === idB) {
    return true;
  }

  const codeA = (subA.code || '').trim().toLowerCase();
  const codeB = (subB.code || '').trim().toLowerCase();
  if (codeA && codeB && codeA === codeB) {
    return true;
  }

  const nameA = (subA.name || '').trim().toLowerCase();
  const nameB = (subB.name || '').trim().toLowerCase();
  if (nameA && nameB && nameA === nameB) {
    return true;
  }

  const keyA = getSubjectCanonicalKey(subA.id, subA.code, subA.name);
  const keyB = getSubjectCanonicalKey(subB.id, subB.code, subB.name);
  if (keyA && keyB && keyA !== 'unknown' && keyA === keyB) {
    return true;
  }

  return false;
}

// Grade calculation helper (Scores 40 and below are F9 - POOR PERFORMANCE)
export function calculateSubjectGrade(totalScore: number): string {
  if (totalScore >= 75) return 'A1';
  if (totalScore >= 70) return 'B2';
  if (totalScore >= 65) return 'B3';
  if (totalScore >= 60) return 'C4';
  if (totalScore >= 55) return 'C5';
  if (totalScore >= 50) return 'C6';
  if (totalScore >= 45) return 'D7';
  if (totalScore > 40) return 'E8';
  return 'F9';
}

export const ClassBroadsheet: React.FC = () => {
  const { user, token } = useAuth();
  const authToken =
    token ||
    (typeof window !== 'undefined'
      ? localStorage.getItem('token') ||
        localStorage.getItem('auth_token') ||
        sessionStorage.getItem('token') ||
        sessionStorage.getItem('sqams_token') ||
        ''
      : '') ||
    'local-teacher-auth:teacher@school.edu';

  const isVictorSuperAdmin = user?.role === 'super_admin' || user?.email?.toLowerCase() === 'victoralo1862@gmail.com';
  const isDirector = user?.role === 'director';
  const isPrincipal = user?.role === 'principal';
  const isAdmin = user?.role === 'admin';
  const isExecutive = isVictorSuperAdmin || isDirector || isPrincipal || isAdmin;

  const detectedClassTeacherClass = isExecutive
    ? null
    : (user?.assignedClass ||
      (typeof window !== 'undefined' && (() => {
        try {
          const raw = localStorage.getItem('fis_class_teachers_v1');
          if (!raw) return null;
          const parsed = JSON.parse(raw);
          const tchId = user?.teacherId ? String(user.teacherId).toUpperCase() : '';
          const email = user?.email?.toLowerCase() || '';
          const userId = user?.id ? String(user.id) : '';
          const fullName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim().toLowerCase();

          if (tchId && parsed[tchId]?.className) return parsed[tchId].className;
          if (userId && parsed[userId]?.className) return parsed[userId].className;
          if (email && parsed[email]?.className) return parsed[email].className;

          const found: any = Object.values(parsed).find((item: any) => {
            if (!item || !item.className) return false;
            if (tchId && item.teacherId && String(item.teacherId).toUpperCase() === tchId) return true;
            if (userId && item.teacherId && String(item.teacherId) === userId) return true;
            if (email && item.email && item.email.toLowerCase() === email) return true;
            if (fullName && item.teacherName && item.teacherName.trim().toLowerCase() === fullName) return true;
            return false;
          });
          return found?.className || null;
        } catch (_) {
          return null;
        }
      })()));

  // Filters & Scope: Default to assigned class for Class Teachers, or saved/active class for Executives
  const [selectedClass, setSelectedClassState] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const urlCls = new URLSearchParams(window.location.search).get('class');
      if (urlCls) return urlCls;
      const saved = sessionStorage.getItem('fis_broadsheet_selected_class');
      if (saved) return saved;
    }
    if (detectedClassTeacherClass) return detectedClassTeacherClass;
    return 'JSS 3';
  });

  const setSelectedClass = (cls: string) => {
    setSelectedClassState(cls);
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('fis_broadsheet_selected_class', cls);
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('class', cls);
        window.history.replaceState({}, '', url.toString());
      } catch {}
    }
  };
  const [selectedTerm, setSelectedTerm] = useState<string>('First Term');
  const [selectedSession, setSelectedSession] = useState<string>('2026/2027');
  const [examPeriod, setExamPeriod] = useState<'first-half' | 'terminal'>('terminal');
  const pendingPrintPeriodRef = useRef<'first-half' | 'terminal' | null>(null);

  const triggerPrintForPeriod = (targetPeriod: 'first-half' | 'terminal') => {
    if (examPeriod === targetPeriod && !loading) {
      setTimeout(() => {
        window.print();
      }, 120);
      return;
    }
    pendingPrintPeriodRef.current = targetPeriod;
    setExamPeriod(targetPeriod);
  };

  // Roster & Subjects
  const [classStudents, setClassStudents] = useState<Student[]>([]);
  const [availableSubjects, setAvailableSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Student assessments dictionary: studentId -> Map<subjectId, SubjectScoreCell>
  interface SubjectScoreCell {
    subjectId: number;
    subjectName: string;
    testScore: number | null; // out of 40 (Continuous Assessment / 6th week test)
    examScore: number | null; // out of 60 (Main examination)
    totalScore: number | null; // out of 100 (CA 40 + Exam 60)
    grade: string;
    testId?: number | null;
    examId?: number | null;
    generalId?: number | null;
  }

  // Student row in broadsheet:
  interface BroadsheetRow {
    student: Student;
    subjectCells: Record<number, SubjectScoreCell>;
    totalMarksSum: number;
    enteredSubjectsCount: number;
    averageScore: number;
    rank?: number;
    // Senior Secondary & Cumulative CGPA additions (5.0 scale, 2 units per subject)
    cgpa?: number;
    previousGpa?: number | null;
    firstHalfGpa?: number | null;
    terminalGpa?: number | null;
    currentPeriodGpa?: number;
    firstHalfPercentage?: number | null;
    terminalPercentage?: number | null;
    cumulativePercentage?: number | null;
    formulaBreakdown?: string;
    totalUnits?: number;
    totalQualityPoints?: number;
    standing?: string;
    gradeBadge?: string;
    cgpaScopeLabel?: string;
    // Attendance
    attendance: {
      timesOpened: number;
      timesPresent: number;
      timesAbsent: number;
      rate: number;
      session?: string;
      term?: string;
      updatedAt?: string;
      isDefault?: boolean;
    };
  }

  const [broadsheetRows, setBroadsheetRows] = useState<BroadsheetRow[]>([]);
  const [editingStudentProfile, setEditingStudentProfile] = useState<Student | null>(null);

  // Modal for editing or entering score for a student & subject
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [activeCell, setActiveCell] = useState<{
    student: Student;
    subject: Subject;
    currentTest: string;
    currentExam: string;
    currentTotal: string;
    testId?: number | null;
    examId?: number | null;
    generalId?: number | null;
  } | null>(null);

  const [inputTestScore, setInputTestScore] = useState<string>('');
  const [inputExamScore, setInputExamScore] = useState<string>('');
  const [inputSaving, setInputSaving] = useState<boolean>(false);

  // Modal for Teacher Attendance Input
  const [attendanceModalOpen, setAttendanceModalOpen] = useState(false);
  const [attendanceStudent, setAttendanceStudent] = useState<Student | null>(null);
  const [inputTimesOpened, setInputTimesOpened] = useState('115');
  const [inputTimesPresent, setInputTimesPresent] = useState('110');
  const [savingAttendance, setSavingAttendance] = useState(false);

  // Print Preview state
  const [showPrintPreview, setShowPrintPreview] = useState(false);

  // Modal for adding a new subject
  const [addSubjectModalOpen, setAddSubjectModalOpen] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectCode, setNewSubjectCode] = useState('');

  // Modal for editing an existing subject
  const [editSubjectModalOpen, setEditSubjectModalOpen] = useState(false);
  const [subjectToEdit, setSubjectToEdit] = useState<Subject | null>(null);
  const [editSubjectName, setEditSubjectName] = useState('');
  const [editSubjectCode, setEditSubjectCode] = useState('');
  const [savingSubjectEdit, setSavingSubjectEdit] = useState(false);

  // Modal for setting class-wide school days
  const [bulkDaysModalOpen, setBulkDaysModalOpen] = useState(false);
  const [inputClassSchoolDays, setInputClassSchoolDays] = useState('115');
  const [savingClassDays, setSavingClassDays] = useState(false);

  // Batch & Single Report Cards Printing State
  const [batchPrintOpen, setBatchPrintOpen] = useState(false);
  const [selectedSingleStudentCard, setSelectedSingleStudentCard] = useState<BroadsheetRow | null>(null);
  const [classTeacherRemarksMap, setClassTeacherRemarksMap] = useState<Record<string, string>>({});
  const [principalRemarksMap, setPrincipalRemarksMap] = useState<Record<string, string>>({});

  // Resumption Date (Terminal result card only)
  const [resumptionDate, setResumptionDate] = useState<string>('');
  const [resumptionDraft, setResumptionDraft] = useState<string>('');
  const [editingResumptionDate, setEditingResumptionDate] = useState<boolean>(false);
  const [savingResumptionDate, setSavingResumptionDate] = useState<boolean>(false);

  // Dedicated Comment Editing Modal State (Class Teacher & Principal Comments)
  const [commentModalOpen, setCommentModalOpen] = useState(false);
  const [commentTargetStudent, setCommentTargetStudent] = useState<Student | null>(null);
  const [commentDraftTeacher, setCommentDraftTeacher] = useState('');
  const [commentDraftPrincipal, setCommentDraftPrincipal] = useState('');
  const [savingComments, setSavingComments] = useState(false);

  const isClassTeacher = Boolean(
    user?.isClassTeacher ||
    user?.assignedClass ||
    (typeof window !== 'undefined' && (() => {
      try {
        const raw = localStorage.getItem('fis_class_teachers_v1');
        if (!raw) return false;
        const parsed = JSON.parse(raw);
        const tchId = user?.teacherId || '';
        const email = user?.email?.toLowerCase() || '';
        const userId = user?.id ? String(user.id) : '';
        return Boolean(parsed[tchId] || parsed[userId] || parsed[email]);
      } catch (_) {
        return false;
      }
    })())
  );
  // Both Class Teachers and Admins have full batch print rights
  const canPrintClassResults = isExecutive || isAdmin || isClassTeacher;

  // Permissions for editing comments on the results view:
  // - Class Teacher Comment: editable by ALL teachers and Admin / Executive
  const isTeacherUser = user && user.role !== 'student' && user.role !== 'bursar';
  const canEditTeacherComment = Boolean(isTeacherUser || isClassTeacher || isExecutive || isAdmin);
  // - Principal Comment: editable ONLY by Principal, Director, Admin, and Super Admin
  const canEditPrincipalComment = Boolean(isExecutive || isAdmin);

  const [classTeacherAssignments, setClassTeacherAssignments] = useState<Record<string, any>>(() => {
    try {
      const raw = typeof window !== 'undefined' ? localStorage.getItem('fis_class_teachers_v1') : null;
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  });

  useEffect(() => {
    let isMounted = true;
    const loadAssignments = async () => {
      try {
        const data = await fetchClassTeacherAssignments(token);
        if (isMounted && data && typeof data === 'object') {
          setClassTeacherAssignments(data);
        }
      } catch (_) {}
    };
    loadAssignments();

    const handleUpdate = (e: any) => {
      if (!isMounted) return;
      if (e?.detail) setClassTeacherAssignments(e.detail);
      else loadAssignments();
    };

    window.addEventListener('fis:class-teachers-updated', handleUpdate);
    window.addEventListener('fis:teachers-updated', loadAssignments);
    return () => {
      isMounted = false;
      window.removeEventListener('fis:class-teachers-updated', handleUpdate);
      window.removeEventListener('fis:teachers-updated', loadAssignments);
    };
  }, [token]);

  const assignedTeacherEntry = getClassTeacherForClass(selectedClass, classTeacherAssignments);
  const assignedClassTeacherName =
    assignedTeacherEntry?.teacherName ||
    (isClassTeacher && user?.firstName ? `${user.firstName} ${user.lastName || ''}`.trim() : 'Class Teacher');

  const loadRemarks = async () => {
    const tMap: Record<string, string> = {};
    const pMap: Record<string, string> = {};

    // 1. From student comments cache
    try {
      const rawComm = localStorage.getItem('fis_student_comments_v1');
      if (rawComm) {
        const parsed = JSON.parse(rawComm);
        Object.entries(parsed).forEach(([key, val]: [string, any]) => {
          if (val && typeof val === 'object') {
            if (val.classTeacherComment) {
              tMap[key] = val.classTeacherComment;
              if (val.studentId) tMap[val.studentId] = val.classTeacherComment;
            }
            if (val.principalComment) {
              pMap[key] = val.principalComment;
              if (val.studentId) pMap[val.studentId] = val.principalComment;
            }
          }
        });
      }
    } catch (_) {}

    // 2. From legacy class teacher remarks
    try {
      const raw = localStorage.getItem('fis_class_teacher_remarks_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        Object.entries(parsed).forEach(([key, val]: [string, any]) => {
          if (val && typeof val === 'object' && val.remark) {
            if (!tMap[key]) tMap[key] = val.remark;
            if (val.studentId && !tMap[val.studentId]) tMap[val.studentId] = val.remark;
          } else if (typeof val === 'string' && !tMap[key]) {
            tMap[key] = val;
          }
        });
      }
    } catch (_) {}

    setClassTeacherRemarksMap({ ...tMap });
    setPrincipalRemarksMap({ ...pMap });

    // 3. Asynchronously fetch latest server comments & cross-index for all scholars in this class
    try {
      const serverData = await fetchAllStudentComments(token);
      if (serverData && serverData.comments) {
        Object.entries(serverData.comments).forEach(([key, val]: [string, any]) => {
          if (val && typeof val === 'object') {
            const ct = (val.classTeacherComment || '').trim();
            const pr = (val.principalComment || '').trim();
            if (ct) {
              tMap[key] = ct;
              if (val.studentId) tMap[val.studentId] = ct;
            }
            if (pr) {
              pMap[key] = pr;
              if (val.studentId) pMap[val.studentId] = pr;
            }
          }
        });

        // Cross-index all current scholars in the broadsheet to ensure both numeric and admission ID map correctly
        if (Array.isArray(broadsheetRows)) {
          for (const row of broadsheetRows) {
            if (!row || !row.student) continue;
            const st = row.student;
            const numId = String(st.id);
            const adm = String(st.studentId || '').toUpperCase();
            const tRem =
              tMap[`${adm}_${selectedTerm}_${selectedSession}`] ||
              tMap[adm] ||
              tMap[`${numId}_${selectedTerm}_${selectedSession}`] ||
              tMap[numId];
            const pRem =
              pMap[`${adm}_${selectedTerm}_${selectedSession}`] ||
              pMap[adm] ||
              pMap[`${numId}_${selectedTerm}_${selectedSession}`] ||
              pMap[numId];

            if (tRem) {
              tMap[`${adm}_${selectedTerm}_${selectedSession}`] = tRem;
              tMap[adm] = tRem;
              tMap[`${numId}_${selectedTerm}_${selectedSession}`] = tRem;
              tMap[numId] = tRem;
            }
            if (pRem) {
              pMap[`${adm}_${selectedTerm}_${selectedSession}`] = pRem;
              pMap[adm] = pRem;
              pMap[`${numId}_${selectedTerm}_${selectedSession}`] = pRem;
              pMap[numId] = pRem;
            }
          }
        }

        setClassTeacherRemarksMap({ ...tMap });
        setPrincipalRemarksMap({ ...pMap });
      }
    } catch (_) {}
  };

  useEffect(() => {
    loadRemarks();

    if (typeof window !== 'undefined' && sessionStorage.getItem('fis_auto_open_batch_print') === 'true') {
      sessionStorage.removeItem('fis_auto_open_batch_print');
      loadRemarks();
      setShowPrintPreview(false);
      setBatchPrintOpen(true);
    }

    const handleTriggerBatchPrint = () => {
      loadRemarks();
      setShowPrintPreview(false);
      setBatchPrintOpen(true);
    };
    const handleCommentsUpdated = () => {
      loadRemarks();
    };
    const handleWindowFocus = () => {
      loadRemarks();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadRemarks();
      }
    };

    window.addEventListener('fis:trigger-batch-print', handleTriggerBatchPrint);
    window.addEventListener('fis:comments-updated', handleCommentsUpdated);
    window.addEventListener('fis:student-comments-updated', handleCommentsUpdated);
    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Cross-tab broadcast channel listener
    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('fis_student_comments_sync');
        bc.onmessage = () => {
          loadRemarks();
        };
      }
    } catch (_) {}

    // Periodic live background synchronization (every 10 seconds)
    const pollInterval = setInterval(() => {
      loadRemarks();
    }, 10000);

    return () => {
      window.removeEventListener('fis:trigger-batch-print', handleTriggerBatchPrint);
      window.removeEventListener('fis:comments-updated', handleCommentsUpdated);
      window.removeEventListener('fis:student-comments-updated', handleCommentsUpdated);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearInterval(pollInterval);
      if (bc) {
        try {
          bc.close();
        } catch (_) {}
      }
    };
  }, [token, selectedClass, selectedTerm, selectedSession]);

  const handleOpenCommentModal = (student: Student) => {
    setCommentTargetStudent(student);
    const sId = String(student.studentId || student.id).toUpperCase();
    const sKey = `${sId}_${selectedTerm}_${selectedSession}`;
    const tVal =
      classTeacherRemarksMap[sKey] ||
      classTeacherRemarksMap[sId] ||
      classTeacherRemarksMap[String(student.id)] ||
      '';
    const pVal =
      principalRemarksMap[sKey] ||
      principalRemarksMap[sId] ||
      principalRemarksMap[String(student.id)] ||
      '';
    setCommentDraftTeacher(tVal);
    setCommentDraftPrincipal(pVal);
    setCommentModalOpen(true);
  };

  const handleSaveStudentCommentsModal = async () => {
    if (!commentTargetStudent) return;
    setSavingComments(true);
    try {
      const sId = String(commentTargetStudent.studentId || commentTargetStudent.id).toUpperCase();
      const sKey = `${sId}_${selectedTerm}_${selectedSession}`;

      const payload: any = {
        term: selectedTerm,
        session: selectedSession,
      };
      if (canEditTeacherComment) {
        payload.classTeacherComment = commentDraftTeacher;
        payload.teacherName = assignedClassTeacherName;
      }
      if (canEditPrincipalComment) {
        payload.principalComment = commentDraftPrincipal;
        payload.principalName = 'School Principal';
      }

      await saveStudentComments(sId, payload, token);

      if (canEditTeacherComment) {
        setClassTeacherRemarksMap((prev) => ({
          ...prev,
          [sKey]: commentDraftTeacher,
          [sId]: commentDraftTeacher,
          [String(commentTargetStudent.id)]: commentDraftTeacher,
        }));
      }
      if (canEditPrincipalComment) {
        setPrincipalRemarksMap((prev) => ({
          ...prev,
          [sKey]: commentDraftPrincipal,
          [sId]: commentDraftPrincipal,
          [String(commentTargetStudent.id)]: commentDraftPrincipal,
        }));
      }

      setStatusMsg({
        type: 'success',
        text: `Official comments updated successfully for ${formatStudentFullName(commentTargetStudent)}!`,
      });
      setCommentModalOpen(false);
    } catch (err: any) {
      setStatusMsg({
        type: 'error',
        text: 'Failed to save comments: ' + (err.message || 'Error'),
      });
    } finally {
      setSavingComments(false);
    }
  };

  const isSecondary = isSecondaryClass(selectedClass);
  const isSenior = isSeniorSecondaryClass(selectedClass);
  const effectiveExamPeriod: 'first-half' | 'terminal' = examPeriod;

  // Load students & subjects & scores
  const loadData = async () => {
    setLoading(true);
    setStatusMsg(null);
    loadRemarks();
    try {
      // 1. Parallel fetch all resources from server
      const [broadsheetRes, sessScoresRes, subs] = await Promise.all([
        fetch(
          `/api/broadsheet/class?class=${encodeURIComponent(selectedClass)}&term=${encodeURIComponent(selectedTerm)}&session=${encodeURIComponent(selectedSession)}&examPeriod=${encodeURIComponent(effectiveExamPeriod)}`,
          { headers: { Authorization: `Bearer ${authToken}` } }
        ).then(r => r.ok ? r.json() : null).catch(() => null),
        fetch(
          `/api/scores?class=${encodeURIComponent(selectedClass)}&session=${encodeURIComponent(selectedSession)}&excludeMock=${isSenior && selectedClass.replace(/\s+/g, '').toLowerCase().includes('ss3') ? 'false' : 'true'}`,
          { headers: { Authorization: `Bearer ${authToken}` } }
        ).then(r => r.ok ? r.json() : null).catch(() => null),
        fetchAllSubjectsUnified(token).catch(() => []),
      ]);

      const initialSubs = Array.isArray(subs) && subs.length > 0 ? subs : [];
      setAvailableSubjects(initialSubs);

      // 2. Resolve students
      const serverScores: any[] = [];
      const backendAttendanceMap: Record<string, any> = {};
      let targetStudents: Student[] = [];

      if (broadsheetRes && Array.isArray(broadsheetRes.students) && broadsheetRes.students.length > 0) {
        targetStudents = broadsheetRes.students;
        broadsheetRes.students.forEach((st: any) => {
          if (st.attendance) {
            const k1 = String(st.studentId || '').toUpperCase().trim();
            const k2 = String(st.id || '').trim();
            if (k1) backendAttendanceMap[k1] = st.attendance;
            if (k2) backendAttendanceMap[k2] = st.attendance;
          }
        });
      } else {
        const allStudents = await fetchAllStudentsUnified(token);
        targetStudents = allStudents.filter((s) => isSameClass(s.currentClass, selectedClass));
      }

      setClassStudents(targetStudents);

      // 3. Collect scores
      if (broadsheetRes && Array.isArray(broadsheetRes.scores)) {
        serverScores.push(...broadsheetRes.scores);
      }

      let allSessionServerScores: any[] = [];
      if (sessScoresRes) {
        const sessScores = sessScoresRes.results || sessScoresRes.scores || [];
        if (Array.isArray(sessScores)) {
          allSessionServerScores = sessScores;
          // Add any scores that aren't already in serverScores
          const existingIds = new Set(serverScores.map((s) => String(s.id)));
          sessScores.forEach((sc: any) => {
            if (sc && sc.id && !existingIds.has(String(sc.id))) {
              serverScores.push(sc);
              existingIds.add(String(sc.id));
            }
          });
        }
      }

      // 3b. Direct Supabase PostgREST fallback: guarantees 100% of broadsheet scores load even if serverless API times out
      if (serverScores.length === 0) {
        const supaClassScores = await fetchClassAssessmentsFromSupabase({
          className: selectedClass,
          studentIds: targetStudents.map((s) => Number(s.id)).filter((n) => !isNaN(n) && n > 0),
          term: selectedTerm,
          session: selectedSession,
          excludeMock: !(isSenior && selectedClass.replace(/\s+/g, '').toLowerCase().includes('ss3')),
        });
        if (supaClassScores.length > 0) {
          serverScores.push(...supaClassScores);
          allSessionServerScores = supaClassScores;
        }
      }

      // 4. Merge with local storage cache (fis_broadsheet_scores_v2)
      let localScores: any[] = [];
      try {
        const cached = localStorage.getItem('fis_broadsheet_scores_v2');
        if (cached) localScores = JSON.parse(cached);
      } catch (_) {}

      // 4b. Local attendance cache
      let localAttendanceMap: Record<string, any> = {};
      try {
        const cachedAtt = localStorage.getItem('fis_student_attendance_v1') || localStorage.getItem('fis_attendance_records_v1');
        if (cachedAtt) localAttendanceMap = JSON.parse(cachedAtt);
      } catch (_) {}

      // 4c. Deleted score IDs to filter out
      const deletedIds = new Set<string>();
      try {
        const rawDel = localStorage.getItem('fis_deleted_score_ids_v1');
        if (rawDel) {
          const parsed = JSON.parse(rawDel);
          parsed.forEach((x: any) => deletedIds.add(String(x)));
        }
      } catch (_) {}

      const isScoreDeleted = (id: any) => {
        if (id && deletedIds.has(String(id))) return true;
        return false;
      };

      // Helper: Term normalizer
      const normalizeTerm = (t?: string) => {
        if (!t) return '';
        const s = t.toLowerCase().trim();
        if (s.startsWith('week') || s.includes('mock')) return 'first';
        if (s.includes('1') || s.includes('first')) return 'first';
        if (s.includes('2') || s.includes('second')) return 'second';
        if (s.includes('3') || s.includes('third')) return 'third';
        return s.trim();
      };

      // Current exam stage order for cumulative calculations:
      const currentStage = getExamStageOrder(selectedTerm, effectiveExamPeriod);

      // Dynamically discover and register any subjects present in serverScores or localScores that are not yet in subs
      const allUnifiedSubjects = [...initialSubs];
      const hasSubject = (candidate: { id?: any; name?: any; code?: any }) => {
        return allUnifiedSubjects.some((existing) => isSameAcademicSubject(existing, candidate));
      };

      serverScores.forEach((sc) => {
        if (!sc.subjectName && !sc.subjectId) return;
        if (!hasSubject({ id: sc.subjectId, name: sc.subjectName, code: sc.subjectCode })) {
          const newSub: Subject = {
            id: Number(sc.subjectId) || (allUnifiedSubjects.length > 0 ? Math.max(...allUnifiedSubjects.map((s) => Number(s.id) || 0)) + 1 : 100),
            name: sc.subjectName || `Subject ${sc.subjectId}`,
            code: sc.subjectCode || 'SUB',
            status: 'active',
          };
          allUnifiedSubjects.push(newSub);
        }
      });

      localScores.forEach((loc) => {
        if (!loc.subjectName && !loc.subjectId) return;
        if (!hasSubject({ id: loc.subjectId, name: loc.subjectName, code: loc.subjectCode })) {
          const newSub: Subject = {
            id: Number(loc.subjectId) || (allUnifiedSubjects.length > 0 ? Math.max(...allUnifiedSubjects.map((s) => Number(s.id) || 0)) + 1 : 100),
            name: loc.subjectName || `Subject ${loc.subjectId}`,
            code: loc.subjectCode || 'SUB',
            status: 'active',
          };
          allUnifiedSubjects.push(newSub);
        }
      });

      // Update availableSubjects state so all discovered subjects have broadsheet columns
      setAvailableSubjects(allUnifiedSubjects);

      // Pre-index serverScores and localScores by student identifiers for instant O(1) cell evaluation
      const scoresByStudent = new Map<string, any[]>();
      serverScores.forEach((sc) => {
        const keys = [
          sc.studentDbId ? String(sc.studentDbId).trim() : null,
          sc.studentId ? String(sc.studentId).toUpperCase().trim() : null,
          sc.studentNumber ? String(sc.studentNumber).toUpperCase().trim() : null,
          sc.studentName ? String(sc.studentName).toLowerCase().trim() : null,
        ].filter(Boolean) as string[];
        keys.forEach((k) => {
          let arr = scoresByStudent.get(k);
          if (!arr) {
            arr = [];
            scoresByStudent.set(k, arr);
          }
          arr.push(sc);
        });
      });

      const localByStudent = new Map<string, any[]>();
      localScores.forEach((loc) => {
        const keys = [
          loc.studentId ? String(loc.studentId).toUpperCase().trim() : null,
          loc.studentNumber ? String(loc.studentNumber).toUpperCase().trim() : null,
          loc.studentName ? String(loc.studentName).toLowerCase().trim() : null,
        ].filter(Boolean) as string[];
        keys.forEach((k) => {
          let arr = localByStudent.get(k);
          if (!arr) {
            arr = [];
            localByStudent.set(k, arr);
          }
          arr.push(loc);
        });
      });

      // Build broadsheet rows
      const rows: BroadsheetRow[] = targetStudents.map((st) => {
        const cleanStId = String(st.studentId || '').toUpperCase().trim();
        const cleanDbId = String(st.id || '').trim();
        const stFullName = `${st.firstName || ''} ${st.surname || ''}`.trim().toLowerCase();

        // Resolve student attendance (compare timestamps & never let server isDefault overwrite saved local edits)
        const localAtt = localAttendanceMap[cleanStId] || localAttendanceMap[cleanDbId] || null;
        const serverAtt = backendAttendanceMap[cleanStId] || backendAttendanceMap[cleanDbId] || null;
        const localExplicit = localAtt && localAtt.timesOpened !== undefined && !localAtt.isDefault;
        const serverExplicit = serverAtt && serverAtt.timesOpened !== undefined && !serverAtt.isDefault;

        let chosenAtt: any = null;
        if (localExplicit && serverExplicit) {
          const lTime = localAtt.updatedAt ? new Date(localAtt.updatedAt).getTime() : 0;
          const sTime = serverAtt.updatedAt ? new Date(serverAtt.updatedAt).getTime() : 0;
          chosenAtt = lTime >= sTime ? localAtt : serverAtt;
        } else if (localExplicit) {
          chosenAtt = localAtt;
        } else if (serverExplicit) {
          chosenAtt = serverAtt;
        } else {
          chosenAtt = localAtt || serverAtt;
        }

        const studentAttendance = chosenAtt || {
          timesOpened: 115,
          timesPresent: 110,
          timesAbsent: 5,
          rate: 95.7,
          session: selectedSession,
          term: selectedTerm,
          isDefault: true,
        };

        const cellMap: Record<number, SubjectScoreCell> = {};
        let totalSum = 0;
        let countedSubjects = 0;
        const currentStageScoresList: Array<{ subjectId: number | string; subjectName?: string; subjectCode?: string; totalScore: number; units: number }> = [];

        // Fast student score subset from pre-indexed Map (combine all keys to guarantee complete score capture)
        const candidateScores = Array.from(new Set([
          ...(scoresByStudent.get(cleanDbId) || []),
          ...(scoresByStudent.get(cleanStId) || []),
          ...(scoresByStudent.get(stFullName) || [])
        ]));
        const candidateLocals = Array.from(new Set([
          ...(localByStudent.get(cleanDbId) || []),
          ...(localByStudent.get(cleanStId) || []),
          ...(localByStudent.get(stFullName) || [])
        ]));

        const isSS3Class = isSenior && selectedClass.replace(/\s+/g, '').toLowerCase().includes('ss3');

        allUnifiedSubjects.forEach((sub) => {
          // Find assessments for this student and subject using canonical subject matching
          const stScores = candidateScores.filter((sc) => {
            if (isScoreDeleted(sc.id)) return false;
            if (!isSS3Class && sc.assessmentType === 'SS3_MOCK') return false;
            if (sc.term && !String(sc.term).toLowerCase().startsWith('week') && normalizeTerm(sc.term) !== normalizeTerm(selectedTerm)) return false;

            const matchesSub = isSameAcademicSubject(
              { id: sub.id, code: sub.code, name: sub.name },
              { id: sc.subjectId, code: sc.subjectCode, name: sc.subjectName }
            );
            return matchesSub;
          });

          // Find local overrides with period check and fallback
          const findLoc = (strictPeriod: boolean) =>
            candidateLocals.find((l) => {
              if (isScoreDeleted(l.id || l.testId || l.examId)) return false;

              const matchesSub = isSameAcademicSubject(
                { id: sub.id, code: sub.code, name: sub.name },
                { id: l.subjectId, code: l.subjectCode, name: l.subjectName }
              );
              if (!matchesSub) return false;

              const termMatch = !l.term || !selectedTerm || normalizeTerm(l.term) === normalizeTerm(selectedTerm);
              const sessMatch = !l.session || !selectedSession || l.session.trim() === selectedSession.trim();
              if (!termMatch || !sessMatch) return false;

              if (strictPeriod && isSecondary) {
                return !l.examPeriod || l.examPeriod === effectiveExamPeriod;
              }
              return true;
            });

          const locMatch = findLoc(true) || findLoc(false);

          let test: number | null = null;
          let exam: number | null = null;
          let testId: number | null = null;
          let examId: number | null = null;
          let generalId: number | null = null;

          if (locMatch) {
            test = locMatch.testScore !== undefined && locMatch.testScore !== null && locMatch.testScore !== '' ? Number(locMatch.testScore) : null;
            exam = locMatch.examScore !== undefined && locMatch.examScore !== null && locMatch.examScore !== '' ? Number(locMatch.examScore) : null;
            testId = locMatch.testId || null;
            examId = locMatch.examId || null;
            if (test === null && exam === null && locMatch.totalScore !== undefined && locMatch.totalScore !== null) {
              const tot = Number(locMatch.totalScore);
              test = Math.round((tot * 40) / 100);
              exam = Math.round((tot * 60) / 100);
            }
          }

          if ((test === null || exam === null) && stScores.length > 0) {
            // Find CA / test score (over 40)
            let testRec = stScores.find((s) => {
              const title = (s.assessmentTitle || '').toLowerCase();
              const comm = (s.teacherComment || '').toLowerCase();
              const isCA =
                s.assessmentType === 'CA' ||
                s.assessmentType === 'Test' ||
                title.includes('ca') ||
                title.includes('test') ||
                Number(s.maxScore) === 40;
              if (!isCA) return false;

              if (isSecondary && effectiveExamPeriod === 'first-half') {
                return title.includes('first half') || title.includes('1st half') || title.includes('6th') || comm.includes('first-half');
              }
              return true;
            });

            // Fallback: If no period-specific CA record found, take any CA record
            if (!testRec) {
              testRec = stScores.find((s) => {
                const title = (s.assessmentTitle || '').toLowerCase();
                return (
                  s.assessmentType === 'CA' ||
                  s.assessmentType === 'Test' ||
                  title.includes('ca') ||
                  title.includes('test') ||
                  Number(s.maxScore) === 40
                );
              });
            }

            if (testRec && test === null) {
              test = Number(testRec.score);
              testId = testRec.id;
            }

            // Find main exam score (over 60)
            let examRec = stScores.find((s) => {
              const title = (s.assessmentTitle || '').toLowerCase();
              const comm = (s.teacherComment || '').toLowerCase();
              const isExam =
                s.assessmentType === 'Examination' ||
                title.includes('exam') ||
                Number(s.maxScore) === 60;
              if (!isExam) return false;

              if (isSecondary) {
                if (effectiveExamPeriod === 'first-half') {
                  return title.includes('first half') || title.includes('1st half') || title.includes('6th') || comm.includes('first-half');
                } else {
                  return title.includes('terminal') || comm.includes('terminal') || (!title.includes('first half') && !title.includes('1st half') && !title.includes('6th') && !comm.includes('first-half'));
                }
              }
              return true;
            });

            // Fallback: If no period-specific exam record found, take any exam record
            if (!examRec) {
              examRec = stScores.find((s) => {
                const title = (s.assessmentTitle || '').toLowerCase();
                return (
                  s.assessmentType === 'Examination' ||
                  title.includes('exam') ||
                  Number(s.maxScore) === 60
                );
              });
            }

            if (examRec && exam === null) {
              exam = Number(examRec.score);
              examId = examRec.id;
            }

            // Parse embedded json in teacherComment
            for (const sc of stScores) {
              if (sc.teacherComment) {
                try {
                  const comm = sc.teacherComment.trim();
                  if (comm.startsWith('{')) {
                    const parsed = JSON.parse(comm);
                    if (test === null && parsed.caScore !== undefined && parsed.caScore !== null && parsed.caScore !== '') {
                      test = Number(parsed.caScore);
                    }
                    if (exam === null && parsed.examScore !== undefined && parsed.examScore !== null && parsed.examScore !== '') {
                      exam = Number(parsed.examScore);
                    }
                  }
                } catch (_) {}
              }
            }

            // Check for SS3 Mock assessment or scaled mock record
            const mockRec = stScores.find((s) => s.assessmentType === 'SS3_MOCK' || (s.assessmentTitle || '').toLowerCase().includes('mock'));
            if (mockRec && (test === null || exam === null)) {
              generalId = mockRec.id;
              const mScore = Number(mockRec.score) || 0;
              test = Math.round((mScore * 40) / 100);
              exam = Math.round((mScore * 60) / 100);
            }

            // Fallback for single assessment record
            if (test === null && exam === null && stScores[0]) {
              generalId = stScores[0].id;
              const scVal = Number(stScores[0].score);
              const maxS = Number(stScores[0].maxScore) || 100;
              if (maxS === 40) {
                test = scVal;
              } else if (maxS === 60) {
                exam = scVal;
              } else {
                test = Math.round((scVal * 40) / 100);
                exam = Math.round((scVal * 60) / 100);
              }
            }
          }

          // Total is CA (max 40) + Exam (max 60) = 100
          let cellTotal: number | null = null;
          if (test !== null || exam !== null) {
            cellTotal = Math.min(100, (test || 0) + (exam || 0));
          }

          if (cellTotal !== null) {
            totalSum += cellTotal;
            countedSubjects++;
            currentStageScoresList.push({
              subjectId: sub.id,
              subjectName: sub.name,
              subjectCode: sub.code,
              totalScore: cellTotal,
              units: 2,
            });
          }

          const gradeStr = cellTotal !== null ? calculateSubjectGrade(cellTotal) : '-';

          cellMap[sub.id] = {
            subjectId: sub.id,
            subjectName: sub.name,
            testScore: test,
            examScore: exam,
            totalScore: cellTotal,
            grade: gradeStr,
            testId,
            examId,
            generalId,
          };
        });

        const avg = countedSubjects > 0 ? Math.round((totalSum / countedSubjects) * 10) / 10 : 0;

        const cumulativeCgpaRes = computeCumulativeCgpaForStudent({
          studentDbId: cleanDbId,
          studentIdNumber: cleanStId,
          currentStage,
          currentStageScores: currentStageScoresList,
          allLocalScores: localScores,
          allServerScores: allSessionServerScores.length > 0 ? allSessionServerScores : serverScores,
          targetSession: selectedSession,
          deletedIds,
        });

        const cgpa: number | undefined = cumulativeCgpaRes.cgpa;
        let standing = cumulativeCgpaRes.standing;
        const gradeBadge = cumulativeCgpaRes.gradeBadge;
        const totalUnits = cumulativeCgpaRes.totalUnits;
        const totalQualityPoints = cumulativeCgpaRes.totalQualityPoints;
        const cgpaScopeLabel: string | undefined = cumulativeCgpaRes.scopeLabel;

        if (!isSenior) {
          const juniorSummary = calculateJuniorAverage(currentStageScoresList);
          standing = juniorSummary.standing;
        }

        return {
          student: st,
          subjectCells: cellMap,
          totalMarksSum: totalSum,
          enteredSubjectsCount: countedSubjects,
          averageScore: avg,
          cgpa,
          previousGpa: cumulativeCgpaRes.previousGpa,
          firstHalfGpa: cumulativeCgpaRes.firstHalfGpa,
          terminalGpa: cumulativeCgpaRes.terminalGpa,
          currentPeriodGpa: cumulativeCgpaRes.currentPeriodGpa,
          firstHalfPercentage: cumulativeCgpaRes.firstHalfPercentage,
          terminalPercentage: cumulativeCgpaRes.terminalPercentage,
          cumulativePercentage: cumulativeCgpaRes.cumulativePercentage,
          standing,
          gradeBadge,
          totalUnits,
          totalQualityPoints,
          cgpaScopeLabel,
          attendance: studentAttendance,
        };
      });

      // Rank rows: Senior secondary ranks by CGPA then total marks, Junior ranks by average percentage
      if (isSenior) {
        rows.sort((a, b) => (b.cgpa || 0) - (a.cgpa || 0) || b.totalMarksSum - a.totalMarksSum);
      } else {
        rows.sort((a, b) => b.totalMarksSum - a.totalMarksSum);
      }

      rows.forEach((r, idx) => {
        r.rank = r.enteredSubjectsCount > 0 ? idx + 1 : undefined;
      });

      setBroadsheetRows(rows);
      if (pendingPrintPeriodRef.current === effectiveExamPeriod) {
        pendingPrintPeriodRef.current = null;
        setTimeout(() => {
          window.print();
        }, 180);
      }
    } catch (err: any) {
      console.error('Failed to load broadsheet:', err);
      setStatusMsg({ type: 'error', text: err.message || 'Failed to fetch broadsheet data' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();

    const handleScoresChanged = () => {
      loadData();
    };

    window.addEventListener('fis:scores-updated', handleScoresChanged);
    window.addEventListener('fis:broadsheet-scores-updated', handleScoresChanged);
    window.addEventListener('fis:attendance-updated', handleScoresChanged);
    window.addEventListener('storage', handleScoresChanged);
    return () => {
      window.removeEventListener('fis:scores-updated', handleScoresChanged);
      window.removeEventListener('fis:broadsheet-scores-updated', handleScoresChanged);
      window.removeEventListener('fis:attendance-updated', handleScoresChanged);
      window.removeEventListener('storage', handleScoresChanged);
    };
  }, [selectedClass, selectedTerm, selectedSession, examPeriod]);

  // Load & sync School Resumption Date (Terminal Result Card)
  useEffect(() => {
    const sess = selectedSession || '2026/2027';
    const term = selectedTerm || 'First Term';
    const key = `${sess}__${term}`.toLowerCase();

    const loadResumption = async () => {
      try {
        const raw = localStorage.getItem('fis_resumption_dates_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed[key] !== undefined) {
            setResumptionDate(parsed[key]);
            setResumptionDraft(parsed[key]);
          } else {
            setResumptionDate('');
            setResumptionDraft('');
          }
        }
      } catch (_) {}

      if (authToken) {
        try {
          const res = await fetch(
            `/api/school-settings/resumption?session=${encodeURIComponent(sess)}&term=${encodeURIComponent(term)}`,
            { headers: { Authorization: `Bearer ${authToken}` } }
          );
          if (res.ok) {
            const data = await res.json();
            if (typeof data.resumptionDate === 'string' && data.resumptionDate.trim() !== '') {
              setResumptionDate(data.resumptionDate);
              setResumptionDraft(data.resumptionDate);
              try {
                const raw = localStorage.getItem('fis_resumption_dates_v1');
                const map = raw ? JSON.parse(raw) : {};
                map[key] = data.resumptionDate;
                localStorage.setItem('fis_resumption_dates_v1', JSON.stringify(map));
              } catch (_) {}
            }
          }
        } catch (_) {}
      }
    };

    loadResumption();

    const handleResumptionEvent = () => loadResumption();
    window.addEventListener('fis:resumption-updated', handleResumptionEvent);
    return () => window.removeEventListener('fis:resumption-updated', handleResumptionEvent);
  }, [selectedSession, selectedTerm, authToken]);

  const handleSaveResumptionDate = async () => {
    const sess = selectedSession || '2026/2027';
    const term = selectedTerm || 'First Term';
    const key = `${sess}__${term}`.toLowerCase();
    const cleaned = resumptionDraft.trim();
    setSavingResumptionDate(true);
    try {
      setResumptionDate(cleaned);
      try {
        const raw = localStorage.getItem('fis_resumption_dates_v1');
        const map = raw ? JSON.parse(raw) : {};
        map[key] = cleaned;
        localStorage.setItem('fis_resumption_dates_v1', JSON.stringify(map));
      } catch (_) {}

      await fetch('/api/school-settings/resumption', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ session: sess, term, resumptionDate: cleaned }),
      });

      window.dispatchEvent(new CustomEvent('fis:resumption-updated'));
      setEditingResumptionDate(false);
    } catch (_) {
      setEditingResumptionDate(false);
    } finally {
      setSavingResumptionDate(false);
    }
  };

  // Handle click on score cell to open inline editor
  const handleOpenEditCell = (student: Student, subject: Subject, cell?: SubjectScoreCell) => {
    setActiveCell({
      student,
      subject,
      currentTest: cell?.testScore !== null && cell?.testScore !== undefined ? String(cell.testScore) : '',
      currentExam: cell?.examScore !== null && cell?.examScore !== undefined ? String(cell.examScore) : '',
      currentTotal: cell?.totalScore !== null && cell?.totalScore !== undefined ? String(cell.totalScore) : '',
      testId: cell?.testId,
      examId: cell?.examId,
      generalId: cell?.generalId,
    });

    setInputTestScore(cell?.testScore !== null && cell?.testScore !== undefined ? String(cell.testScore) : '');
    setInputExamScore(cell?.examScore !== null && cell?.examScore !== undefined ? String(cell.examScore) : '');
    setEditModalOpen(true);
  };

  // Save updated subject scores
  const handleSaveCellScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCell) return;

    setInputSaving(true);
    setStatusMsg(null);

    const testVal = inputTestScore.trim() !== '' ? Math.min(Math.max(0, Number(inputTestScore)), 40) : null;
    const examVal = inputExamScore.trim() !== '' ? Math.min(Math.max(0, Number(inputExamScore)), 60) : null;

    let computedTotal: number | null = null;
    if (testVal !== null || examVal !== null) {
      computedTotal = (testVal || 0) + (examVal || 0);
    } else {
      // Both fields cleared -> delete score
      await handleDeleteCellScore();
      return;
    }

    const periodLabel = effectiveExamPeriod === 'first-half' ? '1st Half (6th Week)' : 'Terminal';

    try {
      // Delete previous CA if now cleared
      if (testVal === null && activeCell.testId) {
        await fetch(`/api/scores/${activeCell.testId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` },
        }).catch(() => {});
      }
      // Delete previous Exam if now cleared
      if (examVal === null && activeCell.examId) {
        await fetch(`/api/scores/${activeCell.examId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` },
        }).catch(() => {});
      }

      // 1. Post/Update Test/CA component (over 40) to backend
      if (testVal !== null) {
        const caPayload = {
          studentId: activeCell.student.id,
          studentNumber: activeCell.student.studentId,
          firstName: activeCell.student.firstName,
          surname: activeCell.student.surname,
          currentClass: activeCell.student.currentClass || selectedClass,
          subjectId: activeCell.subject.id,
          assessmentType: 'CA',
          assessmentTitle: `${periodLabel} Continuous Assessment Test`,
          score: testVal,
          maxScore: 40,
          session: selectedSession,
          term: selectedTerm,
          examPeriod: effectiveExamPeriod,
          teacherComment: `[Period: ${effectiveExamPeriod}] Recorded via Broadsheet for ${activeCell.subject.name}`,
        };

        if (activeCell.testId && !isNaN(Number(activeCell.testId))) {
          await fetch(`/api/scores/${activeCell.testId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
            body: JSON.stringify(caPayload),
          });
        } else {
          const caRes = await fetch('/api/scores', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
            body: JSON.stringify(caPayload),
          });
          if (caRes.ok) {
            try {
              const caJson = await caRes.json();
              if (caJson?.assessment?.id) {
                activeCell.testId = caJson.assessment.id;
              }
            } catch (_) {}
          }
        }

        // Direct Supabase cloud persistence safeguard (delete only same examPeriod rows before insert)
        try {
          let targetStDbId = activeCell.student.id;
          if (isNaN(Number(targetStDbId)) || Number(targetStDbId) > 2147483647) {
            const { data: stFound } = await supabase
              .from('students')
              .select('id')
              .eq('student_id', activeCell.student.studentId)
              .limit(1);
            if (stFound && stFound[0]?.id) targetStDbId = stFound[0].id;
          }

          if (targetStDbId && !isNaN(Number(targetStDbId))) {
            const { data: existingRows } = await supabase
              .from('assessments')
              .select('id, assessment_title, teacher_comment')
              .eq('student_id', Number(targetStDbId))
              .eq('subject_id', Number(activeCell.subject.id))
              .eq('session', selectedSession)
              .ilike('term', `%${selectedTerm}%`)
              .eq('assessment_type', 'CA');

            if (Array.isArray(existingRows) && existingRows.length > 0) {
              const samePeriodIds = existingRows
                .filter((r: any) => detectAssessmentExamPeriod({ assessmentTitle: r.assessment_title, teacherComment: r.teacher_comment }) === effectiveExamPeriod)
                .map((r: any) => r.id)
                .filter(Boolean);
              if (samePeriodIds.length > 0) {
                await supabase.from('assessments').delete().in('id', samePeriodIds);
              }
            }

            await supabase.from('assessments').insert({
              student_id: Number(targetStDbId),
              subject_id: Number(activeCell.subject.id),
              assessment_type: 'CA',
              assessment_title: `${periodLabel} Continuous Assessment Test`,
              score: String(testVal),
              max_score: '40',
              percentage: String(Math.round((testVal / 40) * 100)),
              grade: calculateSubjectGrade(computedTotal || testVal),
              session: selectedSession,
              term: selectedTerm,
              teacher_comment: `[Period: ${effectiveExamPeriod}] Recorded via Broadsheet for ${activeCell.subject.name}`,
            });
          }
        } catch (_) {}
      }

      // 2. Post/Update Main Exam component (over 60) to backend
      if (examVal !== null) {
        const examPayload = {
          studentId: activeCell.student.id,
          studentNumber: activeCell.student.studentId,
          firstName: activeCell.student.firstName,
          surname: activeCell.student.surname,
          currentClass: activeCell.student.currentClass || selectedClass,
          subjectId: activeCell.subject.id,
          assessmentType: 'Examination',
          assessmentTitle: `${periodLabel} Main Examination`,
          score: examVal,
          maxScore: 60,
          session: selectedSession,
          term: selectedTerm,
          examPeriod: effectiveExamPeriod,
          teacherComment: `[Period: ${effectiveExamPeriod}] Recorded via Broadsheet for ${activeCell.subject.name}`,
        };

        if (activeCell.examId && !isNaN(Number(activeCell.examId))) {
          await fetch(`/api/scores/${activeCell.examId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
            body: JSON.stringify(examPayload),
          });
        } else {
          const examRes = await fetch('/api/scores', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
            body: JSON.stringify(examPayload),
          });
          if (examRes.ok) {
            try {
              const examJson = await examRes.json();
              if (examJson?.assessment?.id) {
                activeCell.examId = examJson.assessment.id;
              }
            } catch (_) {}
          }
        }

        // Direct Supabase cloud persistence safeguard (delete only same examPeriod rows before insert)
        try {
          let targetStDbId = activeCell.student.id;
          if (isNaN(Number(targetStDbId)) || Number(targetStDbId) > 2147483647) {
            const { data: stFound } = await supabase
              .from('students')
              .select('id')
              .eq('student_id', activeCell.student.studentId)
              .limit(1);
            if (stFound && stFound[0]?.id) targetStDbId = stFound[0].id;
          }

          if (targetStDbId && !isNaN(Number(targetStDbId))) {
            const { data: existingRows } = await supabase
              .from('assessments')
              .select('id, assessment_title, teacher_comment')
              .eq('student_id', Number(targetStDbId))
              .eq('subject_id', Number(activeCell.subject.id))
              .eq('session', selectedSession)
              .ilike('term', `%${selectedTerm}%`)
              .eq('assessment_type', 'Examination');

            if (Array.isArray(existingRows) && existingRows.length > 0) {
              const samePeriodIds = existingRows
                .filter((r: any) => detectAssessmentExamPeriod({ assessmentTitle: r.assessment_title, teacherComment: r.teacher_comment }) === effectiveExamPeriod)
                .map((r: any) => r.id)
                .filter(Boolean);
              if (samePeriodIds.length > 0) {
                await supabase.from('assessments').delete().in('id', samePeriodIds);
              }
            }

            await supabase.from('assessments').insert({
              student_id: Number(targetStDbId),
              subject_id: Number(activeCell.subject.id),
              assessment_type: 'Examination',
              assessment_title: `${periodLabel} Main Examination`,
              score: String(examVal),
              max_score: '60',
              percentage: String(Math.round((examVal / 60) * 100)),
              grade: calculateSubjectGrade(computedTotal || examVal),
              session: selectedSession,
              term: selectedTerm,
              teacher_comment: `[Period: ${effectiveExamPeriod}] Recorded via Broadsheet for ${activeCell.subject.name}`,
            });
          }
        } catch (_) {}
      }

      // 3. Persist locally to cache so scores remain preserved across sessions and input times
      try {
        const cached = localStorage.getItem('fis_broadsheet_scores_v2');
        const list = cached ? JSON.parse(cached) : [];
        const filtered = list.filter(
          (l: any) =>
            !(
              (l.studentId === activeCell.student.id || l.studentNumber === activeCell.student.studentId) &&
              Number(l.subjectId) === activeCell.subject.id &&
              l.term === selectedTerm &&
              l.session === selectedSession &&
              (l.examPeriod || 'terminal') === effectiveExamPeriod
            )
        );

        filtered.push({
          studentId: activeCell.student.id,
          studentNumber: activeCell.student.studentId,
          subjectId: activeCell.subject.id,
          subjectName: activeCell.subject.name,
          testScore: testVal,
          examScore: examVal,
          totalScore: computedTotal,
          term: selectedTerm,
          session: selectedSession,
          examPeriod: effectiveExamPeriod,
        });

        localStorage.setItem('fis_broadsheet_scores_v2', JSON.stringify(filtered));
      } catch (_) {}

      // 4. Update memory table state and recalculate student average/CGPA automatically
      setBroadsheetRows((prev) => {
        const next = prev.map((row) => {
          if (row.student.id !== activeCell.student.id) return row;

          const updatedCells = { ...row.subjectCells };
          const gradeStr = computedTotal !== null ? calculateSubjectGrade(computedTotal) : '-';

          updatedCells[activeCell.subject.id] = {
            subjectId: activeCell.subject.id,
            subjectName: activeCell.subject.name,
            testScore: testVal,
            examScore: examVal,
            totalScore: computedTotal,
            grade: gradeStr,
            testId: activeCell.testId,
            examId: activeCell.examId,
            generalId: activeCell.generalId,
          };

          // Recompute sum, average and CGPA for this student
          let sum = 0;
          let count = 0;
          const currentStageScoresList: Array<{ subjectId: number | string; subjectName?: string; subjectCode?: string; totalScore: number; units: number }> = [];

          Object.values(updatedCells).forEach((c) => {
            if (c.totalScore !== null && c.totalScore !== undefined) {
              sum += c.totalScore;
              count++;
              currentStageScoresList.push({
                subjectId: c.subjectId,
                subjectName: c.subjectName,
                totalScore: c.totalScore,
                units: 2,
              });
            }
          });

          const newAvg = count > 0 ? Math.round((sum / count) * 10) / 10 : 0;

          const currentStage = getExamStageOrder(selectedTerm, effectiveExamPeriod);
          let localCache: any[] = [];
          try {
            const raw = localStorage.getItem('fis_broadsheet_scores_v2');
            if (raw) localCache = JSON.parse(raw);
          } catch (_) {}

          const cumulativeCgpaRes = computeCumulativeCgpaForStudent({
            studentDbId: activeCell.student.id,
            studentIdNumber: activeCell.student.studentId,
            currentStage,
            currentStageScores: currentStageScoresList,
            allLocalScores: localCache,
            targetSession: selectedSession,
          });

          const cgpa: number | undefined = cumulativeCgpaRes.cgpa;
          let standing = cumulativeCgpaRes.standing;
          const gradeBadge = cumulativeCgpaRes.gradeBadge;
          const totalUnits = cumulativeCgpaRes.totalUnits;
          const totalQualityPoints = cumulativeCgpaRes.totalQualityPoints;
          const cgpaScopeLabel: string | undefined = cumulativeCgpaRes.scopeLabel;

          if (!isSenior) {
            const juniorSummary = calculateJuniorAverage(currentStageScoresList);
            standing = juniorSummary.standing;
          }

          return {
            ...row,
            subjectCells: updatedCells,
            totalMarksSum: sum,
            enteredSubjectsCount: count,
            averageScore: newAvg,
            cgpa,
            previousGpa: cumulativeCgpaRes.previousGpa,
            firstHalfGpa: cumulativeCgpaRes.firstHalfGpa,
            terminalGpa: cumulativeCgpaRes.terminalGpa,
            currentPeriodGpa: cumulativeCgpaRes.currentPeriodGpa,
            firstHalfPercentage: cumulativeCgpaRes.firstHalfPercentage,
            terminalPercentage: cumulativeCgpaRes.terminalPercentage,
            cumulativePercentage: cumulativeCgpaRes.cumulativePercentage,
            formulaBreakdown: cumulativeCgpaRes.formulaBreakdown,
            standing,
            gradeBadge,
            totalUnits,
            totalQualityPoints,
            cgpaScopeLabel,
          };
        });

        // Re-rank students
        if (isSenior) {
          next.sort((a, b) => (b.cgpa || 0) - (a.cgpa || 0) || b.totalMarksSum - a.totalMarksSum);
        } else {
          next.sort((a, b) => b.totalMarksSum - a.totalMarksSum);
        }
        next.forEach((r, idx) => {
          r.rank = r.enteredSubjectsCount > 0 ? idx + 1 : undefined;
        });

        return next;
      });

      // Dispatch global events so student dashboard & profiles live-reload
      window.dispatchEvent(
        new CustomEvent('fis:scores-updated', {
          detail: {
            studentId: activeCell.student.id,
            studentNumber: activeCell.student.studentId,
            subjectId: activeCell.subject.id,
          },
        })
      );
      window.dispatchEvent(new CustomEvent('fis:broadsheet-scores-updated'));

      setStatusMsg({
        type: 'success',
        text: `Score saved for ${activeCell.student.firstName} ${activeCell.student.surname} in ${activeCell.subject.name} (CA: ${testVal !== null ? testVal : '-'} (40), Exam: ${examVal !== null ? examVal : '-'} (60), Total: ${computedTotal} (100)). ${isSenior ? 'Senior CGPA' : 'Class Average'} recalculated automatically!`,
      });

      setEditModalOpen(false);
      setActiveCell(null);
    } catch (err: any) {
      console.error('Error saving score:', err);
      setStatusMsg({ type: 'error', text: err.message || 'Failed to save score' });
    } finally {
      setInputSaving(false);
    }
  };

  // Delete / clear a score cell
  const handleDeleteCellScore = async () => {
    if (!activeCell) return;
    if (!window.confirm(`Clear ${effectiveExamPeriod === 'first-half' ? 'First Half' : 'Terminal'} scores for ${activeCell.student.firstName} in ${activeCell.subject.name}?`)) return;

    setInputSaving(true);
    try {
      const isFaculty = user && user.role !== 'student' && user.role !== 'bursar';
      const authToken =
        (isFaculty && token)
          ? token
          : (token && !token.includes('student') && !token.includes('bursar'))
          ? token
          : (typeof sessionStorage !== 'undefined' &&
             sessionStorage.getItem('sqams_token') &&
             !sessionStorage.getItem('sqams_token')?.includes('student') &&
             !sessionStorage.getItem('sqams_token')?.includes('bursar')
              ? sessionStorage.getItem('sqams_token')
              : null) || 'local-teacher-auth:teacher@school.edu';

      if (activeCell.testId) {
        await fetch(`/api/scores/${activeCell.testId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` },
        }).catch(() => {});
      }
      if (activeCell.examId) {
        await fetch(`/api/scores/${activeCell.examId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` },
        }).catch(() => {});
      }
      if (activeCell.generalId) {
        await fetch(`/api/scores/${activeCell.generalId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` },
        }).catch(() => {});
      }

      // Record deleted IDs in fis_deleted_score_ids_v1 so the deleted score never returns
      try {
        const deletedRaw = localStorage.getItem('fis_deleted_score_ids_v1');
        const deletedIds = new Set<string>(deletedRaw ? JSON.parse(deletedRaw) : []);
        if (activeCell.testId) deletedIds.add(String(activeCell.testId));
        if (activeCell.examId) deletedIds.add(String(activeCell.examId));
        if (activeCell.generalId) deletedIds.add(String(activeCell.generalId));
        localStorage.setItem('fis_deleted_score_ids_v1', JSON.stringify([...deletedIds]));
      } catch (_) {}

      // Remove from localStorage broadsheet cache for this period only
      try {
        const cached = localStorage.getItem('fis_broadsheet_scores_v2');
        if (cached) {
          const list = JSON.parse(cached);
          const filtered = list.filter(
            (l: any) =>
              !(
                (String(l.studentId) === String(activeCell.student.id) || l.studentNumber === activeCell.student.studentId) &&
                Number(l.subjectId) === activeCell.subject.id &&
                l.term === selectedTerm &&
                l.session === selectedSession &&
                (l.examPeriod || 'terminal') === effectiveExamPeriod
              )
          );
          localStorage.setItem('fis_broadsheet_scores_v2', JSON.stringify(filtered));
        }
      } catch (_) {}

      // Update in state
      setBroadsheetRows((prev) => {
        const next = prev.map((row) => {
          if (row.student.id !== activeCell.student.id) return row;
          const updatedCells = { ...row.subjectCells };
          delete updatedCells[activeCell.subject.id];

          let sum = 0;
          let count = 0;
          const currentStageScoresList: Array<{ subjectId: number | string; subjectName?: string; subjectCode?: string; totalScore: number; units: number }> = [];

          Object.values(updatedCells).forEach((c) => {
            if (c.totalScore !== null && c.totalScore !== undefined) {
              sum += c.totalScore;
              count++;
              currentStageScoresList.push({
                subjectId: c.subjectId,
                subjectName: c.subjectName,
                totalScore: c.totalScore,
                units: 2,
              });
            }
          });

          const newAvg = count > 0 ? Math.round((sum / count) * 10) / 10 : 0;

          const currentStage = getExamStageOrder(selectedTerm, effectiveExamPeriod);
          let localCache: any[] = [];
          try {
            const raw = localStorage.getItem('fis_broadsheet_scores_v2');
            if (raw) localCache = JSON.parse(raw);
          } catch (_) {}

          const cumulativeCgpaRes = computeCumulativeCgpaForStudent({
            studentDbId: activeCell.student.id,
            studentIdNumber: activeCell.student.studentId,
            currentStage,
            currentStageScores: currentStageScoresList,
            allLocalScores: localCache,
            targetSession: selectedSession,
          });

          const cgpa: number | undefined = cumulativeCgpaRes.cgpa;
          let standing = cumulativeCgpaRes.standing;
          const gradeBadge = cumulativeCgpaRes.gradeBadge;
          const totalUnits = cumulativeCgpaRes.totalUnits;
          const totalQualityPoints = cumulativeCgpaRes.totalQualityPoints;
          const cgpaScopeLabel: string | undefined = cumulativeCgpaRes.scopeLabel;

          if (!isSenior) {
            const juniorSummary = calculateJuniorAverage(currentStageScoresList);
            standing = juniorSummary.standing;
          }

          return {
            ...row,
            subjectCells: updatedCells,
            totalMarksSum: sum,
            enteredSubjectsCount: count,
            averageScore: newAvg,
            cgpa,
            previousGpa: cumulativeCgpaRes.previousGpa,
            firstHalfGpa: cumulativeCgpaRes.firstHalfGpa,
            terminalGpa: cumulativeCgpaRes.terminalGpa,
            currentPeriodGpa: cumulativeCgpaRes.currentPeriodGpa,
            firstHalfPercentage: cumulativeCgpaRes.firstHalfPercentage,
            terminalPercentage: cumulativeCgpaRes.terminalPercentage,
            cumulativePercentage: cumulativeCgpaRes.cumulativePercentage,
            formulaBreakdown: cumulativeCgpaRes.formulaBreakdown,
            standing,
            gradeBadge,
            totalUnits,
            totalQualityPoints,
            cgpaScopeLabel,
          };
        });

        if (isSenior) {
          next.sort((a, b) => (b.cgpa || 0) - (a.cgpa || 0) || b.totalMarksSum - a.totalMarksSum);
        } else {
          next.sort((a, b) => b.totalMarksSum - a.totalMarksSum);
        }
        next.forEach((r, idx) => {
          r.rank = r.enteredSubjectsCount > 0 ? idx + 1 : undefined;
        });

        return next;
      });

      window.dispatchEvent(new CustomEvent('fis:scores-updated'));
      window.dispatchEvent(new CustomEvent('fis:broadsheet-scores-updated'));

      setStatusMsg({
        type: 'success',
        text: `Score record permanently cleared for ${activeCell.student.firstName} in ${activeCell.subject.name}. Recalculation complete.`,
      });
      setEditModalOpen(false);
      setActiveCell(null);
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message || 'Failed to clear score' });
    } finally {
      setInputSaving(false);
    }
  };

  // Delete all broadsheet scores for a student in this class & term
  const handleDeleteStudentScores = async (student: Student) => {
    if (
      !window.confirm(
        `Are you sure you want to delete and clear ALL score records for ${student.firstName} ${student.surname} (${student.studentId}) in ${selectedClass} - ${selectedTerm} (${selectedSession})?`
      )
    )
      return;

    setLoading(true);
    try {
      const isFaculty = user && user.role !== 'student' && user.role !== 'bursar';
      const authToken = (isFaculty && token) ? token : 'local-teacher-auth:teacher@school.edu';

      // 1. Send delete request to backend
      await fetch(
        `/api/scores?studentId=${encodeURIComponent(String(student.id))}&term=${encodeURIComponent(selectedTerm)}&session=${encodeURIComponent(selectedSession)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` },
        }
      ).catch(() => {});

      // 2. Add to deleted IDs set in localStorage
      try {
        const deletedRaw = localStorage.getItem('fis_deleted_score_ids_v1');
        const deletedIds = new Set<string>(deletedRaw ? JSON.parse(deletedRaw) : []);
        availableSubjects.forEach((sub) => {
          deletedIds.add(`key_${student.id}_${sub.id}`);
          deletedIds.add(`key_${student.studentId}_${sub.id}`);
        });
        localStorage.setItem('fis_deleted_score_ids_v1', JSON.stringify([...deletedIds]));
      } catch (_) {}

      // 3. Remove student from broadsheet cached scores
      try {
        const cached = localStorage.getItem('fis_broadsheet_scores_v2');
        if (cached) {
          const list = JSON.parse(cached);
          const filtered = list.filter(
            (l: any) =>
              !(
                (String(l.studentId) === String(student.id) || l.studentNumber === student.studentId) &&
                l.term === selectedTerm &&
                l.session === selectedSession
              )
          );
          localStorage.setItem('fis_broadsheet_scores_v2', JSON.stringify(filtered));
        }
      } catch (_) {}

      // 4. Reset student row scores in state
      setBroadsheetRows((prev) =>
        prev.map((row) => {
          if (row.student.id !== student.id) return row;
          return {
            ...row,
            subjectCells: {},
            totalMarksSum: 0,
            enteredSubjectsCount: 0,
            averageScore: 0,
            cgpa: undefined,
            standing: 'No Scores Recorded',
            gradeBadge: 'N/A',
            totalUnits: 0,
            totalQualityPoints: 0,
            rank: undefined,
          };
        })
      );

      window.dispatchEvent(new CustomEvent('fis:scores-updated'));
      window.dispatchEvent(new CustomEvent('fis:broadsheet-scores-updated'));

      setStatusMsg({
        type: 'success',
        text: `All scores cleared for ${student.firstName} ${student.surname} in ${selectedClass} (${selectedTerm}). Ledger updated!`,
      });
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message || 'Failed to clear student scores' });
    } finally {
      setLoading(false);
    }
  };

  // Remove a student row from broadsheet view
  const handleRemoveStudentFromBroadsheet = (student: Student) => {
    if (
      !window.confirm(
        `Remove ${student.firstName} ${student.surname} (${student.studentId}) from this ${selectedClass} broadsheet display?`
      )
    )
      return;

    setBroadsheetRows((prev) =>
      prev.filter((r) => r.student.id !== student.id && r.student.studentId !== student.studentId)
    );
    setStatusMsg({
      type: 'success',
      text: `${student.firstName} ${student.surname} removed from ${selectedClass} broadsheet ledger.`,
    });
  };

  // Delete an entire subject from broadsheet
  const handleDeleteSubject = async () => {
    if (!subjectToEdit) return;
    if (
      !window.confirm(
        `Are you sure you want to remove the subject "${subjectToEdit.name}" from the class broadsheet? Existing scores for this subject will be hidden.`
      )
    )
      return;

    setSavingSubjectEdit(true);
    try {
      await fetch(`/api/subjects/${subjectToEdit.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});

      setAvailableSubjects((prev) => prev.filter((s) => s.id !== subjectToEdit.id));
      setStatusMsg({
        type: 'success',
        text: `Subject "${subjectToEdit.name}" removed from broadsheet.`,
      });
      setEditSubjectModalOpen(false);
      setSubjectToEdit(null);
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message || 'Failed to remove subject' });
    } finally {
      setSavingSubjectEdit(false);
    }
  };

  // Bulk set class school days
  const handleSaveClassSchoolDays = async (e: React.FormEvent) => {
    e.preventDefault();
    const daysNum = Math.max(1, Number(inputClassSchoolDays) || 115);
    setSavingClassDays(true);

    try {
      const rawAtt = localStorage.getItem('fis_student_attendance_v1') || '{}';
      const attMap = JSON.parse(rawAtt);
      const nowIso = new Date().toISOString();

      await Promise.all(
        broadsheetRows.map(async (row) => {
          const currentPresent = Math.min(daysNum, row.attendance.timesPresent || 0);
          const absent = Math.max(0, daysNum - currentPresent);
          const rate = daysNum > 0 ? Math.round((currentPresent / daysNum) * 1000) / 10 : 0;
          const newAtt = {
            timesOpened: daysNum,
            timesPresent: currentPresent,
            timesAbsent: absent,
            rate,
            session: selectedSession,
            term: selectedTerm,
            updatedAt: nowIso,
            isDefault: false,
          };

          const k1 = String(row.student.studentId || '').toUpperCase().trim();
          const k2 = String(row.student.id || '').trim();
          if (k1) attMap[k1] = newAtt;
          if (k2) attMap[k2] = newAtt;

          try {
            const targetId = row.student.studentId || row.student.id;
            await fetch(`/api/students/${encodeURIComponent(String(targetId))}/attendance`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${authToken}`,
              },
              body: JSON.stringify({
                timesOpened: daysNum,
                timesPresent: currentPresent,
                session: selectedSession,
                term: selectedTerm,
                studentNumber: row.student.studentId,
              }),
            });
          } catch (_) {}
        })
      );

      localStorage.setItem('fis_student_attendance_v1', JSON.stringify(attMap));

      setBroadsheetRows((prev) =>
        prev.map((r) => {
          const currentPresent = Math.min(daysNum, r.attendance.timesPresent || 0);
          const absent = Math.max(0, daysNum - currentPresent);
          const rate = daysNum > 0 ? Math.round((currentPresent / daysNum) * 1000) / 10 : 0;
          return {
            ...r,
            attendance: {
              ...r.attendance,
              timesOpened: daysNum,
              timesPresent: currentPresent,
              timesAbsent: absent,
              rate,
              updatedAt: nowIso,
              isDefault: false,
            },
          };
        })
      );

      if (selectedSingleStudentCard) {
        setSelectedSingleStudentCard((prev) => {
          if (!prev) return null;
          const currentPresent = Math.min(daysNum, prev.attendance.timesPresent || 0);
          const absent = Math.max(0, daysNum - currentPresent);
          const rate = daysNum > 0 ? Math.round((currentPresent / daysNum) * 1000) / 10 : 0;
          return {
            ...prev,
            attendance: {
              ...prev.attendance,
              timesOpened: daysNum,
              timesPresent: currentPresent,
              timesAbsent: absent,
              rate,
              updatedAt: nowIso,
              isDefault: false,
            },
          };
        });
      }

      window.dispatchEvent(new CustomEvent('fis:attendance-updated'));
      window.dispatchEvent(new CustomEvent('fis:scores-updated'));

      setStatusMsg({
        type: 'success',
        text: `Official class school days set to ${daysNum} days for all ${broadsheetRows.length} scholars in ${selectedClass}. Absences automatically generated and reflected on student portals!`,
      });
      setBulkDaysModalOpen(false);
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message || 'Failed to update class school days' });
    } finally {
      setSavingClassDays(false);
    }
  };

  // Open attendance input modal for teacher
  const handleOpenAttendanceModal = (student: Student, currentAtt?: any) => {
    setAttendanceStudent(student);
    const opened = currentAtt?.timesOpened || 115;
    const present = currentAtt?.timesPresent || 110;
    setInputTimesOpened(String(opened));
    setInputTimesPresent(String(present));
    setAttendanceModalOpen(true);
  };

  // Save student attendance from broadsheet
  const handleSaveAttendance = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!attendanceStudent) return;

    setSavingAttendance(true);
    try {
      const opened = Math.max(0, Number(inputTimesOpened) || 0);
      const present = Math.min(opened, Math.max(0, Number(inputTimesPresent) || 0));
      const absent = Math.max(0, opened - present);
      const rate = opened > 0 ? Math.round((present / opened) * 1000) / 10 : 0;
      const nowIso = new Date().toISOString();

      const newAtt = {
        timesOpened: opened,
        timesPresent: present,
        timesAbsent: absent,
        rate,
        session: selectedSession,
        term: selectedTerm,
        updatedAt: nowIso,
        isDefault: false,
      };

      // 1. Update localStorage
      try {
        const rawAtt = localStorage.getItem('fis_student_attendance_v1') || '{}';
        const attMap = JSON.parse(rawAtt);
        const k1 = String(attendanceStudent.studentId || '').toUpperCase().trim();
        const k2 = String(attendanceStudent.id || '').trim();
        if (k1) attMap[k1] = newAtt;
        if (k2) attMap[k2] = newAtt;
        localStorage.setItem('fis_student_attendance_v1', JSON.stringify(attMap));
      } catch (_) {}

      // 2. Post to backend
      try {
        const targetId = attendanceStudent.studentId || attendanceStudent.id;
        await fetch(`/api/students/${encodeURIComponent(String(targetId))}/attendance`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            timesOpened: opened,
            timesPresent: present,
            session: selectedSession,
            term: selectedTerm,
            studentNumber: attendanceStudent.studentId,
          }),
        });
      } catch (_) {}

      // 3. Update broadsheet rows & selected single card in state
      setBroadsheetRows((prev) =>
        prev.map((r) =>
          r.student.id === attendanceStudent.id ? { ...r, attendance: newAtt } : r
        )
      );
      if (selectedSingleStudentCard && selectedSingleStudentCard.student.id === attendanceStudent.id) {
        setSelectedSingleStudentCard((prev) => (prev ? { ...prev, attendance: newAtt } : null));
      }

      // 4. Dispatch global events
      window.dispatchEvent(new CustomEvent('fis:attendance-updated'));
      window.dispatchEvent(new CustomEvent('fis:scores-updated'));

      setStatusMsg({
        type: 'success',
        text: `Attendance saved for ${formatStudentFullName(attendanceStudent)}: ${present}/${opened} days (${rate}%). Reflected on broadsheet and student dashboard!`,
      });

      setAttendanceModalOpen(false);
      setAttendanceStudent(null);
    } catch (err: any) {
      console.warn('Attendance save err:', err);
      setStatusMsg({ type: 'error', text: err.message || 'Failed to update attendance' });
    } finally {
      setSavingAttendance(false);
    }
  };

  // Add a new subject to broadsheet
  const handleAddNewSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubjectName.trim()) return;

    try {
      const code = newSubjectCode.trim() || newSubjectName.slice(0, 3).toUpperCase();
      const res = await fetch('/api/subjects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: newSubjectName.trim(), code, classLevel: selectedClass }),
      });
      if (res.ok) {
        const text = await res.text();
        let data: any = {};
        try { data = JSON.parse(text); } catch (_) {}
        if (data.subject) setAvailableSubjects((prev) => [...prev, data.subject]);
      } else {
        const newSub: Subject = {
          id: Date.now(),
          name: newSubjectName.trim(),
          code,
          status: 'active',
        };
        setAvailableSubjects((prev) => [...prev, newSub]);
      }

      setStatusMsg({
        type: 'success',
        text: `Subject "${newSubjectName.trim()}" added to Class Broadsheet view!`,
      });
      setAddSubjectModalOpen(false);
      setNewSubjectName('');
      setNewSubjectCode('');
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message || 'Failed to add subject' });
    }
  };

  // Open Edit Subject modal
  const handleOpenEditSubject = (sub: Subject) => {
    setSubjectToEdit(sub);
    setEditSubjectName(sub.name);
    setEditSubjectCode(sub.code || '');
    setEditSubjectModalOpen(true);
  };

  // Save Subject Edit
  const handleSaveEditSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectToEdit || !editSubjectName.trim()) return;

    setSavingSubjectEdit(true);
    try {
      const res = await fetch(`/api/subjects/${subjectToEdit.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: editSubjectName.trim(),
          code: editSubjectCode.trim().toUpperCase() || subjectToEdit.code,
        }),
      });

      const updatedName = editSubjectName.trim();
      const updatedCode = editSubjectCode.trim().toUpperCase() || subjectToEdit.code;

      setAvailableSubjects((prev) =>
        prev.map((s) => (s.id === subjectToEdit.id ? { ...s, name: updatedName, code: updatedCode } : s))
      );

      setStatusMsg({
        type: 'success',
        text: `Subject updated to "${updatedName}" (${updatedCode}) successfully!`,
      });
      setEditSubjectModalOpen(false);
      setSubjectToEdit(null);
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message || 'Failed to update subject' });
    } finally {
      setSavingSubjectEdit(false);
    }
  };

  // Live preview numbers in edit cell modal
  const liveTest = inputTestScore !== '' ? Math.min(Math.max(0, Number(inputTestScore)), 40) : 0;
  const liveExam = inputExamScore !== '' ? Math.min(Math.max(0, Number(inputExamScore)), 60) : 0;
  const liveTotal = (inputTestScore !== '' || inputExamScore !== '') ? liveTest + liveExam : 0;
  const liveGrade = calculateSubjectGrade(liveTotal);

  // Helper to render official report card for a single scholar (used by both Batch and Single Modal)
  const renderOfficialReportCard = (row: BroadsheetRow, mode: 'batch' | 'single', rIdx: number = 0) => {
    const sKey = `${String(row.student.studentId || row.student.id).toUpperCase()}_${selectedTerm}_${selectedSession}`;
    const sIdKey = String(row.student.studentId || row.student.id).toUpperCase();
    const stRemark =
      classTeacherRemarksMap[sKey] ||
      classTeacherRemarksMap[sIdKey] ||
      classTeacherRemarksMap[String(row.student.id)] ||
      'An exemplary and disciplined scholar whose commitment to academic excellence and moral conduct is highly commendable.';
    // Principal's comment is empty by default, allowing manual digital entry or handwriting in print
    const stPrincipalRemark =
      principalRemarksMap[sKey] ||
      principalRemarksMap[sIdKey] ||
      principalRemarksMap[String(row.student.id)] ||
      '';

    const sheetClass = mode === 'batch' ? 'batch-report-card-sheet' : 'single-report-card-sheet';

    return (
      <div
        key={`${mode}_card_${row.student.id}_${rIdx}`}
        className={`${sheetClass} bg-white text-black p-6 sm:p-8 rounded-3xl border-2 border-slate-300 shadow-xl print:p-0 print:border-none print:shadow-none print:rounded-none relative overflow-hidden print:overflow-visible`}
      >
        {/* Screen-only individual scholar action header (in batch mode) */}
        {mode === 'batch' && (
          <div className="card-screen-toolbar mb-4 pb-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 print:hidden bg-slate-50 -mx-6 -mt-6 sm:-mx-8 sm:-mt-8 px-6 sm:px-8 py-3 rounded-t-3xl">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center">
                {rIdx + 1}
              </span>
              <strong className="text-xs text-slate-800">
                {formatStudentFullName(row.student)}
              </strong>
              <span className="text-[10px] text-slate-500 font-mono">
                ({row.student.studentId || row.student.id})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={`/?tab=student-profile&student=${encodeURIComponent(row.student.studentId || String(row.student.id))}&term=${encodeURIComponent(selectedTerm)}&period=${effectiveExamPeriod === 'first-half' ? 'first-half' : 'terminal'}&view=slip`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-300 rounded-lg text-xs font-bold transition flex items-center gap-1"
                title="Open this scholar's report card in a new tab"
              >
                <ExternalLink className="w-3 h-3" />
                New Tab
              </a>
              <button
                type="button"
                onClick={() => {
                  loadRemarks();
                  setBatchPrintOpen(false);
                  setSelectedSingleStudentCard(row);
                }}
                className="px-2.5 py-1 bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-800 border border-emerald-600/30 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                title="Print this card only (one-by-one mode)"
              >
                <Printer className="w-3.5 h-3.5 text-emerald-700" />
                Print This Card Only
              </button>
              {(canEditTeacherComment || canEditPrincipalComment) && (
                <button
                  type="button"
                  onClick={() => handleOpenCommentModal(row.student)}
                  className="px-2.5 py-1 bg-amber-500/15 hover:bg-amber-500/25 text-amber-900 border border-amber-600/30 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                  title="Edit Class Teacher & Principal comments"
                >
                  <Edit2 className="w-3 h-3 text-amber-700" />
                  Edit Comments
                </button>
              )}
            </div>
          </div>
        )}

        {/* 1. Header with BOTH School Logos Boldly Placed */}
        <div className="flex items-center justify-between pb-4 border-b-2 border-black gap-4 print:pb-1 print:gap-2">
          <img
            src={FIS_LOGOS.crest}
            alt="Fenster Crest"
            className="h-16 sm:h-20 print:h-10 w-auto object-contain shrink-0 filter drop-shadow-md"
          />
          <div className="flex flex-col items-center text-center flex-1 px-2">
            <h2 className="text-xl sm:text-2xl print:text-[13px] font-black text-black tracking-tight uppercase leading-tight">
              Fenster International School
            </h2>
            <span className="text-[11px] sm:text-xs print:text-[8.5px] text-slate-800 font-extrabold uppercase tracking-wider mt-0.5 print:mt-0.5">
              Excellence in Academics &amp; Moral Discipline • Official Examination Registry
            </span>
            <span className="text-[10px] print:text-[7.5px] text-slate-700 mt-0.5 print:mt-0">
              Accredited Basic &amp; Senior Secondary Comprehensive Education
            </span>
            <span className="text-[10px] sm:text-[11px] print:text-[7.5px] font-semibold text-slate-900 mt-1 print:mt-0.5 flex items-center justify-center gap-1">
              <MapPin className="w-3 h-3 print:w-2 print:h-2 text-emerald-800 shrink-0 print:hidden" />
              {FIS_LOGOS.address}
            </span>
          </div>
          <img
            src={FIS_LOGOS.full}
            alt="Fenster Brand"
            className="h-12 sm:h-16 print:h-8 w-auto object-contain shrink-0 filter drop-shadow-md"
          />
        </div>

        {/* 2. Student Name, Term Heading & Official Passport Photograph */}
        {(() => {
          const studentPhoto =
            row.student.photoUrl ||
            getCachedProfilePhoto(row.student.studentId || String(row.student.id)) ||
            null;
          return (
            <div className="flex items-center justify-between my-4 pb-3 border-b border-slate-300 print:my-1 print:pb-0.5 gap-3">
              <div className="flex-1 text-center sm:text-left print:text-left">
                <h1 className="text-xl sm:text-2xl print:text-[13.5px] font-black text-black tracking-tight uppercase print:leading-tight">
                  {formatStudentFullName(row.student)}
                </h1>
                <div className="text-xs sm:text-sm print:text-[9.5px] font-bold text-emerald-900 mt-0.5 uppercase tracking-wide">
                  {selectedTerm} {selectedSession}{' '}
                  {isSecondary ? (effectiveExamPeriod === 'first-half' ? 'First Half Exam' : 'Terminal Exam') : 'Terminal Exam'}
                </div>
                <div className="text-[11px] print:text-[8px] text-slate-600 font-mono mt-0.5 print:mt-0">
                  Admission Number: {row.student.studentId || row.student.id}
                </div>
              </div>

              {/* Official Passport Photograph Frame */}
              <div className="flex flex-col items-center justify-center shrink-0">
                <div className="w-16 h-20 sm:w-20 sm:h-24 print:w-14 print:h-16 rounded-lg border-2 border-black bg-white overflow-hidden shadow-sm flex items-center justify-center">
                  {studentPhoto ? (
                    <img
                      src={studentPhoto}
                      alt={`${row.student.firstName} Passport`}
                      className="w-full h-full object-cover object-center"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center p-1 text-center h-full w-full bg-slate-100 print:bg-white text-slate-400 print:text-black">
                      <User className="w-6 h-6 print:w-5 print:h-5 text-slate-400 print:text-black stroke-[1.5]" />
                      <span className="text-[7.5px] print:text-[6px] font-bold uppercase tracking-tight text-slate-600 print:text-black mt-0.5 leading-none">
                        PASSPORT
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* 3. Details Grid */}
        {effectiveExamPeriod === 'first-half' ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4 p-3.5 bg-slate-100 rounded-2xl border border-slate-300 text-xs print:my-1 print:p-1.5 print:gap-1 print:text-[8px] print:rounded-lg">
            <div>
              <span className="text-slate-600 block text-[9px] print:text-[7px] uppercase font-semibold">Scholar Name</span>
              <strong className="text-black text-xs print:text-[8.5px]">{formatStudentFullName(row.student)}</strong>
            </div>
            <div>
              <span className="text-slate-600 block text-[9px] print:text-[7px] uppercase font-semibold">Class</span>
              <strong className="text-black text-xs print:text-[8.5px] font-bold">{selectedClass}</strong>
            </div>
            <div className="col-span-2">
              <span className="text-slate-600 block text-[9px] print:text-[7px] uppercase font-semibold">Guidance Detail (Parent / Guardian)</span>
              <strong className="text-black text-xs print:text-[8.5px] truncate block">
                {row.student.parentName || 'Parent / Guardian on File'}{' '}
                {row.student.parentPhone ? `• Contact: ${row.student.parentPhone}` : ''}
              </strong>
            </div>
            <div>
              <span className="text-slate-600 block text-[9px] print:text-[7px] uppercase font-semibold">Term Recorded</span>
              <strong className="text-black text-xs print:text-[8.5px]">
                {selectedTerm} (First Half)
              </strong>
            </div>
            <div className="bg-amber-50/70 print:bg-white p-1.5 print:p-0.5 rounded border border-amber-300 print:border-slate-400">
              <span className="text-amber-800 print:text-black block text-[9px] print:text-[7px] uppercase font-bold">First Half GPA</span>
              <strong className="text-amber-900 print:text-black font-mono font-black text-xs print:text-[8.5px]">
                {`${(row.firstHalfGpa ?? row.currentPeriodGpa ?? row.cgpa ?? 0).toFixed(2)} / 5.00`}
              </strong>
            </div>
            <div>
              <span className="text-slate-600 block text-[9px] print:text-[7px] uppercase font-semibold">First Half Percentage</span>
              <strong className="text-amber-900 font-mono font-black text-xs print:text-[8.5px]">
                {`${(row.firstHalfPercentage ?? row.averageScore).toFixed(1)}%`}
              </strong>
            </div>
            <div>
              <span className="text-slate-600 block text-[9px] print:text-[7px] uppercase font-semibold">Class Rank / Position</span>
              <strong className="text-black font-mono font-black text-xs print:text-[8.5px]">
                #{row.rank || '-'} of {broadsheetRows.length}
              </strong>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4 p-3.5 bg-slate-100 rounded-2xl border border-slate-300 text-xs print:my-1 print:p-1.5 print:gap-1 print:text-[8px] print:rounded-lg">
            <div>
              <span className="text-slate-600 block text-[9px] print:text-[7px] uppercase font-semibold">Scholar Name</span>
              <strong className="text-black text-xs print:text-[8.5px]">{formatStudentFullName(row.student)}</strong>
            </div>
            <div>
              <span className="text-slate-600 block text-[9px] print:text-[7px] uppercase font-semibold">Class</span>
              <strong className="text-black text-xs print:text-[8.5px] font-bold">{selectedClass}</strong>
            </div>
            <div>
              <span className="text-slate-600 block text-[9px] print:text-[7px] uppercase font-semibold">Term &amp; Position</span>
              <strong className="text-black text-xs print:text-[8.5px]">
                {selectedTerm} • #{row.rank || '-'} of {broadsheetRows.length}
              </strong>
            </div>
            {/* Top-page Resumption Date Column (Terminal Result Card ONLY) */}
            <div>
              <span className="text-slate-600 block text-[9px] print:text-[7px] uppercase font-semibold">Resumption Date</span>
              <strong className="text-black text-xs print:text-[8.5px] font-bold">
                {resumptionDate && resumptionDate.trim() !== '' ? resumptionDate.trim() : '________________'}
              </strong>
            </div>

            {/* Row 2: Previous GPA | First Half GPA | Terminal GPA | Cumulative GPA (CGPA) */}
            <div className="bg-white/80 p-1.5 print:p-0.5 rounded border border-slate-300">
              <span className="text-slate-600 block text-[8.5px] print:text-[7px] uppercase font-bold">
                Previous GPA
              </span>
              <strong className="text-slate-900 font-mono font-black text-xs print:text-[8.5px]">
                {row.previousGpa !== null && row.previousGpa !== undefined
                  ? `${row.previousGpa.toFixed(2)} / 5.00`
                  : 'N/A'}
              </strong>
            </div>

            <div className="bg-white/80 p-1.5 print:p-0.5 rounded border border-slate-300">
              <span className="text-slate-600 block text-[8.5px] print:text-[7px] uppercase font-bold">
                First Half GPA
              </span>
              <strong className="text-amber-900 font-mono font-black text-xs print:text-[8.5px]">
                {row.firstHalfGpa !== null && row.firstHalfGpa !== undefined
                  ? `${row.firstHalfGpa.toFixed(2)} / 5.00`
                  : 'N/A'}
              </strong>
            </div>

            <div className="bg-white/80 p-1.5 print:p-0.5 rounded border border-slate-300">
              <span className="text-slate-600 block text-[8.5px] print:text-[7px] uppercase font-bold">
                Terminal GPA
              </span>
              <strong className="text-blue-900 font-mono font-black text-xs print:text-[8.5px]">
                {row.terminalGpa !== null && row.terminalGpa !== undefined
                  ? `${row.terminalGpa.toFixed(2)} / 5.00`
                  : `${(row.currentPeriodGpa ?? row.cgpa ?? 0).toFixed(2)} / 5.00`}
              </strong>
            </div>

            <div className="bg-emerald-50 print:bg-white p-1.5 print:p-0.5 rounded border border-emerald-400 print:border-black">
              <span className="text-emerald-800 print:text-black block text-[8.5px] print:text-[7px] uppercase font-black">
                Cumulative GPA (CGPA)
              </span>
              <strong className="text-emerald-900 print:text-black font-mono font-black text-xs print:text-[9px]">
                {`${(row.cgpa || 0).toFixed(2)} / 5.00`}
              </strong>
            </div>

            {/* Row 3: Terminal Percentage | Cumulative Percentage | Guidance Detail */}
            <div className="bg-white/80 p-1.5 print:p-0.5 rounded border border-slate-300">
              <span className="text-slate-600 block text-[8.5px] print:text-[7px] uppercase font-bold">
                Terminal Percentage
              </span>
              <strong className="text-amber-900 font-mono font-black text-xs print:text-[8.5px]">
                {`${(row.terminalPercentage ?? row.averageScore).toFixed(1)}%`}
              </strong>
            </div>

            <div className="bg-emerald-50 print:bg-white p-1.5 print:p-0.5 rounded border border-emerald-400 print:border-black">
              <span className="text-emerald-800 print:text-black block text-[8.5px] print:text-[7px] uppercase font-black">
                Cumulative Percentage
              </span>
              <strong className="text-emerald-900 print:text-black font-mono font-black text-xs print:text-[9px]">
                {`${(row.cumulativePercentage ?? row.terminalPercentage ?? row.averageScore).toFixed(1)}%`}
              </strong>
            </div>

            <div className="col-span-2 bg-white/80 p-1.5 print:p-0.5 rounded border border-slate-300">
              <span className="text-slate-600 block text-[8.5px] print:text-[7px] uppercase font-semibold">
                Guidance Detail (Parent / Guardian)
              </span>
              <strong className="text-black text-xs print:text-[8.5px] truncate block">
                {row.student.parentName || 'Parent / Guardian on File'}{' '}
                {row.student.parentPhone ? `• ${row.student.parentPhone}` : ''}
              </strong>
            </div>
          </div>
        )}

        {/* 4. Academic Scores Table (Accommodates up to 20 subjects smoothly) */}
        <div className="my-4 overflow-x-auto print:my-1">
          <table className="w-full text-left text-[11px] print:text-[7px] border-collapse border border-black">
            <thead>
              <tr className="bg-slate-200 text-black font-bold uppercase text-[10px] print:text-[6.8px]">
                <th className="py-2 px-2.5 print:py-[1px] print:px-1 border border-black text-center w-8">#</th>
                <th className="py-2 px-3 print:py-[1px] print:px-1.5 border border-black">Subject</th>
                {isSenior && <th className="py-2 px-2 print:py-[1px] print:px-1 border border-black text-center w-8">Unit</th>}
                <th className="py-2 px-3 print:py-[1px] print:px-1.5 border border-black text-right">CA (40)</th>
                <th className="py-2 px-3 print:py-[1px] print:px-1.5 border border-black text-right">Exam (60)</th>
                <th className="py-2 px-3 print:py-[1px] print:px-1.5 border border-black text-right font-black">Total (100)</th>
                <th className="py-2 px-2.5 print:py-[1px] print:px-1 border border-black text-center">Grade</th>
                <th className="py-2 px-2.5 print:py-[1px] print:px-1 border border-black text-center">Point</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black text-black">
              {availableSubjects.map((sub, sIdx) => {
                const cell = row.subjectCells[sub.id];
                const hasScore = cell && (cell.testScore !== null || cell.examScore !== null || cell.totalScore !== null);
                const totalVal = cell?.totalScore !== null && cell?.totalScore !== undefined ? cell.totalScore : (hasScore ? ((cell.testScore || 0) + (cell.examScore || 0)) : null);
                const gradeVal = cell?.grade || (totalVal !== null ? calculateSubjectGrade(totalVal) : '—');
                const pointVal = totalVal !== null ? getGradePointLabel(totalVal) : '—';

                return (
                  <tr key={`${mode}_st_${row.student.id}_sub_${sub.id}_${sIdx}`} className="print:leading-tight">
                    <td className="py-1.5 px-2.5 print:py-[1px] print:px-1 text-center font-mono border border-black">{sIdx + 1}</td>
                    <td className="py-1.5 px-3 print:py-[1px] print:px-1.5 font-semibold border border-black truncate max-w-[200px]">{sub.name}</td>
                    {isSenior && <td className="py-1.5 px-2 print:py-[1px] print:px-1 text-center font-mono font-bold border border-black">2</td>}
                    <td className="py-1.5 px-3 print:py-[1px] print:px-1.5 text-right font-mono border border-black">{cell?.testScore !== null && cell?.testScore !== undefined ? cell.testScore : '—'}</td>
                    <td className="py-1.5 px-3 print:py-[1px] print:px-1.5 text-right font-mono border border-black">{cell?.examScore !== null && cell?.examScore !== undefined ? cell.examScore : '—'}</td>
                    <td className="py-1.5 px-3 print:py-[1px] print:px-1.5 text-right font-mono font-black border border-black bg-slate-100 print:text-[7.5px]">{totalVal !== null ? totalVal : '—'}</td>
                    <td className="py-1.5 px-2.5 print:py-[1px] print:px-1 text-center font-bold border border-black">{gradeVal}</td>
                    <td className="py-1.5 px-2.5 print:py-[1px] print:px-1 text-center font-mono font-bold border border-black">{pointVal}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="mt-1.5 print:mt-1 px-2.5 py-1 print:py-0.5 bg-slate-100 border border-black rounded text-[9.5px] print:text-[6.5px] font-bold text-black text-center tracking-tight">
            GRADING KEY: A1 = 5 point • B2 = 4 point • B3 = 4 point • C4 = 3 point • C5 = 3 point • C6 = 3 point • D7 = 2 point • E8 = 1 point • F9 (≤40) = POOR PERFORMANCE
          </div>
        </div>

        {/* 5. Class Teacher's & Principal's Comments (Side-by-side in print for single-page fit) */}
        <div className="print:grid print:grid-cols-2 print:gap-2 print:my-1">
          {/* Class Teacher's Comment Block (Teacher's name removed as requested) */}
          <div className="my-3 p-3.5 bg-slate-100 rounded-2xl border-2 border-black text-left print:my-0 print:p-1.5 print:rounded-lg">
            <div className="flex items-center justify-between mb-1 print:mb-0.5">
              <span className="text-[11px] print:text-[8px] font-bold text-black uppercase tracking-wider flex items-center gap-1.5">
                <GraduationCap className="w-3.5 h-3.5 print:w-3 print:h-3 text-black" />
                Class Teacher's Comment
              </span>
              {(canEditTeacherComment || canEditPrincipalComment) && (
                <button
                  type="button"
                  onClick={() => handleOpenCommentModal(row.student)}
                  className="text-[10px] text-amber-900 bg-amber-500/20 hover:bg-amber-500/30 px-2 py-0.5 rounded border border-amber-600/40 font-semibold cursor-pointer print:hidden flex items-center gap-1 transition"
                  title="Edit official scholar comments"
                >
                  <Edit2 className="w-2.5 h-2.5" />
                  Edit Comment
                </button>
              )}
            </div>
            <p className="text-black text-xs print:text-[7.5px] italic font-medium leading-relaxed print:leading-snug">
              "{stRemark}"
            </p>
            <div className="mt-2.5 pt-1.5 print:mt-1 print:pt-0.5 border-t border-slate-300 flex flex-wrap items-center justify-between text-[10px] print:text-[7px] text-slate-800 gap-2">
              <span><strong>Class:</strong> {selectedClass}</span>
              <span><strong>Attendance:</strong> {row.attendance.timesPresent} / {row.attendance.timesOpened} Days ({row.attendance.rate}%)</span>
            </div>
          </div>

          {/* Principal's Comment Block (Empty by default, editable manually or handwriting line) */}
          <div className="my-3 p-3.5 bg-slate-100 rounded-2xl border-2 border-black text-left print:my-0 print:p-1.5 print:rounded-lg">
            <div className="flex items-center justify-between mb-1 print:mb-0.5">
              <span className="text-[11px] print:text-[8px] font-bold text-black uppercase tracking-wider flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 print:w-3 print:h-3 text-black" />
                Principal's Comment
              </span>
              {canEditPrincipalComment && (
                <button
                  type="button"
                  onClick={() => handleOpenCommentModal(row.student)}
                  className="text-[10px] text-emerald-900 bg-emerald-500/20 hover:bg-emerald-500/30 px-2 py-0.5 rounded border border-emerald-600/40 font-semibold cursor-pointer print:hidden flex items-center gap-1 transition"
                  title="Edit official Principal's comment"
                >
                  <Edit2 className="w-2.5 h-2.5" />
                  Edit Comment
                </button>
              )}
            </div>
            {stPrincipalRemark ? (
              <p className="text-black text-xs print:text-[7.5px] italic font-medium leading-relaxed print:leading-snug">
                "{stPrincipalRemark}"
              </p>
            ) : (
              <div className="py-1">
                <div className="text-[10px] text-slate-500 italic print:hidden">
                  (Awaiting School Principal's manual remark)
                </div>
                <div className="hidden print:block min-h-[14px] border-b border-dotted border-black/30 w-full mt-1" />
              </div>
            )}
            <div className="mt-2.5 pt-1.5 print:mt-1 print:pt-0.5 border-t border-slate-300 flex flex-wrap items-center justify-between text-[10px] print:text-[7px] text-slate-800 gap-2">
              <span><strong>Executive Endorsement:</strong> Fenster International School Directorate</span>
              <span><strong>Status:</strong> Approved for Next Academic Period</span>
            </div>
          </div>
        </div>

        {/* 6. Official School Stamp, Next Term Begins (Terminal Only) & Principal Signature */}
        <OfficialStampSignature
          compact
          isTerminal={effectiveExamPeriod === 'terminal'}
          resumptionDate={resumptionDate}
        />
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4 fis-card-accent print:hidden">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 bg-white p-1 rounded-xl shadow-md border border-amber-400/40 shrink-0 hidden sm:flex items-center justify-center">
            <img src={FIS_LOGOS.crest} alt="FIS Crest" className="h-full w-full object-contain" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 uppercase">
                Faculty & Administration Master Broadsheet
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300">
                Live Editable Ledger • CA (40) + Exam (60) = 100
              </span>
            </div>
            <h1 className="text-xl font-bold text-white mt-1 flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
              Class Examination Broadsheet ({selectedClass})
            </h1>
            <p className="text-xs text-slate-400 mt-0.5 max-w-3xl">
              {isSecondary ? (
                <>
                  <strong className="text-amber-300">Secondary Sector:</strong> Conducts 2 exams in a term (1st Half / 6th Week Exam &amp; Terminal Exam). In both exams, Test/CA is marked over <strong>40</strong> and Exam is marked over <strong>60</strong>, totaling <strong>100</strong>.
                </>
              ) : (
                <>
                  <strong className="text-emerald-300">Primary / Lower Class:</strong> Conducts examination <strong>once a term</strong>. Continuous Assessment (CA) is marked over <strong>40</strong> and Terminal Exam is marked over <strong>60</strong>, totaling <strong>100</strong>.
                </>
              )}{' '}
              Scores can be inputted at different times and remain preserved; student average calculates automatically!
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          <button
            onClick={() => loadData()}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 border border-slate-700"
            title="Refresh Broadsheet Data"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-400" />
            Refresh
          </button>
          <button
            onClick={() => setBulkDaysModalOpen(true)}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 border border-amber-500/40 shadow"
            title="Set official term school days for all scholars in this class"
          >
            <Calendar className="w-3.5 h-3.5 text-amber-400" />
            Set Class School Days
          </button>
          <button
            onClick={() => setAddSubjectModalOpen(true)}
            className="px-3.5 py-2 bg-indigo-700 hover:bg-indigo-600 text-white rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 shadow"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Subject
          </button>
          <button
            onClick={() => setShowPrintPreview(!showPrintPreview)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 shadow ${
              showPrintPreview
                ? 'bg-amber-600 text-white shadow-amber-900/40'
                : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30'
            }`}
            title="Toggle Printable Broadsheet preview on screen"
          >
            {showPrintPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showPrintPreview ? 'Exit Print Preview' : 'Print Preview'}
          </button>
          {canPrintClassResults && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => {
                  loadRemarks();
                  setShowPrintPreview(false);
                  setSelectedSingleStudentCard(null);
                  setBatchPrintOpen(true);
                }}
                className="px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-2 shadow-lg shadow-emerald-950 border border-emerald-400/40"
                title={`Print official report cards for all ${broadsheetRows.length} scholars in ${selectedClass} at once`}
              >
                <Printer className="w-4 h-4 text-amber-300" />
                <span>Print All Cards At Once ({broadsheetRows.length})</span>
              </button>

              <div className="flex items-center gap-1.5 bg-slate-800 border border-slate-700 rounded-xl px-2.5 py-1.5 shadow-sm">
                <User className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <select
                  value=""
                  onChange={(e) => {
                    const sId = e.target.value;
                    if (!sId) return;
                    const found = broadsheetRows.find(
                      (r) => String(r.student.id) === sId || r.student.studentId === sId
                    );
                    if (found) {
                      loadRemarks();
                      setBatchPrintOpen(false);
                      setShowPrintPreview(false);
                      setSelectedSingleStudentCard(found);
                    }
                  }}
                  className="bg-transparent text-xs text-slate-200 font-semibold focus:outline-none cursor-pointer pr-1"
                  title="Select any individual scholar to preview and print their report card one by one"
                >
                  <option value="" className="bg-slate-900 text-slate-400">
                    Print One by One (Select Scholar)...
                  </option>
                  {broadsheetRows.map((r, idx) => (
                    <option
                      key={`opt_pr_${r.student.id}`}
                      value={String(r.student.id)}
                      className="bg-slate-900 text-white"
                    >
                      {idx + 1}. {formatStudentFullName(r.student)} ({r.student.studentId || r.student.id})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
          <button
            onClick={() => {
              setBatchPrintOpen(false);
              window.print();
            }}
            className="px-4 py-2 bg-emerald-700 hover:bg-emerald-600 text-white rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-2 shadow-lg shadow-emerald-950"
            title="Open system print dialog to print or save landscape broadsheet as PDF"
          >
            <Printer className="w-4 h-4 text-amber-300" />
            Print Broadsheet
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`p-4 rounded-xl text-xs flex items-center gap-2 print:hidden ${
            statusMsg.type === 'success'
              ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border border-rose-500/30 text-rose-300'
          }`}
        >
          {statusMsg.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Filter and Exam Period Selector Bar */}
      <div className="bg-slate-800/80 border border-slate-700 p-4 rounded-2xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 shadow-sm print:hidden">
        <div>
          <label className="block text-[11px] font-medium text-slate-400 mb-1">Class / Sector</label>
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-semibold focus:outline-none focus:border-emerald-500"
          >
            {SCHOOL_CLASSES.map((cName) => (
              <option key={cName} value={cName}>
                {cName} {isSecondaryClass(cName) ? '(Secondary - 2 Exams/Term)' : '(Primary - 1 Exam/Term)'}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-400 mb-1">Term</label>
          <select
            value={selectedTerm}
            onChange={(e) => setSelectedTerm(e.target.value)}
            className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-semibold focus:outline-none focus:border-emerald-500"
          >
            <option value="First Term">First Term</option>
            <option value="Second Term">Second Term</option>
            <option value="Third Term">Third Term</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-400 mb-1">Academic Session</label>
          <select
            value={selectedSession}
            onChange={(e) => setSelectedSession(e.target.value)}
            className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-semibold focus:outline-none focus:border-emerald-500"
          >
            <option value="2026/2027">2026/2027</option>
            <option value="2025/2026">2025/2026</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-400 mb-1">
            Examination Score View (Click to Switch)
          </label>
          <div className="grid grid-cols-2 gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-700">
            <button
              type="button"
              onClick={() => setExamPeriod('first-half')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1 ${
                examPeriod === 'first-half'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <span>First Half Score</span>
            </button>
            <button
              type="button"
              onClick={() => setExamPeriod('terminal')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1 ${
                examPeriod === 'terminal'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <span>Terminal Score</span>
            </button>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-400 mb-1">
            Next Term Resumption Date (Terminal Only)
          </label>
          {editingResumptionDate ? (
            <div className="flex items-center gap-1">
              <input
                type="text"
                value={resumptionDraft}
                onChange={(e) => setResumptionDraft(e.target.value)}
                placeholder="e.g. 12 Jan 2027"
                className="w-full bg-slate-900 border border-amber-500/60 rounded-xl px-2.5 py-2 text-xs text-white focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSaveResumptionDate}
                disabled={savingResumptionDate}
                className="px-2.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold cursor-pointer shrink-0"
              >
                {savingResumptionDate ? '...' : 'Save'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setResumptionDraft(resumptionDate);
                setEditingResumptionDate(true);
              }}
              className="w-full bg-slate-900 border border-slate-700 hover:border-amber-500/50 rounded-xl px-3 py-2 text-xs text-left font-semibold text-amber-300 flex items-center justify-between gap-2 cursor-pointer transition"
            >
              <span className="truncate">{resumptionDate || 'Set Resumption Date...'}</span>
              <Edit2 className="w-3 h-3 shrink-0 text-slate-400" />
            </button>
          )}
        </div>
      </div>

      {/* Rules Notice Badge */}
      <div className="p-3.5 bg-slate-800/60 border border-slate-700/80 rounded-xl flex flex-col md:flex-row md:items-center justify-between text-xs text-slate-300 gap-3 print:hidden">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
          {isSenior ? (
            <span>
              <strong className="text-amber-300">Senior Secondary Standard ({selectedClass}):</strong> Each evaluated subject carries{' '}
              <strong>2 Credit Units</strong>. Evaluated on the <strong>5.0 CGPA scale</strong> (A1 75+=5.0 [10], B2/B3 65-74=4.0 [8], C4-C6 50-64=3.0 [6], D7 45-49=2.0 [4], E8 41-44=1.0 [2], F9 ≤40=0.0 [POOR PERFORMANCE]). GPA = Total Points ÷ Total Units. Broadsheet records CA (40) + Exam (60) = 100.
            </span>
          ) : isSecondary ? (
            <span>
              <strong>Junior Secondary Standard ({selectedClass}):</strong> Two exams per term. Test/CA is marked over <strong>40</strong>, Exam is marked over <strong>60</strong>, totaling <strong>100</strong>. Graded on overall <strong>Terminal Average Percentage (%)</strong>.
            </span>
          ) : (
            <span>
              <strong>Primary &amp; Lower Class Standard ({selectedClass}):</strong> Exam conducted once a term. CA is marked over <strong>40</strong>, and Terminal Exam is over <strong>60</strong>, totaling <strong>100</strong>. Graded on <strong>Terminal Average Percentage (%)</strong>.
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-[11px] text-emerald-400 font-mono font-bold bg-emerald-500/10 px-2.5 py-1 rounded-lg border border-emerald-500/30 flex items-center gap-1">
            <Award className="w-3.5 h-3.5 text-emerald-400" />
            {isSenior ? 'Automatic Senior CGPA (5.0 Scale)' : 'Automatic Class Average (%) & Rank'}
          </span>
        </div>
      </div>

      {/* Master Broadsheet Table */}
      <div className="bg-slate-800/90 border border-slate-700 rounded-2xl overflow-hidden shadow-xl print:hidden">
        <div className="p-4 border-b border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between text-xs text-slate-400 gap-2">
          <span>
            Class: <strong className="text-white">{selectedClass}</strong> • Enrolled Scholars:{' '}
            <strong className="text-white">{broadsheetRows.length}</strong> • Subjects:{' '}
            <strong className="text-white">{availableSubjects.length}</strong> • Examination Period:{' '}
            <strong className="text-amber-300">
              {isSecondary ? (examPeriod === 'first-half' ? '1st Half (6th Week)' : 'Terminal Exam') : 'Terminal Exam (Single)'}
            </strong>
          </span>
          <span className="text-[11px] text-amber-300 font-medium flex items-center gap-1">
            💡 Click any score cell to edit CA/Exam values. Click the pencil icon on any subject header to edit the subject.
          </span>
        </div>

        {loading ? (
          <div className="p-16 text-center text-slate-400 text-xs">
            Loading {selectedClass} class broadsheet and subject ledgers...
          </div>
        ) : broadsheetRows.length === 0 ? (
          <div className="p-16 text-center text-slate-400 text-xs">
            No enrolled students found for class {selectedClass}. Try switching class filters or enroll students in Students Directory.
          </div>
        ) : (
          <div className="overflow-x-auto print:hidden">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-900/90 text-slate-300 border-b border-slate-700 font-bold uppercase text-[11px] tracking-wider">
                  <th className="py-3 px-3 text-center w-12 sticky left-0 bg-slate-900 z-10 border-r border-slate-800">
                    Rank
                  </th>
                  <th className="py-3 px-3 min-w-[170px] sticky left-12 bg-slate-900 z-10 border-r border-slate-700">
                    Student Scholar
                  </th>
                  <th className="py-3 px-2 text-center min-w-[130px] border-r border-slate-700 bg-slate-900/90" title="School Attendance: Present / Opened / Absent (Auto-calculated)">
                    <div>Attendance</div>
                    <div className="text-[9px] font-normal text-amber-300 font-mono mt-0.5">P / O / (Abs)</div>
                  </th>
                  {availableSubjects.map((sub, idx) => (
                    <th key={`bs_sub_th_${sub.id}_${sub.code || ''}_${idx}`} className="py-3 px-2 text-center min-w-[130px] border-r border-slate-800 group/th">
                      <div className="flex items-center justify-center gap-1 mx-auto max-w-[130px]">
                        <span className="truncate text-white font-bold" title={sub.name}>
                          {sub.name}
                        </span>
                        <button
                          onClick={() => handleOpenEditSubject(sub)}
                          className="opacity-0 group-hover/th:opacity-100 p-0.5 rounded text-slate-400 hover:text-amber-300 transition cursor-pointer"
                          title={`Edit ${sub.name}`}
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="text-[9px] font-normal text-slate-400 mt-0.5 font-mono">
                        CA (40) | Ex (60) | Tot (100)
                      </div>
                    </th>
                  ))}
                  <th className="py-3 px-3 text-center min-w-[80px] text-amber-400 font-black bg-slate-900/80 border-r border-slate-700">
                    Total Marks
                  </th>
                  {isSenior ? (
                    <>
                      <th className="py-3 px-2 text-center min-w-[65px] text-slate-300 font-semibold bg-slate-900/80 border-r border-slate-800">
                        Units (2u)
                      </th>
                      <th className="py-3 px-2 text-center min-w-[65px] text-slate-300 font-semibold bg-slate-900/80 border-r border-slate-800">
                        TQP
                      </th>
                      <th className="py-3 px-3 text-center min-w-[95px] text-emerald-400 font-black bg-slate-900/80 border-r border-slate-700">
                        {effectiveExamPeriod === 'first-half' ? 'First Half GPA (5.0)' : 'CGPA (5.0)'}
                      </th>
                      <th className="py-3 px-3 text-center min-w-[120px] text-amber-300 font-bold bg-slate-900/80">
                        Standing
                      </th>
                    </>
                  ) : (
                    <>
                      <th className="py-3 px-3 text-center min-w-[90px] text-emerald-400 font-black bg-slate-900/80 border-r border-slate-800">
                        Average (%)
                      </th>
                      <th className="py-3 px-2 text-center min-w-[70px] text-blue-400 font-bold bg-slate-900/80 border-r border-slate-800">
                        Grade
                      </th>
                      <th className="py-3 px-3 text-center min-w-[120px] text-slate-300 font-medium bg-slate-900/80">
                        Standing
                      </th>
                    </>
                  )}
                  <th className="py-3 px-3 text-center min-w-[110px] text-amber-300 font-bold bg-slate-900 border-l border-slate-700">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/60 text-slate-200">
                {broadsheetRows.length === 0 ? (
                  <tr>
                    <td colSpan={availableSubjects.length + 8} className="py-12 text-center text-slate-400 bg-slate-900/40">
                      <div className="max-w-md mx-auto space-y-2">
                        <Users className="w-10 h-10 text-slate-500 mx-auto" />
                        <p className="text-sm font-semibold text-white">No scholars enrolled in {selectedClass}</p>
                        <p className="text-xs text-slate-400">
                          There are currently no students registered for <strong>{selectedClass}</strong> in academic session <strong>{selectedSession}</strong>.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  broadsheetRows.map((row, rIdx) => {
                  const studentName = formatStudentFullName(row.student);
                  return (
                    <tr key={`bs_row_${row.student.id}_${row.student.studentId || ''}_${rIdx}`} className="hover:bg-slate-750 transition group">
                      {/* Rank */}
                      <td className="py-2.5 px-3 text-center font-bold sticky left-0 bg-slate-850 group-hover:bg-slate-750 z-10 border-r border-slate-800">
                        {row.rank ? (
                          <span
                            className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-xs font-black ${
                              row.rank === 1
                                ? 'bg-amber-500 text-slate-950 shadow'
                                : row.rank <= 3
                                ? 'bg-emerald-600 text-white'
                                : 'text-slate-400'
                            }`}
                          >
                            {row.rank}
                          </span>
                        ) : (
                          <span className="text-slate-600">-</span>
                        )}
                      </td>

                      {/* Student Name & ID & Guardian details */}
                      <td className="py-2.5 px-3 font-semibold text-white sticky left-12 bg-slate-850 group-hover:bg-slate-750 z-10 border-r border-slate-700">
                        <div className="flex items-start justify-between gap-1.5">
                          <a
                            href={`/?tab=student-profile&student=${encodeURIComponent(row.student.studentId || String(row.student.id))}&term=${encodeURIComponent(selectedTerm)}`}
                            className="truncate max-w-[150px] hover:text-emerald-300 hover:underline transition"
                            title={`${studentName} — Right-click to open profile & report card in new tab`}
                          >
                            {studentName}
                          </a>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingStudentProfile(row.student);
                              }}
                              className="p-1 rounded bg-indigo-500/10 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 hover:border-indigo-400 transition cursor-pointer shrink-0"
                              title={`Edit profile details for ${studentName} (Class Teacher / Admin)`}
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenCommentModal(row.student);
                              }}
                              className="p-1 rounded bg-amber-500/10 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 hover:border-amber-400 transition cursor-pointer shrink-0"
                              title="Edit official Class Teacher's Comment & Principal's Comment"
                            >
                              <MessageSquare className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {row.student.studentId}
                        </div>
                        {(row.student.parentName || row.student.parentPhone) && (
                          <div className="text-[10px] text-amber-300 font-normal truncate max-w-[170px] mt-0.5" title={`Guardian: ${row.student.parentName || 'Recorded'} • Phone: ${row.student.parentPhone || 'N/A'}`}>
                            👤 {row.student.parentName || 'Guardian'} {row.student.parentPhone ? `(${row.student.parentPhone})` : ''}
                          </div>
                        )}
                      </td>

                      {/* Attendance (Times present / times opened / auto-generated absent) */}
                      <td
                        className="py-2.5 px-2 text-center border-r border-slate-700/80 hover:bg-slate-700/40 transition group/attcell"
                      >
                        <div className="flex flex-col items-center">
                          <div className="flex items-center justify-center gap-1 font-mono text-xs font-bold">
                            <span className="text-emerald-400" title="Days Present">{row.attendance.timesPresent}P</span>
                            <span className="text-slate-500">/</span>
                            <span className="text-slate-300" title="Days Opened">{row.attendance.timesOpened}O</span>
                            <span className="text-slate-500">/</span>
                            <span className="text-rose-400 px-1 py-0.2 bg-rose-500/10 rounded font-black" title="Days Absent (Auto-calculated: Days Opened - Days Present)">
                              {row.attendance.timesAbsent ?? Math.max(0, row.attendance.timesOpened - row.attendance.timesPresent)}A
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 mt-1">
                            <span className="text-[10px] text-amber-300 font-mono font-semibold">
                              {row.attendance.rate}%
                            </span>
                            <button
                              type="button"
                              onClick={() => handleOpenAttendanceModal(row.student, row.attendance)}
                              className="px-1.5 py-0.5 rounded bg-emerald-600/30 hover:bg-emerald-600 text-emerald-300 hover:text-white text-[10px] font-bold flex items-center gap-0.5 transition cursor-pointer border border-emerald-500/40 shadow-sm"
                              title="Add/Edit days present & opened (Auto-computes absent) and Save to Student Portal"
                            >
                              <Save className="w-2.5 h-2.5" />
                              Save
                            </button>
                          </div>
                        </div>
                      </td>

                      {/* Subject Cells */}
                      {availableSubjects.map((sub, subIdx) => {
                        const cell = row.subjectCells[sub.id];
                        const hasScore = cell && cell.totalScore !== null && cell.totalScore !== undefined;

                        return (
                          <td
                            key={`bs_cell_${row.student.id}_${sub.id}_${subIdx}`}
                            onClick={() => handleOpenEditCell(row.student, sub, cell)}
                            className="py-2 px-2 text-center border-r border-slate-800/80 cursor-pointer hover:bg-slate-700/80 transition relative group/cell"
                            title={`Click to edit ${studentName}'s ${sub.name} score`}
                          >
                            {hasScore ? (
                              <div className="flex flex-col items-center justify-center">
                                <div className="text-xs font-bold text-white flex items-center gap-1">
                                  <span>{cell.totalScore}</span>
                                  {cell.grade !== '-' && (
                                    <span
                                      className={`text-[10px] font-bold px-1 rounded ${
                                        cell.grade.startsWith('A')
                                          ? 'text-emerald-400 bg-emerald-500/10'
                                          : cell.grade.startsWith('B')
                                          ? 'text-blue-400 bg-blue-500/10'
                                          : cell.grade.startsWith('C')
                                          ? 'text-amber-400 bg-amber-500/10'
                                          : 'text-rose-400 bg-rose-500/10'
                                      }`}
                                    >
                                      {cell.grade}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-400 font-mono flex items-center gap-1 mt-0.5">
                                  <span title="Continuous Assessment / Test (over 40)" className="text-sky-300">
                                    CA: {cell.testScore !== null && cell.testScore !== undefined ? cell.testScore : '-'}
                                  </span>
                                  <span className="text-slate-600">|</span>
                                  <span title="Main Exam (over 60)" className="text-amber-300">
                                    Ex: {cell.examScore !== null && cell.examScore !== undefined ? cell.examScore : '-'}
                                  </span>
                                </div>
                              </div>
                            ) : (
                              <div className="py-2 text-slate-600 hover:text-amber-400 transition flex items-center justify-center gap-1">
                                <span>-</span>
                                <Plus className="w-3 h-3 opacity-0 group-hover/cell:opacity-100 transition" />
                              </div>
                            )}

                            {/* Floating edit pencil hint */}
                            <Edit2 className="w-2.5 h-2.5 text-amber-400 absolute top-1 right-1 opacity-0 group-hover/cell:opacity-100 transition" />
                          </td>
                        );
                      })}

                      {/* Cumulative Total */}
                      <td className="py-2.5 px-3 text-center font-bold text-amber-400 bg-slate-900/40 border-r border-slate-700 font-mono">
                        {row.enteredSubjectsCount > 0 ? (
                          <div>
                            <div className="text-sm">{row.totalMarksSum}</div>
                            <div className="text-[9px] font-normal text-slate-500">
                              ({row.enteredSubjectsCount} sub)
                            </div>
                          </div>
                        ) : (
                          '-'
                        )}
                      </td>

                      {/* Senior CGPA vs Junior Average */}
                      {isSenior ? (
                        <>
                          <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-300 border-r border-slate-800">
                            {row.totalUnits || '-'}
                          </td>
                          <td className="py-2.5 px-2 text-center font-mono font-semibold text-amber-300 border-r border-slate-800">
                            {row.totalQualityPoints ? row.totalQualityPoints.toFixed(1) : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono font-black text-emerald-400 text-sm bg-slate-900/40 border-r border-slate-700">
                            <div>
                              {effectiveExamPeriod === 'first-half'
                                ? (row.firstHalfGpa ?? row.currentPeriodGpa ?? row.cgpa) !== undefined
                                  ? `${(row.firstHalfGpa ?? row.currentPeriodGpa ?? row.cgpa ?? 0).toFixed(2)}`
                                  : '-'
                                : row.cgpa !== undefined
                                ? `${row.cgpa.toFixed(2)}`
                                : '-'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center text-xs font-semibold text-slate-200">
                            {row.enteredSubjectsCount > 0 ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-800 border border-slate-700 text-amber-300">
                                {row.standing}
                              </span>
                            ) : (
                              '-'
                            )}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="py-2.5 px-3 text-center font-black text-emerald-400 bg-slate-900/40 font-mono text-sm border-r border-slate-800">
                            {row.enteredSubjectsCount > 0 ? `${row.averageScore}%` : '-'}
                          </td>
                          <td className="py-2.5 px-2 text-center font-bold border-r border-slate-800">
                            {row.enteredSubjectsCount > 0 ? (
                              <span className="px-1.5 py-0.5 rounded text-[11px] bg-emerald-500/10 text-emerald-300 font-bold">
                                {calculateSubjectGrade(row.averageScore)}
                              </span>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center text-xs font-medium text-slate-300">
                            {row.enteredSubjectsCount > 0 ? row.standing : '-'}
                          </td>
                        </>
                      )}

                      {/* Row Actions: Attendance, Clear Scores, Remove */}
                      <td className="py-2.5 px-2 text-center border-l border-slate-700/80 bg-slate-900/40">
                        <div className="flex items-center justify-center gap-1.5">
                          <a
                            href={`/?tab=student-profile&student=${encodeURIComponent(row.student.studentId || String(row.student.id))}&term=${encodeURIComponent(selectedTerm)}&period=${effectiveExamPeriod === 'first-half' ? 'first-half' : 'terminal'}&view=slip`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-indigo-300 hover:text-indigo-200 transition border border-indigo-500/30"
                            title={`Open ${studentName}'s portal & report card in new tab`}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          {canPrintClassResults && (
                            <button
                              type="button"
                              onClick={() => {
                                loadRemarks();
                                setSelectedSingleStudentCard(row);
                              }}
                              className="px-2 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 hover:text-white transition cursor-pointer border border-emerald-500/40 flex items-center gap-1 text-[11px] font-bold"
                              title={`Print official report card for ${studentName} (One-by-One)`}
                            >
                              <Printer className="w-3.5 h-3.5 text-amber-300" />
                              <span className="hidden xl:inline">Print Card</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setEditingStudentProfile(row.student)}
                            className="p-1.5 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 hover:text-indigo-300 transition cursor-pointer border border-indigo-500/30"
                            title={`Edit profile details for ${studentName} (Class Teacher / Admin)`}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenCommentModal(row.student)}
                            className="p-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 hover:text-amber-300 transition cursor-pointer border border-amber-500/30"
                            title={`Edit official Class Teacher's Comment & Principal's Comment for ${studentName}`}
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenAttendanceModal(row.student, row.attendance)}
                            className="p-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 hover:text-emerald-300 transition cursor-pointer border border-emerald-500/30"
                            title="Add/Edit attendance (Days opened & present -> auto absent) and Save to Student Portal"
                          >
                            <Clock className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteStudentScores(row.student)}
                            className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 transition cursor-pointer border border-rose-500/30"
                            title={`Delete / Clear broadsheet scores for ${studentName}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveStudentFromBroadsheet(row.student)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 transition cursor-pointer border border-slate-700"
                            title={`Remove ${studentName} from this broadsheet class view`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }))}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer Statistics Bar */}
        <div className="p-4 bg-slate-900 border-t border-slate-700 flex flex-wrap items-center justify-between text-xs text-slate-400 gap-3 print:hidden">
          <div className="flex items-center gap-4 flex-wrap">
            <span>
              Total Scholars: <strong className="text-white">{broadsheetRows.length}</strong>
            </span>
            <span>
              Recorded Scholars:{' '}
              <strong className="text-white">
                {broadsheetRows.filter((r) => r.enteredSubjectsCount > 0).length}
              </strong>
            </span>
            {isSenior ? (
              <span>
                {effectiveExamPeriod === 'first-half' ? 'Class Mean First Half GPA:' : 'Class Mean CGPA:'}{' '}
                <strong className="text-emerald-400 font-mono">
                  {broadsheetRows.filter((r) => r.enteredSubjectsCount > 0).length > 0
                    ? (
                        broadsheetRows
                          .filter((r) => r.enteredSubjectsCount > 0)
                          .reduce(
                            (acc, r) =>
                              acc +
                              (effectiveExamPeriod === 'first-half'
                                ? r.firstHalfGpa ?? r.currentPeriodGpa ?? r.cgpa ?? 0
                                : r.cgpa || 0),
                            0
                          ) /
                        broadsheetRows.filter((r) => r.enteredSubjectsCount > 0).length
                      ).toFixed(2)
                    : '0.00'}{' '}
                  / 5.00 (2 Units/Sub)
                </strong>
              </span>
            ) : (
              <span>
                Class Average:{' '}
                <strong className="text-emerald-400 font-mono">
                  {broadsheetRows.filter((r) => r.enteredSubjectsCount > 0).length > 0
                    ? (
                        broadsheetRows
                          .filter((r) => r.enteredSubjectsCount > 0)
                          .reduce((acc, r) => acc + r.averageScore, 0) /
                        broadsheetRows.filter((r) => r.enteredSubjectsCount > 0).length
                      ).toFixed(1)
                    : '0.0'}
                  %
                </strong>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400">
              Grading Format: A1 = 5 point • B2 = 4 point • B3 = 4 point • C4 = 3 point • C5 = 3 point • C6 = 3 point • D7 = 2 point • E8 = 1 point • F9 (≤40) = POOR PERFORMANCE
            </span>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* MODAL 1: EDIT / INPUT SUBJECT SCORE CELL                 */}
      {/* ======================================================== */}
      {editModalOpen && activeCell && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Edit2 className="w-4 h-4 text-amber-400" />
                  Score Entry &amp; Edit: {activeCell.subject.name}
                </h3>
                <span className="text-xs text-slate-400">
                  {formatStudentFullName(activeCell.student)} ({activeCell.student.studentId}) •{' '}
                  {selectedClass} • {selectedTerm} ({selectedSession})
                </span>
              </div>
              <button
                onClick={() => setEditModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCellScore} className="space-y-4">
              <div className="p-3 bg-slate-800/70 border border-slate-700 rounded-xl text-xs text-slate-300">
                <div className="font-semibold text-amber-300 mb-0.5">
                  Exam Period:{' '}
                  {isSecondary
                    ? effectiveExamPeriod === 'first-half'
                      ? '1st Half Exam (6th Week)'
                      : 'Terminal Exam'
                    : 'Terminal Exam (Single per Term)'}
                </div>
                <div>
                  Continuous Assessment (CA) / Test is marked over <strong>40</strong>, and Main Examination is marked over <strong>60</strong>. Both amount to what the student scored out of <strong>100</strong>.
                  You can input them at different times; each subject's scores will remain saved and intact.
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Continuous Assessment / Test Score
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      max={40}
                      step="any"
                      value={inputTestScore}
                      onChange={(e) => setInputTestScore(e.target.value)}
                      placeholder="0 - 40"
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-amber-400"
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-mono font-bold">40</span>
                  </div>
                  <span className="text-[10px] text-slate-400 mt-0.5 block">Max: 40 marks (CA / 6th wk test)</span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Main Examination Score
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      max={60}
                      step="any"
                      value={inputExamScore}
                      onChange={(e) => setInputExamScore(e.target.value)}
                      placeholder="0 - 60"
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-amber-400"
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-mono font-bold">60</span>
                  </div>
                  <span className="text-[10px] text-slate-400 mt-0.5 block">Examination (60 marks)</span>
                </div>
              </div>

              {/* Live Preview Box */}
              <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-[11px] text-slate-400 block">Computed Subject Total:</span>
                  <span className="text-xl font-black text-amber-300 font-mono">
                    {liveTotal} <span className="text-xs text-slate-400 font-semibold">(100)</span>
                  </span>
                  <span className="text-[10px] text-slate-500 block">
                    (CA: {liveTest} + Exam: {liveExam})
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[11px] text-slate-400 block">Grade Equivalent:</span>
                  <span
                    className={`text-base font-bold font-mono px-2 py-0.5 rounded ${
                      liveGrade.startsWith('A')
                        ? 'text-emerald-400 bg-emerald-500/10'
                        : liveGrade.startsWith('B')
                        ? 'text-blue-400 bg-blue-500/10'
                        : liveGrade.startsWith('C')
                        ? 'text-amber-400 bg-amber-500/10'
                        : 'text-rose-400 bg-rose-500/10'
                    }`}
                  >
                    {liveGrade}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-800">
                {(activeCell.currentTotal || activeCell.currentTest || activeCell.currentExam || activeCell.testId || activeCell.examId || activeCell.generalId) ? (
                  <button
                    type="button"
                    onClick={handleDeleteCellScore}
                    disabled={inputSaving}
                    className="px-3.5 py-2 text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear / Delete Score
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditModalOpen(false)}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={inputSaving}
                    className="px-5 py-2 bg-emerald-700 hover:bg-emerald-600 text-white rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer shadow-lg shadow-emerald-900/30 disabled:opacity-50"
                  >
                    <Save className="w-4 h-4 text-amber-400" />
                    {inputSaving ? 'Saving Score...' : 'Save & Calculate'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 2: ADD NEW SUBJECT TO BROADSHEET                   */}
      {/* ======================================================== */}
      {addSubjectModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 shadow-2xl relative animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-emerald-400" />
                Add New Subject to Broadsheet
              </h3>
              <button
                onClick={() => setAddSubjectModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddNewSubject} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Subject Name *</label>
                <input
                  type="text"
                  required
                  value={newSubjectName}
                  onChange={(e) => setNewSubjectName(e.target.value)}
                  placeholder="e.g. Further Mathematics, Civic Education"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Subject Code</label>
                <input
                  type="text"
                  value={newSubjectCode}
                  onChange={(e) => setNewSubjectCode(e.target.value)}
                  placeholder="e.g. FTH, CIV"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white uppercase focus:outline-none focus:border-indigo-500 font-mono"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setAddSubjectModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-indigo-700 hover:bg-indigo-600 text-white rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer shadow"
                >
                  <Plus className="w-4 h-4" />
                  Add Subject
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 3: EDIT EXISTING SUBJECT                           */}
      {/* ======================================================== */}
      {editSubjectModalOpen && subjectToEdit && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 shadow-2xl relative animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-amber-400" />
                Edit Subject Details
              </h3>
              <button
                onClick={() => setEditSubjectModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditSubject} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Subject Name *</label>
                <input
                  type="text"
                  required
                  value={editSubjectName}
                  onChange={(e) => setEditSubjectName(e.target.value)}
                  placeholder="Subject Name"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Subject Code</label>
                <input
                  type="text"
                  value={editSubjectCode}
                  onChange={(e) => setEditSubjectCode(e.target.value)}
                  placeholder="e.g. MTH, ENG"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white uppercase focus:outline-none focus:border-amber-400 font-mono"
                />
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={handleDeleteSubject}
                  disabled={savingSubjectEdit}
                  className="px-3 py-2 text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                  title="Remove this subject from the broadsheet"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Subject
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditSubjectModalOpen(false)}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingSubjectEdit}
                    className="px-5 py-2 bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold rounded-xl text-xs flex items-center gap-2 transition cursor-pointer shadow disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    {savingSubjectEdit ? 'Updating...' : 'Save Changes'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 4: TEACHER ATTENDANCE INPUT MODAL                  */}
      {/* ======================================================== */}
      {attendanceModalOpen && attendanceStudent && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 shadow-2xl relative animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-400" />
                Record Scholar Attendance (Sync to Portal)
              </h3>
              <button
                onClick={() => setAttendanceModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAttendance} className="space-y-4">
              <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700 text-xs space-y-1">
                <span className="text-slate-400 block font-medium">Scholar Details:</span>
                <p className="font-bold text-white text-sm">
                  {formatStudentFullName(attendanceStudent)}
                </p>
                <p className="text-emerald-400 font-mono text-[11px]">
                  ID: {attendanceStudent.studentId} • Class: {selectedClass} • Session: {selectedSession} ({selectedTerm})
                </p>
                {(attendanceStudent.parentName || attendanceStudent.parentPhone) && (
                  <p className="text-amber-300 font-mono text-[11px] pt-1 border-t border-slate-700/80">
                    Guardian: {attendanceStudent.parentName || 'Recorded'} {attendanceStudent.parentPhone ? `(${attendanceStudent.parentPhone})` : ''}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Times School Opened *
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="300"
                    required
                    value={inputTimesOpened}
                    onChange={(e) => setInputTimesOpened(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-400"
                  />
                  <span className="text-[10px] text-slate-500 mt-0.5 block">Official term school days</span>
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Times Present *
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={Number(inputTimesOpened) || 300}
                    required
                    value={inputTimesPresent}
                    onChange={(e) => setInputTimesPresent(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-400"
                  />
                  <span className="text-[10px] text-slate-500 mt-0.5 block">Days scholar attended</span>
                </div>
              </div>

              {/* Computed live summary: auto-generates absent days */}
              <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl text-xs flex items-center justify-between">
                <div>
                  <span className="text-slate-400 block text-[10px]">Auto-Generated Absent Days:</span>
                  <span className="font-mono font-bold text-rose-400 text-sm">
                    {Math.max(0, (Number(inputTimesOpened) || 0) - (Number(inputTimesPresent) || 0))} days absent
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-slate-400 block text-[10px]">Attendance Punctuality Rate:</span>
                  <span className="font-mono font-bold text-emerald-400 text-sm">
                    {Number(inputTimesOpened) > 0
                      ? `${(
                          (Math.min(Number(inputTimesOpened), Number(inputTimesPresent)) /
                            Number(inputTimesOpened)) *
                          100
                        ).toFixed(1)}%`
                      : '0%'}
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setAttendanceModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAttendance}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition cursor-pointer shadow-lg shadow-emerald-950 disabled:opacity-50"
                >
                  <Save className="w-4 h-4 text-amber-300" />
                  {savingAttendance ? 'Saving & Syncing...' : 'Save Attendance to Student Portal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 5: SET CLASS SCHOOL DAYS (BULK OPENED DAYS)        */}
      {/* ======================================================== */}
      {bulkDaysModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 shadow-2xl relative animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Calendar className="w-4 h-4 text-amber-400" />
                Set Term School Days for {selectedClass}
              </h3>
              <button
                onClick={() => setBulkDaysModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveClassSchoolDays} className="space-y-4">
              <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700 text-xs space-y-1">
                <p className="font-semibold text-amber-300">Class Attendance Master Setting</p>
                <p className="text-slate-300">
                  Enter the total number of days the school was opened for <strong>{selectedClass}</strong> during <strong>{selectedTerm} ({selectedSession})</strong>.
                  This will automatically calculate absent days for all enrolled scholars and reflect on their student portals!
                </p>
              </div>

              <div>
                <label className="block font-semibold text-xs text-slate-300 mb-1">
                  Total Days School Opened *
                </label>
                <input
                  type="number"
                  min="1"
                  max="300"
                  required
                  value={inputClassSchoolDays}
                  onChange={(e) => setInputClassSchoolDays(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white font-mono text-base font-bold focus:outline-none focus:border-amber-400"
                  placeholder="e.g. 115"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Applicable to all {broadsheetRows.length} scholars in this class ledger.
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setBulkDaysModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingClassDays}
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-600 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition cursor-pointer shadow-lg shadow-emerald-950 disabled:opacity-50"
                >
                  <Save className="w-4 h-4 text-amber-300" />
                  {savingClassDays ? 'Applying to Class...' : 'Apply & Save Class School Days'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* PRINTABLE BROADSHEET (LANDSCAPE MASTER LEDGER)           */}
      {/* ======================================================== */}
      {showPrintPreview && (
        <div className="p-4 bg-emerald-950/40 border border-emerald-500/40 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-emerald-300 print:hidden">
          <div className="flex items-center gap-2">
            <Eye className="w-5 h-5 text-amber-400 shrink-0" />
            <span>
              <strong>Official Broadsheet Print Preview Active:</strong> Below is the exact high-contrast landscape institutional ledger that will be printed or exported to PDF.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => window.print()}
              className="px-4 py-2 bg-emerald-700 hover:bg-emerald-600 text-white rounded-xl font-bold flex items-center gap-1.5 shadow cursor-pointer"
            >
              <Printer className="w-4 h-4 text-amber-300" />
              Print / Save PDF Now
            </button>
            <button
              onClick={() => setShowPrintPreview(false)}
              className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-semibold cursor-pointer"
            >
              Close Preview
            </button>
          </div>
        </div>
      )}

      <div
        className={`${
          batchPrintOpen || selectedSingleStudentCard
            ? 'hidden print:hidden'
            : showPrintPreview
            ? 'block border-4 border-slate-700 p-6 sm:p-8 bg-white text-black rounded-3xl my-6 shadow-2xl overflow-x-auto'
            : 'hidden print:block'
        } print:w-full print:p-0 print:m-0 print:bg-white print:text-black`}
      >
        {/* Print Stylesheet */}
        <style dangerouslySetInnerHTML={{
          __html: `
            @page {
              size: landscape;
              margin: 8mm;
            }
            @media print {
              body {
                background: white !important;
                color: black !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
            }
          `
        }} />

        {/* Print Header */}
        <div className="flex items-center justify-between border-b-2 border-black pb-4 mb-3">
          <div className="flex items-center gap-4">
            <img src={FIS_LOGOS.crest} alt="FIS Crest" className="h-16 w-auto object-contain" />
            <div>
              <h1 className="text-xl font-black uppercase tracking-tight text-black">
                Fenster International School
              </h1>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-800">
                Institutional Academic Registry • Official Master Class Broadsheet
              </p>
              <p className="text-[10px] text-slate-600">
                Excellence in Academics & Moral Discipline • Institutional Examination Ledger
              </p>
            </div>
          </div>
          <div className="text-right text-[11px] space-y-0.5">
            <div>
              <span className="font-semibold text-slate-700">Class: </span>
              <strong className="font-bold text-black uppercase">{selectedClass}</strong>
            </div>
            <div>
              <span className="font-semibold text-slate-700">Academic Session: </span>
              <strong className="font-bold text-black">{selectedSession}</strong>
            </div>
            <div>
              <span className="font-semibold text-slate-700">Term / Examination: </span>
              <strong className="font-bold text-black">
                {selectedTerm} • {isSecondary ? (examPeriod === 'first-half' ? '1st Half Exam (6th Wk)' : 'Terminal Exam') : 'Terminal Examination'}
              </strong>
            </div>
            <div>
              <span className="font-semibold text-slate-700">Grading Standard: </span>
              <strong className="font-bold text-black">
                {isSenior ? 'Senior Secondary 5.0 CGPA Scale (2 Credit Units/Subject)' : 'Junior / Primary Terminal Class Average (%)'}
              </strong>
            </div>
          </div>
        </div>

        {/* Print Summary Strip */}
        <div className="flex items-center justify-between text-[10px] bg-slate-100 border border-slate-300 px-3 py-1.5 mb-3 font-semibold text-slate-800">
          <span>Enrolled Scholars: {broadsheetRows.length}</span>
          <span>Subjects Evaluated: {availableSubjects.length}</span>
          <span>
            {isSenior
              ? `Class Mean CGPA: ${(broadsheetRows.filter((r) => r.enteredSubjectsCount > 0).reduce((acc, r) => acc + (r.cgpa || 0), 0) / Math.max(1, broadsheetRows.filter((r) => r.enteredSubjectsCount > 0).length)).toFixed(2)} / 5.00`
              : `Class Terminal Average: ${(broadsheetRows.filter((r) => r.enteredSubjectsCount > 0).reduce((acc, r) => acc + r.averageScore, 0) / Math.max(1, broadsheetRows.filter((r) => r.enteredSubjectsCount > 0).length)).toFixed(1)}%`}
          </span>
          <span>Date Compiled: {new Date().toLocaleDateString('en-GB')}</span>
        </div>

        {/* Print Table */}
        <table className="w-full text-left text-[10px] border-collapse border border-black">
          <thead>
            <tr className="bg-slate-200 text-black font-bold border-b border-black">
              <th className="p-1 border border-black text-center w-8">#</th>
              <th className="p-1 border border-black min-w-[130px]">Scholar Name</th>
              <th className="p-1 border border-black text-center w-20">Admission ID</th>
              <th className="p-1 border border-black text-center w-16">Attendance</th>
              {availableSubjects.map((sub, idx) => (
                <th key={`print_th_${sub.id}_${sub.code || ''}_${idx}`} className="p-1 border border-black text-center min-w-[70px]">
                  <div className="font-bold truncate max-w-[80px] mx-auto">{sub.name}</div>
                  <div className="text-[8px] font-normal text-slate-700">CA|Ex|Tot|G</div>
                </th>
              ))}
              <th className="p-1 border border-black text-center font-bold min-w-[50px]">Total</th>
              {isSenior ? (
                <>
                  <th className="p-1 border border-black text-center font-bold w-12">Units</th>
                  <th className="p-1 border border-black text-center font-bold w-12">TQP</th>
                  <th className="p-1 border border-black text-center font-black w-16">CGPA (5.0)</th>
                  <th className="p-1 border border-black text-center font-bold min-w-[80px]">Standing</th>
                </>
              ) : (
                <>
                  <th className="p-1 border border-black text-center font-black w-14">Avg (%)</th>
                  <th className="p-1 border border-black text-center font-bold w-10">Grade</th>
                  <th className="p-1 border border-black text-center font-bold min-w-[80px]">Standing</th>
                </>
              )}
              <th className="p-1 border border-black text-center font-bold w-10">Pos</th>
            </tr>
          </thead>
          <tbody>
            {broadsheetRows.map((r, idx) => (
              <tr key={`print_tr_${r.student.id}_${r.student.studentId || ''}_${idx}`} className="border-b border-black">
                <td className="p-1 border border-black text-center font-mono">{idx + 1}</td>
                <td className="p-1 border border-black font-semibold truncate max-w-[130px]">
                  <div>{formatStudentFullName(r.student)}</div>
                  {(r.student.parentName || r.student.parentPhone) && (
                    <div className="text-[7.5px] font-normal text-slate-700 leading-tight">
                      👤 {r.student.parentName || 'Guardian'} {r.student.parentPhone ? `(${r.student.parentPhone})` : ''}
                    </div>
                  )}
                </td>
                <td className="p-1 border border-black text-center font-mono">{r.student.studentId}</td>
                <td className="p-1 border border-black text-center font-mono text-[9px]">
                  {r.attendance.timesPresent}/{r.attendance.timesOpened}
                </td>
                {availableSubjects.map((sub, sIdx) => {
                  const cell = r.subjectCells[sub.id];
                  return (
                    <td key={`print_td_${r.student.id}_${sub.id}_${sIdx}`} className="p-1 border border-black text-center font-mono text-[9px]">
                      {cell && cell.totalScore !== null ? (
                        <span>
                          {cell.testScore ?? '-'}|{cell.examScore ?? '-'}|<strong>{cell.totalScore}</strong>|{cell.grade}
                        </span>
                      ) : (
                        '-'
                      )}
                    </td>
                  );
                })}
                <td className="p-1 border border-black text-center font-mono font-bold">
                  {r.enteredSubjectsCount > 0 ? r.totalMarksSum : '-'}
                </td>
                {isSenior ? (
                  <>
                    <td className="p-1 border border-black text-center font-mono">{r.totalUnits || '-'}</td>
                    <td className="p-1 border border-black text-center font-mono">{r.totalQualityPoints || '-'}</td>
                    <td className="p-1 border border-black text-center font-mono font-black text-[11px]">
                      {r.cgpa !== undefined ? r.cgpa.toFixed(2) : '-'}
                    </td>
                    <td className="p-1 border border-black text-center text-[9px] font-semibold">
                      {r.standing}
                    </td>
                  </>
                ) : (
                  <>
                    <td className="p-1 border border-black text-center font-mono font-black text-[11px]">
                      {r.enteredSubjectsCount > 0 ? `${r.averageScore}%` : '-'}
                    </td>
                    <td className="p-1 border border-black text-center font-bold">
                      {r.enteredSubjectsCount > 0 ? calculateSubjectGrade(r.averageScore) : '-'}
                    </td>
                    <td className="p-1 border border-black text-center text-[9px] font-semibold">
                      {r.standing}
                    </td>
                  </>
                )}
                <td className="p-1 border border-black text-center font-mono font-bold">
                  {r.rank ? `${r.rank}` : '-'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Print Signatures */}
        <div className="grid grid-cols-3 gap-8 mt-8 pt-4 border-t border-black text-center text-[10px]">
          <div>
            <div className="border-b border-black w-3/4 mx-auto mb-1" />
            <span className="font-bold uppercase">Form Teacher / Class Master</span>
          </div>
          <div>
            <div className="border-b border-black w-3/4 mx-auto mb-1" />
            <span className="font-bold uppercase">Head of Department / Academic Dean</span>
          </div>
          <div>
            <div className="border-b border-black w-3/4 mx-auto mb-1" />
            <span className="font-bold uppercase">Principal / Institutional Director</span>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* BATCH PRINT ALL REPORT CARDS MODAL / OVERLAY            */}
      {/* ======================================================== */}
      {batchPrintOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/95 backdrop-blur-md p-2 sm:p-6 print:static print:p-0 print:m-0 print:bg-white print:overflow-visible">
          {/* Print Stylesheet for Batch Report Cards: Portrait, 1 page per scholar */}
          <style dangerouslySetInnerHTML={{
            __html: `
              @page {
                size: A4 portrait;
                margin: 4mm 5mm;
              }
              @media print {
                body {
                  background: white !important;
                  color: black !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }
                .batch-print-modal-bar, .single-print-modal-bar, .card-screen-toolbar {
                  display: none !important;
                }
                .batch-report-card-sheet {
                  page-break-after: always !important;
                  break-after: page !important;
                  border: none !important;
                  box-shadow: none !important;
                  margin: 0 !important;
                  padding: 1.5mm 0 !important;
                  background: white !important;
                  color: black !important;
                  box-sizing: border-box !important;
                  overflow: visible !important;
                  height: auto !important;
                  max-height: none !important;
                }
                .batch-report-card-sheet:last-child {
                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }
              }
            `
          }} />

          {/* Sticky Controls Header (Hidden in Print) */}
          <div className="batch-print-modal-bar max-w-5xl mx-auto mb-6 bg-slate-900 border border-slate-700 p-4 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4 shadow-2xl sticky top-2 z-50 print:hidden">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                <Printer className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <span>Batch Official Report Cards — {selectedClass}</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                    {broadsheetRows.length} Scholars
                  </span>
                </h3>
                <p className="text-[11px] text-slate-400">
                  {selectedTerm} • {selectedSession} • {effectiveExamPeriod === 'first-half' ? 'First Half (6th Week) Exam' : 'Terminal Exam'} • Fits strictly 1 page each
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-700">
                <button
                  type="button"
                  onClick={() => setExamPeriod('first-half')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    examPeriod === 'first-half'
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  First Half Score
                </button>
                <button
                  type="button"
                  onClick={() => setExamPeriod('terminal')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    examPeriod === 'terminal'
                      ? 'bg-emerald-600 text-white shadow'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  Terminal Score
                </button>
              </div>

              <button
                type="button"
                onClick={() => triggerPrintForPeriod('first-half')}
                className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-extrabold transition flex items-center gap-2 shadow-lg shadow-amber-950/50 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-slate-950" />
                Print First Half Result ({broadsheetRows.length})
              </button>
              <button
                type="button"
                onClick={() => triggerPrintForPeriod('terminal')}
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-lg shadow-emerald-950 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-amber-300" />
                Print Terminal Result ({broadsheetRows.length})
              </button>
              <button
                type="button"
                onClick={() => setBatchPrintOpen(false)}
                className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5"
              >
                <X className="w-4 h-4" />
                Close
              </button>
            </div>
          </div>

          {/* All Scholars Report Cards List */}
          <div className="max-w-4xl mx-auto space-y-8 print:space-y-0 print:max-w-none">
            {broadsheetRows.length === 0 ? (
              <div className="p-12 text-center text-slate-400 bg-slate-900 rounded-3xl border border-slate-800">
                No scholars currently enrolled in {selectedClass}.
              </div>
            ) : (
              broadsheetRows.map((row, rIdx) => renderOfficialReportCard(row, 'batch', rIdx))
            )}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* SINGLE SCHOLAR REPORT CARD MODAL / ONE-BY-ONE PRINT VIEW */}
      {/* ======================================================== */}
      {selectedSingleStudentCard && (() => {
        const liveSingleStudentRow =
          broadsheetRows.find(
            (r) =>
              String(r.student.id) === String(selectedSingleStudentCard.student.id) ||
              (r.student.studentId && r.student.studentId === selectedSingleStudentCard.student.studentId)
          ) || selectedSingleStudentCard;

        return (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/95 backdrop-blur-md p-2 sm:p-6 print:static print:p-0 print:m-0 print:bg-white print:overflow-visible">
          {/* Print Stylesheet for Single Report Card: Portrait, 1 page */}
          <style dangerouslySetInnerHTML={{
            __html: `
              @page {
                size: A4 portrait;
                margin: 4mm 5mm;
              }
              @media print {
                body {
                  background: white !important;
                  color: black !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }
                .single-print-modal-bar, .batch-print-modal-bar, .card-screen-toolbar {
                  display: none !important;
                }
                .single-report-card-sheet {
                  border: none !important;
                  box-shadow: none !important;
                  margin: 0 !important;
                  padding: 1.5mm 0 !important;
                  background: white !important;
                  color: black !important;
                  box-sizing: border-box !important;
                  overflow: visible !important;
                  height: auto !important;
                  max-height: none !important;
                }
              }
            `
          }} />

          {/* Sticky Controls Header (Hidden in Print) */}
          <div className="single-print-modal-bar max-w-4xl mx-auto mb-6 bg-slate-900 border border-slate-700 p-4 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4 shadow-2xl sticky top-2 z-50 print:hidden">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <span>Official Report Card — {formatStudentFullName(liveSingleStudentRow.student)}</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-800 text-slate-300 border border-slate-700">
                    {liveSingleStudentRow.student.studentId || liveSingleStudentRow.student.id}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-400">
                  {selectedClass} • {selectedTerm} • {selectedSession} • {effectiveExamPeriod === 'first-half' ? 'First Half Exam' : 'Terminal Exam'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-700">
                <button
                  type="button"
                  onClick={() => setExamPeriod('first-half')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    examPeriod === 'first-half'
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  First Half Score
                </button>
                <button
                  type="button"
                  onClick={() => setExamPeriod('terminal')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    examPeriod === 'terminal'
                      ? 'bg-emerald-600 text-white shadow'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  Terminal Score
                </button>
              </div>

              <button
                type="button"
                onClick={() => triggerPrintForPeriod('first-half')}
                className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-extrabold transition flex items-center gap-2 shadow-lg shadow-amber-950/50 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-slate-950" />
                Print First Half Result
              </button>
              <button
                type="button"
                onClick={() => triggerPrintForPeriod('terminal')}
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-lg shadow-emerald-950 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-amber-300" />
                Print Terminal Result
              </button>
              <a
                href={`/?tab=student-profile&student=${encodeURIComponent(liveSingleStudentRow.student.studentId || String(liveSingleStudentRow.student.id))}&term=${encodeURIComponent(selectedTerm)}&period=${effectiveExamPeriod === 'first-half' ? 'first-half' : 'terminal'}&view=slip`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2.5 bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-300 border border-indigo-500/40 rounded-xl text-xs font-semibold transition flex items-center gap-1.5"
                title="Open official report card in another browser tab"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                New Tab
              </a>
              {(canEditTeacherComment || canEditPrincipalComment) && (
                <button
                  type="button"
                  onClick={() => handleOpenCommentModal(liveSingleStudentRow.student)}
                  className="px-3.5 py-2.5 bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/40 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5"
                  title="Edit official scholar comments"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  Edit Comments
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectedSingleStudentCard(null);
                  setBatchPrintOpen(true);
                }}
                className="px-3 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition cursor-pointer"
                title="Switch to printing all cards for this class at once"
              >
                Print All Cards At Once ({broadsheetRows.length})
              </button>
              <button
                type="button"
                onClick={() => setSelectedSingleStudentCard(null)}
                className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5"
              >
                <X className="w-4 h-4" />
                Close
              </button>
            </div>
          </div>

          {/* The Single Scholar Report Card Sheet */}
          <div className="max-w-4xl mx-auto print:max-w-none">
            {renderOfficialReportCard(liveSingleStudentRow, 'single')}
          </div>
        </div>
        );
      })()}

      {/* Dedicated Comment Modal for Class Teacher & Principal */}
      {commentModalOpen && commentTargetStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 max-w-xl w-full shadow-2xl relative text-left">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-amber-500/10 text-amber-400 rounded-xl border border-amber-500/20">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    Official Scholar Comments &amp; Endorsement
                  </h3>
                  <p className="text-xs text-slate-400">
                    {formatStudentFullName(commentTargetStudent)} • {commentTargetStudent.studentId} ({selectedClass})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCommentModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 my-4">
              {/* Class Teacher's Comment Field */}
              <div className="p-3.5 bg-slate-950/80 rounded-2xl border border-slate-800">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                    <GraduationCap className="w-4 h-4 text-amber-400" />
                    Class Teacher's Comment
                  </label>
                  {!canEditTeacherComment && (
                    <span className="text-[10px] text-slate-500 italic">
                      Class Teacher only
                    </span>
                  )}
                </div>
                {canEditTeacherComment ? (
                  <textarea
                    rows={3}
                    value={commentDraftTeacher}
                    onChange={(e) => setCommentDraftTeacher(e.target.value)}
                    placeholder="Enter official Class Teacher's evaluation and academic remarks..."
                    className="w-full bg-slate-900 border border-slate-700 focus:border-amber-400 rounded-xl p-2.5 text-xs text-white focus:outline-none transition"
                  />
                ) : (
                  <p className="text-xs text-slate-300 italic p-2 bg-slate-900/60 rounded-xl border border-slate-800">
                    "{commentDraftTeacher || 'No comment authored yet.'}"
                  </p>
                )}
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Authorizing Role: <strong>Designated Class Teacher</strong>
                </span>
              </div>

              {/* Principal's Comment Field */}
              <div className="p-3.5 bg-slate-950/80 rounded-2xl border border-slate-800">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-emerald-400" />
                    Principal's Comment
                  </label>
                  {!canEditPrincipalComment && (
                    <span className="text-[10px] text-slate-500 italic">
                      Principal &amp; Admin only
                    </span>
                  )}
                </div>
                {canEditPrincipalComment ? (
                  <textarea
                    rows={3}
                    value={commentDraftPrincipal}
                    onChange={(e) => setCommentDraftPrincipal(e.target.value)}
                    placeholder="Enter official School Principal's comment and executive remarks..."
                    className="w-full bg-slate-900 border border-slate-700 focus:border-emerald-400 rounded-xl p-2.5 text-xs text-white focus:outline-none transition"
                  />
                ) : (
                  <p className="text-xs text-slate-300 italic p-2 bg-slate-900/60 rounded-xl border border-slate-800">
                    "{commentDraftPrincipal || 'No Principal comment authored yet.'}"
                  </p>
                )}
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Authorizing Authority: <strong>School Principal &amp; School Administration</strong>
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setCommentModalOpen(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer transition"
              >
                Cancel
              </button>
              {(canEditTeacherComment || canEditPrincipalComment) && (
                <button
                  type="button"
                  onClick={handleSaveStudentCommentsModal}
                  disabled={savingComments}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer shadow-lg shadow-emerald-950 transition disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingComments ? 'Saving...' : 'Save Comments'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Class Teacher / Admin Student Profile Editor Modal */}
      {editingStudentProfile && (
        <EditStudentModal
          student={editingStudentProfile}
          onClose={() => setEditingStudentProfile(null)}
          onStudentUpdated={(updatedStudent) => {
            setEditingStudentProfile(null);
            setStatusMsg({
              type: 'success',
              text: `Student profile updated for ${updatedStudent.firstName} ${updatedStudent.surname} (${updatedStudent.studentId})!`,
            });
            loadData();
          }}
        />
      )}
    </div>
  );
};
