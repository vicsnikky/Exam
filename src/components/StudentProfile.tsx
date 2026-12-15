import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { FIS_LOGOS } from '../constants/branding.ts';
import {
  User,
  GraduationCap,
  Calendar,
  Award,
  TrendingUp,
  PlusCircle,
  Clock,
  BookOpen,
  ArrowLeft,
  FileText,
  Percent,
  CheckCircle,
  HelpCircle,
  Loader2,
  Printer,
  ShieldCheck,
  CheckCircle2,
  Edit2,
  Trash2,
  X,
  Save,
  Sparkles,
  CreditCard,
  MapPin,
  Camera,
  ExternalLink,
} from 'lucide-react';
import { Student, AssessmentRecord, Subject } from '../types/index.ts';
import { fetchAllSubjectsUnified } from '../lib/subjectStore.ts';
import {
  getLocalStudents,
  getInstitutionalVault,
  fetchAllStudentsUnified,
  updateStudent,
  fetchClassTeacherAssignments,
  getClassTeachers,
  getClassTeacherForClass,
  fetchClassTeacherRemark,
  saveClassTeacherRemark,
  fetchStudentComments,
  saveStudentComments,
  uploadStudentPassportPhoto,
  getCachedProfilePhoto,
  fetchStudentAssessmentsFromSupabase,
} from '../lib/schoolStore.ts';
import { PhotoUploadModal } from './PhotoUploadModal.tsx';
import { supabase } from '../supabaseConfig.ts';
import {
  isStudentFeeLocked,
  getStudentFeeLockDetails,
  calculateStudentFeeBreakdown,
  getStudentPayment,
  getStudentFeeAdjustment,
  getAllClassFees,
  getAllFeeAdjustments,
} from '../lib/bursarStore.ts';
import { FeeWithheldNotice } from './FeeWithheldNotice.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { EditStudentModal } from './EditStudentModal.tsx';
import { OfficialStampSignature } from './OfficialStampSignature.tsx';
import {
  isSecondaryClass,
  isSeniorSecondaryClass,
  calculateSubjectGrade,
  calculateGradePoint5,
  getGradePointLabel,
  calculateCgpa,
  calculateJuniorAverage,
  isSameClass,
  getExamStageOrder,
  getStageScopeLabel,
  detectAssessmentExamPeriod,
  computeCumulativeCgpaForStudent,
  getClassCurriculumSubjects,
  formatStudentFullName,
} from '../constants/classes.ts';

interface StudentProfileProps {
  studentIdOrId: string | number;
  initialStudent?: Student;
  onBack?: () => void;
  onAddScoreForStudent?: (student: Student) => void;
}

export const StudentProfile: React.FC<StudentProfileProps> = ({
  studentIdOrId,
  initialStudent,
  onBack,
  onAddScoreForStudent,
}) => {
  const { token, user } = useAuth();
  const authToken = token || sessionStorage.getItem('sqams_token') || localStorage.getItem('sqams_token') || '';
  const isStudent = user?.role === 'student' || Boolean(user?.studentId) || Boolean((user as any)?.studentProfile);
  const isBursar = user?.role === 'bursar';
  const hasAdminPrivileges =
    user?.role === 'super_admin' ||
    user?.email?.toLowerCase() === 'victoralo1862@gmail.com' ||
    user?.role === 'director' ||
    user?.role === 'principal' ||
    user?.role === 'admin';
  const canAddScore = !isStudent && !isBursar && Boolean(onAddScoreForStudent);
  const canManageScores = !isStudent && !isBursar;

  const [student, setStudent] = useState<Student | null>(initialStudent || null);
  const [assessments, setAssessments] = useState<AssessmentRecord[]>([]);
  const [mockScores, setMockScores] = useState<any[]>([]);
  const [stats, setStats] = useState({
    totalAssessments: 0,
    averageScore: 0,
    highestScore: 0,
    lowestScore: 0,
  });
  const [subjectPerformance, setSubjectPerformance] = useState<Record<string, any[]>>({});
  const [loading, setLoading] = useState(!initialStudent);
  const [error, setError] = useState<string | null>(null);
  const [profileTab, setProfileTab] = useState<'assessments' | 'mock-results' | 'printable-slip'>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('view') === 'slip' || params.get('period')) return 'printable-slip';
    } catch (_) {}
    return 'assessments';
  });

  // Attendance State (Times school opened, Times present)
  interface AttendanceRecord {
    timesOpened: number;
    timesPresent: number;
    timesAbsent: number;
    rate: number;
    session?: string;
    term?: string;
    updatedAt?: string;
    isDefault?: boolean;
  }
  const [attendance, setAttendance] = useState<AttendanceRecord>({
    timesOpened: 115,
    timesPresent: 110,
    timesAbsent: 5,
    rate: 95.7,
    isDefault: true,
  });
  const [attendanceModalOpen, setAttendanceModalOpen] = useState(false);
  const [inputTimesOpened, setInputTimesOpened] = useState('115');
  const [inputTimesPresent, setInputTimesPresent] = useState('110');
  const [savingAttendance, setSavingAttendance] = useState(false);

  // Edit Score Modal State
  const [editingAssessment, setEditingAssessment] = useState<AssessmentRecord | null>(null);
  const [availableSubjects, setAvailableSubjects] = useState<Subject[]>([]);
  const [editSubjectId, setEditSubjectId] = useState<number | string>('');
  const [editCa, setEditCa] = useState<string>('');
  const [editExam, setEditExam] = useState<string>('');
  const [editComment, setEditComment] = useState<string>('');
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    fetchAllSubjectsUnified(token).then((subs) => {
      if (Array.isArray(subs) && subs.length > 0) {
        setAvailableSubjects(subs);
      }
    }).catch(() => {});
  }, [token]);

  // Financial & Bursary Statement Modal
  const [showFeeModal, setShowFeeModal] = useState(false);
  const [editProfileModalOpen, setEditProfileModalOpen] = useState(false);

  // Photo Upload Modal State
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const studentPhoto =
    student?.photoUrl ||
    (student ? getCachedProfilePhoto(student.studentId || String(student.id)) : null) ||
    null;

  const handleSaveStudentPhoto = async (photoDataUrl: string) => {
    if (!student) return;
    try {
      await uploadStudentPassportPhoto(token, student.studentId || student.id, photoDataUrl);
      setStudent((prev) => (prev ? { ...prev, photoUrl: photoDataUrl } : null));
    } catch (err: any) {
      console.error('Failed to save student photo:', err);
      throw err;
    }
  };

  // Guardian Details Edit Modal
  const [guardianModalOpen, setGuardianModalOpen] = useState(false);
  const [editParentName, setEditParentName] = useState('');
  const [editParentPhone, setEditParentPhone] = useState('');
  const [savingGuardian, setSavingGuardian] = useState(false);

  // Report Card Term & Exam Period Selection
  const [selectedPrintTerm, setSelectedPrintTerm] = useState<'First Term' | 'Second Term' | 'Third Term'>(() => {
    try {
      const p = new URLSearchParams(window.location.search).get('term');
      if (p === 'First Term' || p === 'Second Term' || p === 'Third Term') return p;
    } catch (_) {}
    return 'First Term';
  });
  const [selectedExamType, setSelectedExamType] = useState<'terminal' | 'midterm'>(() => {
    try {
      const p = new URLSearchParams(window.location.search).get('period');
      if (p === 'first-half' || p === 'midterm') return 'midterm';
      if (p === 'terminal') return 'terminal';
    } catch (_) {}
    return 'terminal';
  });
  const hasUserSelectedPeriodRef = useRef<boolean>((() => {
    try {
      return Boolean(new URLSearchParams(window.location.search).get('period'));
    } catch (_) {
      return false;
    }
  })());
  // Assessment Ledger Screen Filter ('all' shows all terms without hiding any subjects)
  const [ledgerTermFilter, setLedgerTermFilter] = useState<'all' | 'First Term' | 'Second Term' | 'Third Term'>('all');

  // Resumption Date (Terminal result card only)
  const [resumptionDate, setResumptionDate] = useState<string>('');
  const [resumptionDraft, setResumptionDraft] = useState<string>('');
  const [editingResumptionDate, setEditingResumptionDate] = useState<boolean>(false);
  const [savingResumptionDate, setSavingResumptionDate] = useState<boolean>(false);

  // Class Teacher & Principal Comment State
  const [assignedClassTeacher, setAssignedClassTeacher] = useState<{ teacherId: string | number; teacherName: string; className: string } | null>(null);
  const [allAssignments, setAllAssignments] = useState<Record<string, any>>({});
  const [classTeacherRemark, setClassTeacherRemark] = useState<string>('');
  const [editingTeacherRemark, setEditingTeacherRemark] = useState<boolean>(false);
  const [remarkDraft, setRemarkDraft] = useState<string>('');
  const [savingRemark, setSavingRemark] = useState<boolean>(false);

  // Dedicated Principal Comment State
  const [principalComment, setPrincipalComment] = useState<string>('');
  const [editingPrincipalComment, setEditingPrincipalComment] = useState<boolean>(false);
  const [principalDraft, setPrincipalDraft] = useState<string>('');
  const [savingPrincipalComment, setSavingPrincipalComment] = useState<boolean>(false);

  // Check if current user is the assigned Class Teacher for this student
  const userAssignedClass =
    user?.assignedClass ||
    (user?.teacherId && allAssignments[user.teacherId]?.className) ||
    (user?.email && allAssignments[user.email.toLowerCase()]?.className) ||
    Object.values(allAssignments).find(
      (a: any) => a?.teacherId && user?.teacherId && String(a.teacherId).toUpperCase() === String(user.teacherId).toUpperCase()
    )?.className;

  const isClassTeacherForThisStudent = Boolean(
    userAssignedClass &&
    student?.currentClass &&
    isSameClass(userAssignedClass, student.currentClass)
  );

  // Permissions:
  // Class Teacher Comment: all faculty teachers and administrators can view and edit
  const canEditClassTeacherRemark = Boolean(user && user.role !== 'student' && user.role !== 'bursar');
  // Principal Comment: strictly only executive and administrative leadership can edit
  const canEditPrincipalComment = hasAdminPrivileges;

  const loadProfile = async () => {
    if (!initialStudent) {
      setLoading(true);
    }
    setError(null);
    try {
      let resolvedStudent: Student | null = initialStudent || null;
      let realAssessments: AssessmentRecord[] = [];
      let realMockScores: any[] = [];
      let initialAttendance: any = null;
      let apiSubjectPerformance: Record<string, any[]> | null = null;

      // 1. Try Backend student profile endpoint (returns student, assessments, attendance, stats, and subject performance in 1 roundtrip)
      const queryId =
        (studentIdOrId && String(studentIdOrId).trim() !== '' ? String(studentIdOrId).trim() : null) ||
        (initialStudent?.studentId ? String(initialStudent.studentId).trim() : null) ||
        (initialStudent?.id ? String(initialStudent.id).trim() : null) ||
        (user?.studentId ? String(user.studentId).trim() : null) ||
        (user?.role === 'student' && (user as any)?.uid ? String((user as any).uid).trim() : null) ||
        '';

      if (queryId) {
        try {
          const res = await fetch(`/api/students/${encodeURIComponent(queryId)}`, {
            headers: {
              Authorization: `Bearer ${authToken}`,
            },
          });
          if (res.ok) {
            const text = await res.text();
            if (text && (text.startsWith('{') || text.startsWith('['))) {
              const data = JSON.parse(text);
              if (data && data.student) {
                resolvedStudent = data.student;
                if (Array.isArray(data.assessments)) {
                  realAssessments = data.assessments;
                }
                if (data.attendance) {
                  initialAttendance = data.attendance;
                }
                if (data.subjectPerformance && typeof data.subjectPerformance === 'object') {
                  apiSubjectPerformance = data.subjectPerformance;
                  setSubjectPerformance(data.subjectPerformance);
                }
              }
            }
          }
        } catch (networkErr) {
          console.warn('Backend student profile fetch fallback:', networkErr);
        }
      }

      // If still no student resolved and user is faculty/admin, fetch first student from roster instead of failing
      if (!resolvedStudent && !queryId) {
        try {
          const listRes = await fetch('/api/students?limit=1', {
            headers: { Authorization: `Bearer ${authToken}` },
          });
          if (listRes.ok) {
            const listData = await listRes.json();
            if (Array.isArray(listData.students) && listData.students.length > 0) {
              const firstSt = listData.students[0];
              const stRes = await fetch(`/api/students/${firstSt.id}`, {
                headers: { Authorization: `Bearer ${authToken}` },
              });
              if (stRes.ok) {
                const data = await stRes.json();
                if (data && data.student) {
                  resolvedStudent = data.student;
                  if (Array.isArray(data.assessments)) realAssessments = data.assessments;
                  if (data.attendance) initialAttendance = data.attendance;
                  if (data.subjectPerformance) setSubjectPerformance(data.subjectPerformance);
                }
              }
            }
          }
        } catch (_) {}
      }

      // 2. If student still not resolved, check unified store & local vault
      if (!resolvedStudent) {
        try {
          const allUnified = await fetchAllStudentsUnified(token);
          const match = allUnified.find(
            (s) =>
              String(s.id) === String(studentIdOrId) ||
              String(s.studentId).toUpperCase() === String(studentIdOrId).toUpperCase()
          );
          if (match) resolvedStudent = match;
        } catch (_) {}
      }

      if (!resolvedStudent) {
        const allLocal = getLocalStudents();
        const vaultStudents = getInstitutionalVault().students || [];
        const combined = [...allLocal, ...vaultStudents];
        const match = combined.find(
          (s) =>
            String(s.id) === String(studentIdOrId) ||
            String(s.studentId).toUpperCase() === String(studentIdOrId).toUpperCase()
        );
        if (match) resolvedStudent = match;
      }

      // 3. If still not resolved, query Supabase students table directly
      if (!resolvedStudent) {
        try {
          const isNumeric = !isNaN(Number(studentIdOrId));
          const query = supabase.from('students').select('*');
          const { data: supaStudents } = isNumeric
            ? await query.eq('id', Number(studentIdOrId)).limit(1)
            : await query.eq('student_id', String(studentIdOrId).toUpperCase().trim()).limit(1);

          if (supaStudents && supaStudents.length > 0) {
            const row = supaStudents[0];
            resolvedStudent = {
              id: row.id,
              studentId: row.student_id,
              firstName: row.first_name,
              middleName: row.middle_name || '',
              surname: row.surname,
              currentClass: row.current_class,
              gender: row.gender || 'Not specified',
              session: row.session || '2026/2027',
              school: row.school || 'Fenster International School',
              parentName: row.parent_name || '',
              parentPhone: row.parent_phone || '',
              email: row.email || '',
              createdAt: row.created_at || new Date().toISOString(),
            };
          }
        } catch (supaErr) {
          console.warn('Supabase student lookup fallback:', supaErr);
        }
      }

      // If resolved, load continuous assessments and mock results
      if (resolvedStudent) {
        // Guarantee parent and guardian details are populated
        const pName = resolvedStudent.parentName || (resolvedStudent as any).parent_name || (user?.studentId === resolvedStudent.studentId ? user.parentName : null);
        const pPhone = resolvedStudent.parentPhone || (resolvedStudent as any).parent_phone || (user?.studentId === resolvedStudent.studentId ? user.parentPhone : null);
        if (pName) resolvedStudent.parentName = pName;
        if (pPhone) resolvedStudent.parentPhone = pPhone;

        if (!resolvedStudent.parentName || !resolvedStudent.parentPhone) {
          try {
            const allLocal = getLocalStudents();
            const foundLocal = allLocal.find((s) => s.id === resolvedStudent!.id || s.studentId === resolvedStudent!.studentId);
            if (foundLocal) {
              if (!resolvedStudent.parentName && foundLocal.parentName) resolvedStudent.parentName = foundLocal.parentName;
              if (!resolvedStudent.parentPhone && foundLocal.parentPhone) resolvedStudent.parentPhone = foundLocal.parentPhone;
            }
          } catch (_) {}
        }

        // Load School Attendance record: compare explicit saved records (localStorage vs server) & never let server isDefault overwrite saved values
        try {
          const targetId = resolvedStudent.studentId || resolvedStudent.id;
          let serverAtt: any = initialAttendance || null;
          let localAtt: any = null;

          const rawAtt = localStorage.getItem('fis_student_attendance_v1') || localStorage.getItem('fis_attendance_records_v1');
          if (rawAtt) {
            try {
              const parsed = JSON.parse(rawAtt);
              const k1 = String(resolvedStudent.studentId || '').toUpperCase().trim();
              const k2 = String(resolvedStudent.id || '').trim();
              if (k1 && parsed[k1]) localAtt = parsed[k1];
              else if (k2 && parsed[k2]) localAtt = parsed[k2];
            } catch (_) {}
          }

          if (!serverAtt || serverAtt.isDefault) {
            try {
              const attRes = await fetch(`/api/students/${encodeURIComponent(String(targetId))}/attendance`, {
                headers: { Authorization: `Bearer ${authToken}` },
              });
              if (attRes.ok) {
                const attData = await attRes.json();
                if (attData && attData.attendance) {
                  serverAtt = attData.attendance;
                }
              }
            } catch (_) {}
          }

          let chosenAtt: any = null;
          const serverIsExplicit = serverAtt && serverAtt.timesOpened !== undefined && !serverAtt.isDefault;
          const localIsExplicit = localAtt && localAtt.timesOpened !== undefined && !localAtt.isDefault;

          if (localIsExplicit && serverIsExplicit) {
            const localTime = localAtt.updatedAt ? new Date(localAtt.updatedAt).getTime() : 0;
            const serverTime = serverAtt.updatedAt ? new Date(serverAtt.updatedAt).getTime() : 0;
            chosenAtt = localTime >= serverTime ? localAtt : serverAtt;
          } else if (localIsExplicit) {
            chosenAtt = localAtt;
          } else if (serverIsExplicit) {
            chosenAtt = serverAtt;
          } else {
            chosenAtt = localAtt || serverAtt;
          }

          if (chosenAtt && chosenAtt.timesOpened !== undefined) {
            const opened = Math.max(0, Number(chosenAtt.timesOpened) || 0);
            const present = Math.min(opened, Math.max(0, Number(chosenAtt.timesPresent) || 0));
            const absent = Math.max(0, opened - present);
            const rate = opened > 0 ? Math.round((present / opened) * 1000) / 10 : 0;
            setAttendance({
              timesOpened: opened,
              timesPresent: present,
              timesAbsent: absent,
              rate,
              session: chosenAtt.session || resolvedStudent.session || '2026/2027',
              term: chosenAtt.term || 'First Term',
              updatedAt: chosenAtt.updatedAt,
              isDefault: Boolean(chosenAtt.isDefault),
            });
            setInputTimesOpened(String(opened));
            setInputTimesPresent(String(present));
          }
        } catch (_) {}

        setStudent(resolvedStudent);

        // Fetch regular assessments from API only if not already provided
        if (realAssessments.length === 0) {
          try {
            const res = await fetch(`/api/scores?student=${encodeURIComponent(resolvedStudent.studentId)}`, {
              headers: { Authorization: `Bearer ${authToken}` },
            });
            if (res.ok) {
              const text = await res.text();
              let data: any = {};
              try { data = JSON.parse(text); } catch (_) {}
              if (Array.isArray(data.scores)) {
                realAssessments = data.scores.map((a: any) => ({
                  id: a.id,
                  studentDbId: a.studentDbId || resolvedStudent!.id,
                  studentId: resolvedStudent!.studentId,
                  studentNumber: resolvedStudent!.studentId,
                  subjectId: a.subjectId,
                  subjectName: a.subjectName || 'Subject',
                  subjectCode: a.subjectCode || 'SUB',
                  assessmentTitle: a.assessmentTitle || 'Continuous Assessment',
                  assessmentType: a.assessmentType || 'test',
                  score: Number(a.score) || 0,
                  maxScore: Number(a.maxScore || 100),
                  percentage: Number(a.percentage || a.score || 0),
                  grade: a.grade || 'A',
                  session: a.session || resolvedStudent!.session,
                  term: a.term || 'First Term',
                  teacherComment: a.teacherComment || '',
                  createdAt: a.createdAt,
                }));
              }
            }
          } catch (_) {}
        }

        // Direct Supabase PostgREST fallback: guarantees 100% of student scores load even if serverless API times out
        if (realAssessments.length === 0) {
          const supaAssessments = await fetchStudentAssessmentsFromSupabase(
            resolvedStudent.id,
            resolvedStudent.studentId,
            resolvedStudent
          );
          if (supaAssessments.length > 0) {
            realAssessments = supaAssessments;
          }
        }

        // Parse deleted IDs from localStorage
        const deletedRaw = localStorage.getItem('fis_deleted_score_ids_v1');
        const deletedIds = new Set<string>(deletedRaw ? JSON.parse(deletedRaw) : []);

        // Exactly match the deleted score's primary key ID so re-uploaded scores are never blocked
        const isScoreDeleted = (id: any, _subId?: any, _aType?: any) => {
          if (id && deletedIds.has(String(id))) return true;
          return false;
        };

        realAssessments = realAssessments.filter((a) => !isScoreDeleted(a.id));

        // SS3 Weekly Mock scores: ONLY fetch for SS3 students to keep primary and junior student views lightning fast
        const isSS3Student = Boolean(
          resolvedStudent.currentClass &&
          (resolvedStudent.currentClass.includes('SS 3') ||
           resolvedStudent.currentClass.includes('SS3') ||
           resolvedStudent.currentClass.includes('SSS 3') ||
           resolvedStudent.currentClass.includes('SSS3'))
        );

        if (isSS3Student) {
          try {
            const res = await fetch(
              `/api/ss3-mock/scores?studentId=${resolvedStudent.id}&studentNumber=${encodeURIComponent(
                resolvedStudent.studentId
              )}`,
              { headers: { Authorization: `Bearer ${token}` } }
            );
            if (res.ok) {
              const mText = await res.text();
              let mData: any = {};
              try { mData = JSON.parse(mText); } catch (_) {}
              if (mData && Array.isArray(mData.scores) && mData.scores.length > 0) {
                realMockScores = mData.scores.filter((m: any) => !isScoreDeleted(m.id));
              } else if (mData && Array.isArray(mData.weeklySummaries)) {
                const flat: any[] = [];
                for (const ws of mData.weeklySummaries) {
                  if (Array.isArray(ws.subjects)) {
                    for (const sub of ws.subjects) {
                      if (isScoreDeleted(sub.id)) continue;
                      flat.push({
                        id: sub.id || `${ws.weekNumber}_${sub.subjectId}`,
                        studentId: resolvedStudent.studentId,
                        subjectId: sub.subjectId,
                        subjectName: sub.subjectName,
                        subjectCode: sub.subjectCode || (sub.isEnglish ? 'ENG' : 'ELEC'),
                        weekNumber: ws.weekNumber,
                        rawScore: sub.rawScore,
                        maxRawScore: sub.maxRawScore,
                        score: Number(sub.score || sub.scaledScore || 0),
                        maxScore: 100,
                        percentage: Number(sub.score || sub.scaledScore || 0),
                        grade: sub.grade || (Number(sub.score) >= 75 ? 'A1' : 'C4'),
                        remark: sub.remark || (Number(sub.score) >= 70 ? 'Distinction' : 'Credit'),
                      });
                    }
                  }
                }
                if (flat.length > 0) realMockScores = flat;
              }
            }
          } catch (_) {}

          // Fallback: if mock API failed, extract SS3_MOCK records directly from realAssessments
          if (realMockScores.length === 0 && realAssessments.length > 0) {
            const mockFromAssessments = realAssessments
              .filter((a) => a.assessmentType === 'SS3_MOCK')
              .map((a) => {
                const wkMatch = String(a.term || a.assessmentTitle || '').match(/week\s*(\d+)/i);
                const weekNumber = wkMatch ? Number(wkMatch[1]) : 1;
                let rawScore = Number(a.score) || 0;
                let maxRawScore = 100;
                let remark = 'Good';
                try {
                  if (a.teacherComment && a.teacherComment.trim().startsWith('{')) {
                    const p = JSON.parse(a.teacherComment);
                    if (p.rawScore !== undefined) rawScore = Number(p.rawScore);
                    if (p.maxRawScore !== undefined) maxRawScore = Number(p.maxRawScore);
                    if (p.remark) remark = p.remark;
                  }
                } catch (_) {}
                return {
                  id: a.id,
                  studentId: resolvedStudent!.studentId,
                  subjectId: a.subjectId,
                  subjectName: a.subjectName,
                  subjectCode: a.subjectCode || 'MOCK',
                  weekNumber,
                  rawScore,
                  maxRawScore,
                  score: Number(a.score) || 0,
                  maxScore: 100,
                  percentage: Number(a.score) || 0,
                  grade: a.grade || 'C4',
                  remark,
                };
              });
            if (mockFromAssessments.length > 0) {
              realMockScores = mockFromAssessments;
            }
          }
        }

        // Merge from localStorage fis_broadsheet_scores_v2 (strictly excluding deleted scores)
        try {
          const rawBroad = localStorage.getItem('fis_broadsheet_scores_v2');
          if (rawBroad) {
            const broadList = JSON.parse(rawBroad);
            const studentBroad = broadList.filter(
              (b: any) =>
                String(b.studentId) === String(resolvedStudent!.id) ||
                (b.studentNumber && b.studentNumber === resolvedStudent!.studentId)
            );
            studentBroad.forEach((b: any, idx: number) => {
              if (isScoreDeleted(b.id || b.testId || b.examId, b.subjectId)) return;
              const total = Number(b.totalScore || ((b.testScore || 0) + (b.examScore || 0)));
              const subName = b.subjectName || 'Subject';
              const bPeriod: 'first-half' | 'terminal' = b.examPeriod === 'first-half' ? 'first-half' : 'terminal';
              const title = `${bPeriod === 'first-half' ? '1st Half Term' : 'Terminal Term'} Examination`;
              const exists = realAssessments.some(
                (a) =>
                  Number(a.subjectId) === Number(b.subjectId) &&
                  normalizeProfileTerm(a.term) === normalizeProfileTerm(b.term || 'First Term') &&
                  detectAssessmentExamPeriod(a) === bPeriod
              );
              if (!exists && (total > 0 || b.testScore !== undefined || b.examScore !== undefined)) {
                realAssessments.push({
                  id: b.id || b.testId || b.examId || `loc_broad_${resolvedStudent!.id}_${b.subjectId}_${bPeriod}_${idx}`,
                  studentId: resolvedStudent!.studentId,
                  subjectId: b.subjectId,
                  subjectName: subName,
                  subjectCode: 'SUB',
                  assessmentTitle: title,
                  assessmentType: 'Examination',
                  score: total,
                  maxScore: 100,
                  percentage: total,
                  grade: calculateSubjectGrade(total),
                  session: b.session || resolvedStudent!.session || '2026/2027',
                  term: b.term || 'First Term',
                  examPeriod: bPeriod,
                  teacherComment: JSON.stringify({
                    caScore: b.testScore,
                    examScore: b.examScore,
                    totalScore: b.totalScore,
                    examPeriod: bPeriod,
                  }),
                  createdAt: new Date().toISOString(),
                } as any);
              }
            });
          }
        } catch (_) {}

        // Merge from localStorage fis_mock_scores_v2 (strictly excluding deleted scores)
        try {
          const rawMock = localStorage.getItem('fis_mock_scores_v2');
          if (rawMock) {
            const mockList = JSON.parse(rawMock);
            const studentMocks = mockList.filter(
              (m: any) =>
                String(m.studentId) === String(resolvedStudent!.id) ||
                (m.studentNumber && m.studentNumber === resolvedStudent!.studentId)
            );
            studentMocks.forEach((sm: any) => {
              if (Array.isArray(sm.subjects)) {
                sm.subjects.forEach((sub: any) => {
                  if (isScoreDeleted(sub.id, sub.subjectId, 'SS3_MOCK')) return;
                  const sScore = Number(sub.score || sub.scaledScore || 0);
                  const already = realMockScores.some(
                    (rm) => rm.weekNumber === (sm.weekNumber || 1) && (rm.subjectId === sub.subjectId || rm.subjectName === sub.subjectName)
                  );
                  if (!already && sScore > 0) {
                    realMockScores.push({
                      id: sub.id || `${sm.weekNumber}_${sub.subjectId}`,
                      studentId: resolvedStudent!.studentId,
                      subjectId: sub.subjectId,
                      subjectName: sub.subjectName,
                      subjectCode: sub.subjectCode || (sub.isEnglish ? 'ENG' : 'ELEC'),
                      weekNumber: sm.weekNumber || 1,
                      rawScore: sub.rawScore,
                      maxScore: 100,
                      maxRawScore: sub.maxRawScore,
                      score: sScore,
                      percentage: sScore,
                      grade: sub.grade || (sScore >= 75 ? 'A1' : 'C4'),
                      remark: sub.remark || 'Good Progress',
                    });
                  }
                });
              }
            });
          }
        } catch (_) {}

        // Filter out deleted scores and deduplicate per subject, assessment type, term, session, AND examPeriod
        const dedupMap = new Map<string, any>();
        realAssessments.forEach((a) => {
          if (a.score === null || a.score === undefined || isNaN(Number(a.score))) return;
          if (isScoreDeleted(a.id, a.subjectId, a.assessmentType)) return;
          const pKey = detectAssessmentExamPeriod(a);
          const cleanSub = (a.subjectName || '').trim().toLowerCase();
          const normTerm = normalizeProfileTerm(a.term);
          const subKey = `${a.subjectId || cleanSub}_${(a.assessmentType || 'CA').toUpperCase()}_${normTerm}_${a.session || '2026/2027'}_${pKey}`;
          if (!dedupMap.has(subKey)) {
            dedupMap.set(subKey, {
              ...a,
              examPeriod: pKey,
            });
          }
        });
        realAssessments = Array.from(dedupMap.values()).map((a) => ({
          ...a,
          examPeriod: a.examPeriod || detectAssessmentExamPeriod(a),
          studentDbId: a.studentDbId || resolvedStudent?.id,
          studentId: a.studentId || resolvedStudent?.studentId,
          studentNumber: a.studentNumber || resolvedStudent?.studentId,
        }));
        realMockScores = realMockScores.filter((m) => m.score !== null && m.score !== undefined && !isNaN(Number(m.score)));

        setAssessments(realAssessments);
        setMockScores(realMockScores);

        // Always guarantee subjectPerformance summary map is populated with recorded assessments
        if (realAssessments.length > 0) {
          const sMap: Record<string, any[]> = {};
          realAssessments.forEach((a) => {
            const sub = a.subjectName || 'Subject';
            if (!sMap[sub]) sMap[sub] = [];
            sMap[sub].push(a);
          });
          setSubjectPerformance(sMap);
        }

        // Only auto-select Exam Period on initial load if the user hasn't explicitly clicked First Half Score or Terminal Score
        if (!hasUserSelectedPeriodRef.current && realAssessments.length > 0) {
          const hasTerminal = realAssessments.some((a) => detectAssessmentExamPeriod(a) === 'terminal');
          const hasFirstHalf = realAssessments.some((a) => detectAssessmentExamPeriod(a) === 'first-half');
          if (hasTerminal) {
            setSelectedExamType('terminal');
          } else if (hasFirstHalf) {
            setSelectedExamType('midterm');
          }
        }

        // Calculate statistics safely
        if (realAssessments.length > 0) {
          const validScores = realAssessments
            .map((a) => Number(a.percentage))
            .filter((n) => !isNaN(n) && isFinite(n));

          if (validScores.length > 0) {
            const sum = validScores.reduce((acc, curr) => acc + curr, 0);
            const avg = Number((sum / validScores.length).toFixed(1));
            setStats({
              totalAssessments: realAssessments.length,
              averageScore: avg,
              highestScore: Math.max(...validScores),
              lowestScore: Math.min(...validScores),
            });
          }
        }

        // Build subject performance map if not already populated
        const map: Record<string, any[]> = {};
        if (apiSubjectPerformance) {
          for (const [k, v] of Object.entries(apiSubjectPerformance)) {
            if (Array.isArray(v) && v.length > 0) map[k] = [...v];
          }
        }
        realAssessments.forEach((a) => {
          const sName = a.subjectName || 'General';
          if (!map[sName]) map[sName] = [];
          if (!map[sName].some((item: any) => String(item.id) === String(a.id))) {
            map[sName].push(a);
          }
        });
        if (realMockScores && realMockScores.length > 0) {
          realMockScores.forEach((m) => {
            const sName = m.subjectName || 'General';
            if (!map[sName]) map[sName] = [];
            if (!map[sName].some((item: any) => String(item.id) === String(m.id))) {
              map[sName].push({
                id: m.id,
                assessmentTitle: `SS3 Mock Week ${m.weekNumber}`,
                assessmentType: 'SS3_MOCK',
                score: m.score,
                maxScore: 100,
                percentage: m.score,
                grade: m.grade,
                remark: m.remark,
                term: `Week ${m.weekNumber}`,
                session: resolvedStudent?.session || '2026/2027',
              });
            }
          });
        }
        setSubjectPerformance(map);
      } else {
        setError('Student scholar record not found in system or active registry.');
      }
    } catch (err: any) {
      console.error('Error loading student profile:', err);
      setError(err?.message || 'Error loading student profile');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();

    const handleDataUpdated = () => {
      loadProfile();
    };

    window.addEventListener('fis:scores-updated', handleDataUpdated);
    window.addEventListener('fis:broadsheet-scores-updated', handleDataUpdated);
    window.addEventListener('fis:mock-scores-updated', handleDataUpdated);
    window.addEventListener('fis:attendance-updated', handleDataUpdated);
    window.addEventListener('storage', handleDataUpdated);
    return () => {
      window.removeEventListener('fis:scores-updated', handleDataUpdated);
      window.removeEventListener('fis:broadsheet-scores-updated', handleDataUpdated);
      window.removeEventListener('fis:mock-scores-updated', handleDataUpdated);
      window.removeEventListener('fis:attendance-updated', handleDataUpdated);
      window.removeEventListener('storage', handleDataUpdated);
    };
  }, [studentIdOrId, initialStudent?.id, initialStudent?.studentId, token]);

  // Load & sync School Resumption Date (Terminal Result Card)
  useEffect(() => {
    const sess = student?.session || '2026/2027';
    const key = `${sess}__${selectedPrintTerm}`.toLowerCase();

    const loadResumption = async () => {
      try {
        const raw = localStorage.getItem('fis_resumption_dates_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed[key] !== undefined) {
            setResumptionDate(parsed[key]);
            setResumptionDraft(parsed[key]);
          }
        }
      } catch (_) {}

      if (authToken) {
        try {
          const res = await fetch(
            `/api/school-settings/resumption?session=${encodeURIComponent(sess)}&term=${encodeURIComponent(selectedPrintTerm)}`,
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
  }, [student?.session, selectedPrintTerm, authToken]);

  const handleSaveResumptionDate = async () => {
    const sess = student?.session || '2026/2027';
    const key = `${sess}__${selectedPrintTerm}`.toLowerCase();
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
        body: JSON.stringify({ session: sess, term: selectedPrintTerm, resumptionDate: cleaned }),
      });

      window.dispatchEvent(new CustomEvent('fis:resumption-updated'));
      setEditingResumptionDate(false);
    } catch (_) {
      setEditingResumptionDate(false);
    } finally {
      setSavingResumptionDate(false);
    }
  };

  // Open Edit Assessment Modal
  const handleOpenEdit = (a: AssessmentRecord) => {
    let parsedCa = '';
    let parsedExam = '';
    let userNote = a.teacherComment || '';

    try {
      if (a.teacherComment && a.teacherComment.trim().startsWith('{')) {
        const obj = JSON.parse(a.teacherComment);
        if (obj.caScore !== undefined) parsedCa = String(obj.caScore);
        if (obj.examScore !== undefined) parsedExam = String(obj.examScore);
        if (obj.userNote !== undefined) userNote = obj.userNote;
      }
    } catch (_) {}

    if (!parsedCa && Number(a.maxScore) === 40) {
      parsedCa = String(a.score);
    } else if (!parsedExam && Number(a.maxScore) === 60) {
      parsedExam = String(a.score);
    } else if (!parsedCa && !parsedExam) {
      parsedExam = String(a.score);
    }

    setEditingAssessment(a);
    setEditSubjectId(a.subjectId || '');
    setEditCa(parsedCa);
    setEditExam(parsedExam);
    setEditComment(userNote);
  };

  const handleSaveEdit = async () => {
    if (!editingAssessment) return;
    setSavingEdit(true);

    try {
      const parsedCaNum = editCa === '' ? null : Math.min(40, Math.max(0, parseFloat(editCa) || 0));
      const parsedExamNum = editExam === '' ? null : Math.min(60, Math.max(0, parseFloat(editExam) || 0));

      const isCaItem = Number(editingAssessment.maxScore) === 40 || editingAssessment.assessmentType === 'CA';
      const targetScore = isCaItem ? (parsedCaNum ?? Number(editingAssessment.score)) : (parsedExamNum ?? Number(editingAssessment.score));

      const targetSubjectId = editSubjectId ? Number(editSubjectId) : Number(editingAssessment.subjectId);
      const selectedSubObj = availableSubjects.find((s) => Number(s.id) === targetSubjectId || String(s.id) === String(targetSubjectId));
      const targetSubjectName = selectedSubObj?.name || editingAssessment.subjectName;
      const targetSubjectCode = selectedSubObj?.code || editingAssessment.subjectCode;
      const editPeriod = detectAssessmentExamPeriod(editingAssessment);

      const updatedPayload = JSON.stringify({
        caScore: parsedCaNum,
        examScore: parsedExamNum,
        totalScore: (parsedCaNum || 0) + (parsedExamNum || 0),
        examPeriod: editPeriod,
        userNote: editComment,
      });

      const res = await fetch(`/api/scores/${editingAssessment.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          studentId: student?.id,
          studentNumber: student?.studentId,
          subjectId: targetSubjectId,
          subjectName: targetSubjectName,
          subjectCode: targetSubjectCode,
          assessmentType: editingAssessment.assessmentType,
          assessmentTitle: editingAssessment.assessmentTitle,
          session: editingAssessment.session || student?.session || '2026/2027',
          term: editingAssessment.term || selectedPrintTerm,
          examPeriod: editPeriod,
          score: targetScore,
          maxScore: editingAssessment.maxScore,
          teacherComment: updatedPayload,
        }),
      });

      if (!res.ok) {
        const text = await res.text();
        let errData: any = {};
        try { errData = JSON.parse(text); } catch (_) {}
        throw new Error(errData.error || errData.message || 'Failed to update score');
      }

      // Direct Supabase cloud persistence safeguard for edited score (including corrected subject_id)
      try {
        const numericScoreId = Number(editingAssessment.id);
        if (!isNaN(numericScoreId) && numericScoreId > 0 && numericScoreId <= 2147483647) {
          await supabase
            .from('assessments')
            .update({
              subject_id: targetSubjectId,
              score: String(targetScore),
              max_score: String(editingAssessment.maxScore),
              percentage: String(Math.round((targetScore / (Number(editingAssessment.maxScore) || 100)) * 100)),
              grade: calculateSubjectGrade((parsedCaNum || 0) + (parsedExamNum || 0)),
              teacher_comment: updatedPayload,
            })
            .eq('id', numericScoreId);
        } else if (student?.id) {
          await supabase.from('assessments').insert({
            student_id: Number(student.id),
            subject_id: targetSubjectId,
            assessment_type: editingAssessment.assessmentType || (isCaItem ? 'CA' : 'Examination'),
            assessment_title: editingAssessment.assessmentTitle || (isCaItem ? 'Continuous Assessment Test' : 'Main Examination'),
            score: String(targetScore),
            max_score: String(editingAssessment.maxScore),
            percentage: String(Math.round((targetScore / (Number(editingAssessment.maxScore) || 100)) * 100)),
            grade: calculateSubjectGrade((parsedCaNum || 0) + (parsedExamNum || 0)),
            session: editingAssessment.session || student?.session || '2026/2027',
            term: editingAssessment.term || selectedPrintTerm,
            teacher_comment: updatedPayload,
          });
        }
      } catch (_) {}

      // Update local broadsheet cache strictly for the matching examPeriod
      try {
        const rawBroad = localStorage.getItem('fis_broadsheet_scores_v2');
        if (rawBroad) {
          const bList = JSON.parse(rawBroad);
          const updatedBroad = bList.map((b: any) => {
            const matchesId = String(b.id) === String(editingAssessment.id) || String(b.testId) === String(editingAssessment.id) || String(b.examId) === String(editingAssessment.id);
            const matchesStudent = student && (String(b.studentId) === String(student.id) || b.studentNumber === student.studentId);
            const matchesOldSub = Number(b.subjectId) === Number(editingAssessment.subjectId);
            const matchesPeriod = (b.examPeriod || 'terminal') === editPeriod;
            if (matchesId || (matchesStudent && matchesOldSub && matchesPeriod)) {
              return {
                ...b,
                subjectId: targetSubjectId,
                subjectName: targetSubjectName,
                subjectCode: targetSubjectCode,
                examPeriod: editPeriod,
                testScore: isCaItem ? (parsedCaNum ?? b.testScore) : b.testScore,
                examScore: !isCaItem ? (parsedExamNum ?? b.examScore) : b.examScore,
                totalScore: (parsedCaNum ?? (Number(b.testScore) || 0)) + (parsedExamNum ?? (Number(b.examScore) || 0)),
              };
            }
            return b;
          });
          localStorage.setItem('fis_broadsheet_scores_v2', JSON.stringify(updatedBroad));
        }
      } catch (_) {}

      // Un-delete blacklist for new student + subject in case previously deleted
      try {
        const rawDel = localStorage.getItem('fis_deleted_score_ids_v1');
        if (rawDel) {
          const dSet = new Set<string>(JSON.parse(rawDel));
          if (student?.id) {
            dSet.delete(`key_${student.id}_${targetSubjectId}`);
            dSet.delete(`key_${student.id}_${targetSubjectId}_CA`);
            dSet.delete(`key_${student.id}_${targetSubjectId}_Examination`);
          }
          if (student?.studentId) {
            dSet.delete(`key_${student.studentId}_${targetSubjectId}`);
            dSet.delete(`key_${student.studentId}_${targetSubjectId}_CA`);
            dSet.delete(`key_${student.studentId}_${targetSubjectId}_Examination`);
          }
          localStorage.setItem('fis_deleted_score_ids_v1', JSON.stringify([...dSet]));
        }
      } catch (_) {}

      window.dispatchEvent(new CustomEvent('fis:scores-updated'));
      window.dispatchEvent(new CustomEvent('fis:broadsheet-scores-updated'));

      setEditingAssessment(null);
      await loadProfile();
    } catch (err: any) {
      alert(err.message || 'Failed to update score');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveAttendance = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSavingAttendance(true);
    try {
      const opened = Math.max(0, Number(inputTimesOpened) || 0);
      const present = Math.min(opened, Math.max(0, Number(inputTimesPresent) || 0));
      const absent = Math.max(0, opened - present);
      const rate = opened > 0 ? Math.round((present / opened) * 1000) / 10 : 0;
      const nowIso = new Date().toISOString();

      const newAtt: AttendanceRecord = {
        timesOpened: opened,
        timesPresent: present,
        timesAbsent: absent,
        rate,
        session: student?.session || '2026/2027',
        term: selectedPrintTerm || 'First Term',
        updatedAt: nowIso,
        isDefault: false,
      };

      setAttendance(newAtt);
      setInputTimesOpened(String(opened));
      setInputTimesPresent(String(present));

      try {
        const rawAtt = localStorage.getItem('fis_student_attendance_v1');
        const attMap = rawAtt ? JSON.parse(rawAtt) : {};
        const key1 = String(student?.studentId || '').toUpperCase().trim();
        const key2 = String(student?.id || '').trim();
        if (key1) attMap[key1] = newAtt;
        if (key2) attMap[key2] = newAtt;
        localStorage.setItem('fis_student_attendance_v1', JSON.stringify(attMap));
      } catch (_) {}

      const targetId = student?.studentId || student?.id || studentIdOrId;
      await fetch(`/api/students/${encodeURIComponent(String(targetId))}/attendance`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          timesOpened: opened,
          timesPresent: present,
          session: student?.session || '2026/2027',
          term: selectedPrintTerm || 'First Term',
          studentNumber: student?.studentId,
        }),
      });

      window.dispatchEvent(new CustomEvent('fis:attendance-updated'));
      window.dispatchEvent(new CustomEvent('fis:scores-updated'));
      setAttendanceModalOpen(false);
    } catch (err: any) {
      console.warn('Attendance save warning:', err);
      setAttendanceModalOpen(false);
    } finally {
      setSavingAttendance(false);
    }
  };

  const handleSaveGuardian = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!student) return;
    setSavingGuardian(true);
    try {
      const updated = await updateStudent(token, {
        id: student.id,
        studentId: student.studentId,
        parentName: editParentName.trim() || null,
        parentPhone: editParentPhone.trim() || null,
      });

      if (updated.success && updated.student) {
        setStudent(updated.student);
      } else {
        setStudent({
          ...student,
          parentName: editParentName.trim() || null,
          parentPhone: editParentPhone.trim() || null,
        });
      }

      window.dispatchEvent(new CustomEvent('fis:students-updated'));
      setGuardianModalOpen(false);
    } catch (err: any) {
      console.warn('Guardian update warning:', err);
      setStudent({
        ...student,
        parentName: editParentName.trim() || null,
        parentPhone: editParentPhone.trim() || null,
      });
      setGuardianModalOpen(false);
    } finally {
      setSavingGuardian(false);
    }
  };

  // Class Teacher Comment handler
  const handleSaveTeacherRemark = async () => {
    if (!student) return;
    setSavingRemark(true);
    try {
      const sId = student.studentId || String(student.id);
      const teacherName = user?.firstName
        ? `${user.firstName} ${user.lastName || ''}`.trim()
        : (assignedClassTeacher?.teacherName || 'Class Teacher');
      await saveStudentComments(
        sId,
        {
          classTeacherComment: remarkDraft,
          term: selectedPrintTerm,
          session: student.session || '2026/2027',
          teacherName,
        },
        token
      );
      setClassTeacherRemark(remarkDraft);
      setEditingTeacherRemark(false);
    } catch (err: any) {
      alert('Failed to save class teacher comment: ' + (err.message || 'Error'));
    } finally {
      setSavingRemark(false);
    }
  };

  // Dedicated Principal Comment handler
  const handleSavePrincipalComment = async () => {
    if (!student) return;
    setSavingPrincipalComment(true);
    try {
      const sId = student.studentId || String(student.id);
      const principalName = user?.firstName
        ? `${user.firstName} ${user.lastName || ''}`.trim()
        : 'School Principal';
      await saveStudentComments(
        sId,
        {
          principalComment: principalDraft,
          term: selectedPrintTerm,
          session: student.session || '2026/2027',
          principalName,
        },
        token
      );
      setPrincipalComment(principalDraft);
      setEditingPrincipalComment(false);
    } catch (err: any) {
      alert('Failed to save principal comment: ' + (err.message || 'Error'));
    } finally {
      setSavingPrincipalComment(false);
    }
  };

  useEffect(() => {
    if (!student) return;

    const sId = student.studentId || String(student.id);
    const cName = student.currentClass;

    fetchClassTeacherAssignments(token).then((assignments) => {
      if (cName) {
        const matched = getClassTeacherForClass(cName, assignments);
        if (matched) {
          setAssignedClassTeacher(matched);
        }
      }
    }).catch(() => {});

    const refreshComments = () => {
      fetchStudentComments(sId, selectedPrintTerm, student.session || '2026/2027', token).then((comments) => {
        if (comments) {
          const tRem = comments.classTeacherComment || (isSenior
            ? "A commendable and disciplined performance. Displays keen intellectual curiosity and strong academic aptitude. Recommended for sustained dedication and leadership."
            : "An energetic, well-behaved and promising scholar. Demonstrates consistent application across all continuous assessments.");
          setClassTeacherRemark(tRem);
          setRemarkDraft(tRem);

          const pRem = comments.principalComment || '';
          setPrincipalComment(pRem);
          setPrincipalDraft(pRem);
        }
      }).catch(() => {});
    };

    refreshComments();

    const handleCommentsUpdate = () => {
      refreshComments();
    };
    const handleWindowFocus = () => {
      refreshComments();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshComments();
      }
    };

    window.addEventListener('fis:comments-updated', handleCommentsUpdate);
    window.addEventListener('fis:student-comments-updated', handleCommentsUpdate);
    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('fis_student_comments_sync');
        bc.onmessage = () => {
          refreshComments();
        };
      }
    } catch (_) {}

    return () => {
      window.removeEventListener('fis:comments-updated', handleCommentsUpdate);
      window.removeEventListener('fis:student-comments-updated', handleCommentsUpdate);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (bc) {
        try {
          bc.close();
        } catch (_) {}
      }
    };
  }, [student, selectedPrintTerm, token]);

  const handleDeleteScore = async (scoreId: number | string, subjectTitle: string, targetAssessment?: any) => {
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

      const foundAssessment = targetAssessment || assessments.find((a) => String(a.id) === String(scoreId));
      const targetSubId = foundAssessment?.subjectId;
      const targetTerm = foundAssessment?.term;
      const targetType = foundAssessment?.assessmentType;
      const delPeriod = foundAssessment ? detectAssessmentExamPeriod(foundAssessment) : (selectedExamType === 'midterm' ? 'first-half' : 'terminal');

      // Optimistically remove from state immediately
      setAssessments((prev) => prev.filter((a) => String(a.id) !== String(scoreId)));

      // Add to persistent deleted IDs set
      try {
        const deletedRaw = localStorage.getItem('fis_deleted_score_ids_v1');
        const deletedIds = new Set<string>(deletedRaw ? JSON.parse(deletedRaw) : []);
        deletedIds.add(String(scoreId));
        if (foundAssessment?.id) deletedIds.add(String(foundAssessment.id));
        localStorage.setItem('fis_deleted_score_ids_v1', JSON.stringify([...deletedIds]));
      } catch (_) {}

      // Direct deletion from Supabase cloud database (strictly by primary key ID so opposite exam period is never touched)
      try {
        if (!isNaN(Number(scoreId)) && Number(scoreId) > 0) {
          await supabase.from('assessments').delete().eq('id', Number(scoreId));
        }
      } catch (supaDelErr) {
        console.warn('Direct Supabase delete deferred:', supaDelErr);
      }

      // Delete from backend API
      const queryParams = new URLSearchParams();
      if (student?.id) queryParams.set('studentId', String(student.id));
      if (student?.studentId) queryParams.set('studentNumber', student.studentId);
      if (targetSubId) queryParams.set('subjectId', String(targetSubId));
      if (targetTerm) queryParams.set('term', targetTerm);
      if (targetType) queryParams.set('assessmentType', targetType);
      queryParams.set('examPeriod', delPeriod);

      const res = await fetch(`/api/scores/${encodeURIComponent(String(scoreId))}?${queryParams.toString()}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });

      if (!res.ok) {
        const text = await res.text();
        let errData: any = {};
        try { errData = JSON.parse(text); } catch (_) {}
        const errorMsg = errData.error || errData.message || (text.length < 200 && !text.includes('<') ? text : '') || 'Failed to delete score';
        throw new Error(errorMsg);
      }

      // Also clean up local broadsheet cache strictly for the matching examPeriod
      try {
        const cached = localStorage.getItem('fis_broadsheet_scores_v2');
        if (cached) {
          const list = JSON.parse(cached);
          const filtered = list.filter((l: any) => {
            const matchesDirectId = String(l.testId) === String(scoreId) || String(l.examId) === String(scoreId) || String(l.id) === String(scoreId);
            if (matchesDirectId) return false;

            const matchesStudent = student && (l.studentId === student.id || String(l.studentId) === String(student.id) || l.studentNumber === student.studentId);
            const matchesSubject = targetSubId && (Number(l.subjectId) === Number(targetSubId) || (l.subjectName && foundAssessment?.subjectName && l.subjectName.toLowerCase() === foundAssessment.subjectName.toLowerCase()));
            const matchesPeriod = (l.examPeriod || 'terminal') === delPeriod;

            if (matchesStudent && matchesSubject && matchesPeriod) {
              return false;
            }
            return true;
          });
          localStorage.setItem('fis_broadsheet_scores_v2', JSON.stringify(filtered));
        }
      } catch (_) {}

      // Clean up mock scores cache if applicable
      if (targetType === 'SS3_MOCK') {
        try {
          const rawMock = localStorage.getItem('fis_mock_scores_v2');
          if (rawMock) {
            const mockList = JSON.parse(rawMock);
            const updatedMock = mockList.map((m: any) => {
              const isMatch = student && (String(m.studentId) === String(student.id) || m.studentNumber === student.studentId);
              if (isMatch && Array.isArray(m.subjects)) {
                m.subjects = m.subjects.filter((sub: any) => {
                  if (targetSubId && Number(sub.subjectId) === Number(targetSubId)) return false;
                  if (foundAssessment?.subjectName && sub.subjectName && sub.subjectName.toLowerCase() === foundAssessment.subjectName.toLowerCase()) return false;
                  return true;
                });
              }
              return m;
            });
            localStorage.setItem('fis_mock_scores_v2', JSON.stringify(updatedMock));
          }
        } catch (_) {}
      }

      window.dispatchEvent(new CustomEvent('fis:scores-updated'));
      window.dispatchEvent(new CustomEvent('fis:broadsheet-scores-updated'));

      await loadProfile();
    } catch (err: any) {
      console.error('Delete score error in StudentProfile:', err);
      await loadProfile();
    }
  };

  if (loading) {
    return (
      <div className="p-12 text-center text-slate-400 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
        <span className="text-sm font-medium">Loading comprehensive student academic profile & results...</span>
      </div>
    );
  }

  if (error && !student) {
    return (
      <div className="bg-slate-900 border border-slate-800 p-8 rounded-2xl text-center space-y-4 max-w-lg mx-auto shadow-xl">
        <div className="w-12 h-12 rounded-xl bg-rose-500/10 text-rose-400 border border-rose-500/30 flex items-center justify-center mx-auto">
          <HelpCircle className="w-6 h-6" />
        </div>
        <p className="text-rose-400 text-sm font-semibold">{error || 'Student record could not be loaded'}</p>
        <p className="text-xs text-slate-400">
          The requested student record is not available or has not been synced to the current session.
        </p>
        {onBack && (
          <button
            onClick={onBack}
            className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-semibold cursor-pointer transition"
          >
            Return to Directory
          </button>
        )}
      </div>
    );
  }

  if (!student) return null;

  // Fee Lock & Bursary Financial Calculation
  const studentKey = student.studentId || String(student.id || studentIdOrId);
  const isLockedForFees =
    isStudentFeeLocked(studentKey) || isStudentFeeLocked(student.id) || isStudentFeeLocked(student.email);
  const lockDetails = isLockedForFees
    ? getStudentFeeLockDetails(studentKey) || getStudentFeeLockDetails(student.id)
    : null;

  const paymentRecord = getStudentPayment(studentKey) || getStudentPayment(student.id);
  const classFeesMap = getAllClassFees();
  const feeAdjustmentsMap = getAllFeeAdjustments();
  const feeBreakdown = calculateStudentFeeBreakdown(student, classFeesMap, feeAdjustmentsMap);
  const amountPaidVal = paymentRecord?.amountPaid || 0;
  const balanceDueVal = Math.max(0, feeBreakdown.netRequiredFee - amountPaidVal);
  const itemizedStatement = {
    ...feeBreakdown,
    amountPaid: amountPaidVal,
    balanceDue: balanceDueVal,
  };

  const isSS3 =
    (student.currentClass || '').toUpperCase().includes('SS 3') ||
    (student.currentClass || '').toUpperCase().includes('SS3') ||
    (student.currentClass || '').toUpperCase().includes('SSS 3') ||
    (student.currentClass || '').toUpperCase().includes('SSS3');

  // Compute SS3 JAMB Mock Aggregate Over 400
  // Group mock scores by weekNumber, sum the top 4 subjects for each week, and take the latest week
  const weekGroups: Record<number, any[]> = {};
  mockScores.forEach((m) => {
    const w = m.weekNumber || 1;
    if (!weekGroups[w]) weekGroups[w] = [];
    weekGroups[w].push(m);
  });

  const weekNumbers = Object.keys(weekGroups).map(Number).sort((a, b) => b - a);
  let latestWeekMockTotal400 = 0;
  let latestWeekMockWeek = 1;
  let highestWeekMockTotal400 = 0;

  weekNumbers.forEach((w, idx) => {
    const list = weekGroups[w] || [];
    const top4 = list.slice(0, 4);
    const sum = top4.reduce((acc, curr) => acc + (Number(curr.score) || 0), 0);
    if (idx === 0) {
      latestWeekMockTotal400 = sum;
      latestWeekMockWeek = w;
    }
    if (sum > highestWeekMockTotal400) {
      highestWeekMockTotal400 = sum;
    }
  });

  const jambMockDisplayScore = latestWeekMockTotal400 || highestWeekMockTotal400;
  const jambMockPercentage = Math.round((jambMockDisplayScore / 400) * 1000) / 10;

  // Senior Secondary vs Junior / Primary Grading Determination
  const isSenior = isSeniorSecondaryClass(student.currentClass);

  interface GroupedSubjectRow {
    subjectId: number;
    subjectName: string;
    subjectCode: string;
    caScore: number | null; // max 40
    examScore: number | null; // max 60
    totalScore: number; // max 100
    grade: string;
    gradePoint: number; // 0.0 to 5.0 (for SS1-SS3)
    units: number; // strictly 2 units per subject
    qualityPoints: number; // units * gradePoint
    remark: string;
    session: string;
    term: string;
    teacherComment: string;
    hasScore?: boolean;
    isPending?: boolean;
    isMock?: boolean;
    caRecord?: AssessmentRecord;
    examRecord?: AssessmentRecord;
    primaryRecord?: AssessmentRecord;
  }

  const normalizeProfileTerm = (t?: string) => {
    if (!t) return '';
    const s = t.toLowerCase().trim();
    if (s.startsWith('week') || s.includes('mock')) return 'first';
    if (s.includes('first') || s.includes('1st') || s === '1') return 'first';
    if (s.includes('second') || s.includes('2nd') || s === '2') return 'second';
    if (s.includes('third') || s.includes('3rd') || s === '3') return 'third';
    return s.trim();
  };

  const effectiveTermFilter = profileTab === 'printable-slip' ? selectedPrintTerm : ledgerTermFilter;

  const termFilteredAssessments = assessments.filter((a) => {
    if (effectiveTermFilter && effectiveTermFilter !== 'all') {
      if (a.term && normalizeProfileTerm(a.term) !== normalizeProfileTerm(effectiveTermFilter)) {
        return false;
      }
    }
    return true;
  });

  const targetPeriod: 'first-half' | 'terminal' = selectedExamType === 'midterm' ? 'first-half' : 'terminal';
  // Strictly filter assessments by the selected exam period ('first-half' vs 'terminal') across BOTH the Score Ledger tab and Official Result Slip tab
  const periodFilteredAssessments = termFilteredAssessments.filter(
    (a) => detectAssessmentExamPeriod(a) === targetPeriod
  );

  // Count assessments per period for badge display on toggle buttons
  const firstHalfAssessmentsCount = termFilteredAssessments.filter((a) => detectAssessmentExamPeriod(a) === 'first-half').length;
  const terminalAssessmentsCount = termFilteredAssessments.filter((a) => detectAssessmentExamPeriod(a) === 'terminal').length;

  const groupedSubjectMap = new Map<string, GroupedSubjectRow>();

  periodFilteredAssessments.forEach((a) => {
    const cleanSub = (a.subjectName || '').trim().toLowerCase();
    const normTerm = normalizeProfileTerm(a.term);
    const subKey = `${a.subjectId || cleanSub}_${normTerm}_${a.session || student.session || '2026/2027'}`;
    let row = groupedSubjectMap.get(subKey);
    if (!row) {
      row = Array.from(groupedSubjectMap.values()).find((existing) =>
        ((existing.subjectId && a.subjectId && Number(existing.subjectId) === Number(a.subjectId)) ||
         (existing.subjectName && cleanSub && existing.subjectName.trim().toLowerCase() === cleanSub)) &&
        normalizeProfileTerm(existing.term) === normTerm
      );
      if (row) {
        groupedSubjectMap.set(subKey, row);
      }
    }
    if (!row) {
      row = {
        subjectId: Number(a.subjectId) || 0,
        subjectName: a.subjectName || 'Subject',
        subjectCode: a.subjectCode || 'SUB',
        caScore: null,
        examScore: null,
        totalScore: 0,
        grade: 'F9',
        gradePoint: 0.0,
        units: 2,
        qualityPoints: 0.0,
        remark: 'Satisfactory',
        session: a.session || student.session || '2026/2027',
        term: a.term || (effectiveTermFilter === 'all' ? (selectedPrintTerm || 'First Term') : effectiveTermFilter),
        teacherComment: '',
        hasScore: false,
      };
      groupedSubjectMap.set(subKey, row);
    }

    if (a.assessmentType === 'SS3_MOCK') {
      row.isMock = true;
      const sVal = Number(a.score) || 0;
      if (row.totalScore === 0 || sVal > 0) {
        row.totalScore = sVal;
        row.caScore = Math.round((sVal * 40) / 100);
        row.examScore = Math.round((sVal * 60) / 100);
        row.remark = (a as any).remark || 'SS3 Weekly Mock';
        row.hasScore = true;
      }
      return;
    }

    let jsonCa: number | null = null;
    let jsonExam: number | null = null;
    let jsonNote = '';
    try {
      if (a.teacherComment && a.teacherComment.trim().startsWith('{')) {
        const obj = JSON.parse(a.teacherComment);
        if (obj.caScore !== undefined && obj.caScore !== null) jsonCa = Number(obj.caScore);
        if (obj.examScore !== undefined && obj.examScore !== null) jsonExam = Number(obj.examScore);
        if (obj.userNote) jsonNote = obj.userNote;
      }
    } catch (_) {}

    if (jsonNote) row.teacherComment = jsonNote;
    else if (a.teacherComment && !a.teacherComment.trim().startsWith('{')) row.teacherComment = a.teacherComment;

    if (jsonCa !== null && (row.caScore === null || jsonCa > 0)) row.caScore = jsonCa;
    if (jsonExam !== null && (row.examScore === null || jsonExam > 0)) row.examScore = jsonExam;

    const title = (a.assessmentTitle || '').toLowerCase();
    const type = (a.assessmentType || '').toUpperCase();
    const maxS = Number(a.maxScore) || 100;
    const sc = Number(a.score) || 0;

    if (type === 'CA' || type === 'TEST' || title.includes('ca') || title.includes('test') || maxS === 40) {
      if (row.caScore === null || sc > 0) row.caScore = sc;
      row.caRecord = a;
    } else if (type === 'EXAMINATION' || type === 'EXAM' || title.includes('exam') || maxS === 60) {
      if (row.examScore === null || sc > 0) row.examScore = sc;
      row.examRecord = a;
    } else {
      if (row.caScore === null && row.examScore === null && maxS === 100) {
        row.totalScore = sc;
      }
      if (!row.primaryRecord) row.primaryRecord = a;
    }
  });

  // Always incorporate all enrolled curriculum subjects for the student's class
  const classCurriculum = getClassCurriculumSubjects(student.currentClass, availableSubjects);

  classCurriculum.forEach((cSub) => {
    const cleanLower = cSub.name.trim().toLowerCase();
    const existing = Array.from(groupedSubjectMap.values()).find(
      (r) =>
        (r.subjectId && cSub.id && Number(r.subjectId) === Number(cSub.id)) ||
        (r.subjectName && r.subjectName.trim().toLowerCase() === cleanLower)
    );
    if (!existing) {
      const pendingKey = `pending_${cSub.id}_${cleanLower}`;
      groupedSubjectMap.set(pendingKey, {
        subjectId: Number(cSub.id) || 0,
        subjectName: cSub.name,
        subjectCode: cSub.code || 'SUB',
        caScore: null,
        examScore: null,
        totalScore: 0,
        grade: 'Pending',
        gradePoint: 0.0,
        units: 2,
        qualityPoints: 0.0,
        remark: 'Awaiting Assessment Score',
        session: student.session || '2026/2027',
        term: effectiveTermFilter === 'all' ? (selectedPrintTerm || 'First Term') : effectiveTermFilter,
        teacherComment: '',
        hasScore: false,
        isPending: true,
      });
    }
  });

  const groupedSubjectRows: GroupedSubjectRow[] = Array.from(groupedSubjectMap.values())
    .map((r) => {
      if (r.isPending) {
        r.grade = 'Pending';
        r.remark = 'Awaiting Assessment Score';
        r.hasScore = false;
        return r;
      }
      const ca = r.caScore !== null ? r.caScore : 0;
      const exam = r.examScore !== null ? r.examScore : 0;
      const total = r.caScore !== null || r.examScore !== null ? ca + exam : r.totalScore || 0;
      r.totalScore = total;
      r.hasScore = r.caScore !== null || r.examScore !== null || r.totalScore > 0;

      const gp = calculateGradePoint5(total, 2);
      r.grade = gp.grade;
      r.gradePoint = gp.gradePoint;
      r.units = 2;
      r.qualityPoints = gp.qualityPoints;
      r.remark = gp.pointLabel;
      return r;
    })
    .sort((a, b) => {
      // Scored subjects first, then pending subjects; alphabetically within groups
      if (a.hasScore && !b.hasScore) return -1;
      if (!a.hasScore && b.hasScore) return 1;
      return a.subjectName.localeCompare(b.subjectName);
    });

  // Scored rows strictly used for academic standings, CGPA, and class averages
  const scoredSubjectRows = groupedSubjectRows.filter(
    (r) => !r.isPending && (r.hasScore || r.totalScore > 0 || r.caScore !== null || r.examScore !== null)
  );

  // Exam stage order for current report card / ledger view:
  // Stage 1 = Term 1 1st Half, Stage 2 = Term 1 Terminal (cumulative of 1st half + terminal)
  // Stage 3 = Term 2 1st Half, Stage 4 = Term 2 Terminal (cumulative of Terms 1 & 2)
  // Stage 5 = Term 3 1st Half, Stage 6 = Term 3 Terminal (session cumulative: Terms 1, 2 & 3)
  const activeCgpaTerm =
    profileTab === 'printable-slip'
      ? selectedPrintTerm
      : ledgerTermFilter === 'all'
      ? selectedPrintTerm
      : ledgerTermFilter;
  const reportCardStage = getExamStageOrder(
    activeCgpaTerm,
    selectedExamType === 'midterm' ? 'first-half' : 'terminal'
  );

  let localBroadsheetScores: any[] = [];
  try {
    const rawBroad = localStorage.getItem('fis_broadsheet_scores_v2');
    if (rawBroad) localBroadsheetScores = JSON.parse(rawBroad);
  } catch (_) {}

  const deletedScoreIds = new Set<string>();
  try {
    const rawDel = localStorage.getItem('fis_deleted_score_ids_v1');
    if (rawDel) {
      const parsed = JSON.parse(rawDel);
      parsed.forEach((x: any) => deletedScoreIds.add(String(x)));
    }
  } catch (_) {}

  // Always pass allLocalScores and allServerScores so computeCumulativeCgpaForStudent computes
  // Previous GPA, First Half GPA, Terminal GPA, and Cumulative GPA (addition & division of period GPAs)
  const cumulativeCgpaRes = computeCumulativeCgpaForStudent({
    studentDbId: student.id,
    studentIdNumber: student.studentId,
    currentStage: reportCardStage,
    currentStageScores: scoredSubjectRows.map((r) => ({
      subjectId: r.subjectId,
      subjectName: r.subjectName,
      subjectCode: r.subjectCode,
      totalScore: r.totalScore,
      units: 2,
    })),
    allLocalScores: localBroadsheetScores,
    allServerScores: assessments,
    targetSession: student.session || '2026/2027',
    deletedIds: deletedScoreIds,
  });

  const cgpaSummary = calculateCgpa(scoredSubjectRows.map((r) => ({ totalScore: r.totalScore, units: 2 })));
  const juniorAverageSummary = calculateJuniorAverage(scoredSubjectRows.map((r) => ({ totalScore: r.totalScore })));
  const seniorAverageOver100 = scoredSubjectRows.length > 0
    ? (scoredSubjectRows.reduce((acc, r) => acc + (Number(r.totalScore) || 0), 0) / scoredSubjectRows.length).toFixed(1)
    : '0.0';
  const highestSubjectScore = scoredSubjectRows.length > 0 ? Math.max(...scoredSubjectRows.map((r) => r.totalScore)) : stats.highestScore;

  // Handler to open Edit Modal for a grouped subject row
  const handleOpenEditSubjectRow = (row: GroupedSubjectRow) => {
    const defaultTitle =
      targetPeriod === 'first-half'
        ? '1st Half Term Continuous Assessment & Exam'
        : 'Terminal Assessment';
    const targetAssessment = row.caRecord || row.examRecord || row.primaryRecord || {
      id: `subj_${student?.id}_${row.subjectId}_${targetPeriod}`,
      subjectId: row.subjectId,
      subjectName: row.subjectName,
      subjectCode: row.subjectCode,
      term: row.term,
      session: row.session,
      examPeriod: targetPeriod,
      score: row.totalScore,
      maxScore: 100,
      assessmentTitle: defaultTitle,
      assessmentType: 'Examination',
    } as any;
    setEditingAssessment(targetAssessment);
    setEditSubjectId(row.subjectId);
    setEditCa(row.caScore !== null ? String(row.caScore) : '');
    setEditExam(row.examScore !== null ? String(row.examScore) : '');
    setEditComment(row.teacherComment || '');
  };

  // Handler to delete all records for a subject row IN THE CURRENT EXAM PERIOD ONLY
  const handleDeleteSubjectRow = async (row: GroupedSubjectRow) => {
    const periodLabel = targetPeriod === 'first-half' ? 'First Half Exam' : 'Terminal Exam';
    if (!confirm(`Are you sure you want to delete the ${periodLabel} scores for ${row.subjectName}?`)) return;

    // Find assessment records matching this subject AND the current targetPeriod
    const related = assessments.filter(
      (a) =>
        detectAssessmentExamPeriod(a) === targetPeriod &&
        ((a.subjectId && row.subjectId && Number(a.subjectId) === Number(row.subjectId)) ||
         (a.subjectName && row.subjectName && a.subjectName.toLowerCase() === row.subjectName.toLowerCase()))
    );

    for (const rec of related) {
      try {
        await handleDeleteScore(rec.id, row.subjectName, rec);
      } catch (_) {}
    }

    // In local broadsheet cache: only remove entries matching targetPeriod
    try {
      const cached = localStorage.getItem('fis_broadsheet_scores_v2');
      if (cached) {
        const list = JSON.parse(cached);
        const filtered = list.filter(
          (l: any) =>
            !(
              (l.studentId === student?.id || l.studentNumber === student?.studentId) &&
              (Number(l.subjectId) === Number(row.subjectId) || (l.subjectName && l.subjectName.toLowerCase() === row.subjectName.toLowerCase())) &&
              (l.examPeriod || 'terminal') === targetPeriod
            )
        );
        localStorage.setItem('fis_broadsheet_scores_v2', JSON.stringify(filtered));
      }
    } catch (_) {}

    window.dispatchEvent(new CustomEvent('fis:scores-updated'));
    window.dispatchEvent(new CustomEvent('fis:broadsheet-scores-updated'));
    await loadProfile();
  };

  return (
    <ErrorBoundary fallbackTitle="Student Profile Recovery">
      <div className="space-y-6">
        {/* Top Bar with Back & Action */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
          {onBack && (
            <button
              onClick={onBack}
              className="inline-flex items-center gap-2 text-xs text-slate-400 hover:text-white transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Directory
            </button>
          )}

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <a
              href={`/?tab=student-profile&student=${encodeURIComponent(student.studentId || String(student.id))}&term=${encodeURIComponent(selectedPrintTerm)}&period=${selectedExamType === 'midterm' ? 'first-half' : 'terminal'}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-indigo-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition border border-indigo-500/30 shadow-md"
              title="Open this scholar profile and result card in another tab"
            >
              <ExternalLink className="w-3.5 h-3.5 text-indigo-400" />
              Open in New Tab
            </a>
            <button
              onClick={() => {
                setProfileTab('printable-slip');
                setTimeout(() => window.print(), 100);
              }}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-medium flex items-center gap-1.5 transition cursor-pointer border border-slate-700"
            >
              <Printer className="w-3.5 h-3.5 text-emerald-400" />
              Print Official Report Card
            </button>
            <button
              onClick={() => setPhotoModalOpen(true)}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-emerald-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition border border-emerald-500/30 cursor-pointer shadow-md"
              title="Upload or change student passport photo"
            >
              <Camera className="w-3.5 h-3.5 text-emerald-400" />
              {studentPhoto ? 'Change Passport Photo' : 'Upload Passport Photo'}
            </button>
            {canManageScores && (
              <button
                onClick={() => setEditProfileModalOpen(true)}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition border border-amber-500/30 cursor-pointer shadow-md"
                title="Edit scholar profile details (Class Teacher / Admin)"
              >
                <Edit2 className="w-3.5 h-3.5 text-amber-400" />
                Edit Profile
              </button>
            )}
            {canAddScore && (
              <button
                onClick={() => onAddScoreForStudent?.(student)}
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-600 text-white rounded-xl text-xs font-semibold flex items-center gap-2 transition shadow-lg shadow-emerald-900/40 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4 text-amber-300" />
                Add Score for {formatStudentFullName(student)}
              </button>
            )}
          </div>
        </div>

        {/* 1. WELCOME BACK BANNER (For Student Portal - Screen Only, Never On Printed Report Card) */}
        {isStudent && (
          <div className="bg-gradient-to-r from-emerald-950/80 via-slate-900 to-indigo-950/80 border border-emerald-500/40 p-5 rounded-2xl shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center text-2xl shrink-0 shadow-md">
                👋
              </div>
              <div>
                <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
                  <span>
                    Welcome back, <strong className="text-amber-300">{formatStudentFullName(student)}</strong>!
                  </span>
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Fenster International School Academic Portal • Session {student.session || '2026/2027'} • Class{' '}
                  <span className="font-semibold text-emerald-400">{student.currentClass}</span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <span className="px-3 py-1.5 rounded-xl bg-slate-900/90 border border-slate-700 text-xs text-emerald-300 font-mono font-bold">
                Student ID: {student.studentId}
              </span>
            </div>
          </div>
        )}

        {/* 2. SSS3 JAMB MOCK SCORE BANNER (Screen Only - Has Dedicated Interface & Not on Printed General Result) */}
        {isSS3 && (
          <div className="bg-gradient-to-r from-amber-950/50 via-slate-900 to-emerald-950/40 border border-amber-500/40 p-5 rounded-2xl shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center justify-center shrink-0 shadow-md">
                <Award className="w-6 h-6 text-amber-400" />
              </div>
              <div>
                <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider block">
                  Official SSS3 JAMB / UTME Mock Examination
                </span>
                <h3 className="text-base font-bold text-white mt-0.5 flex items-center gap-2">
                  Composite Mock Aggregate: <span className="text-amber-300 font-mono font-extrabold">{jambMockDisplayScore} / 400</span>
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Standard JAMB / UTME 4-core aggregate (English Language scaled ÷ 60 × 100 + 3 electives scaled ÷ 40 × 100)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4 bg-slate-900/90 border border-amber-500/50 rounded-2xl px-5 py-3 self-start sm:self-auto shadow-inner">
              <div className="text-right">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                  Week {latestWeekMockWeek} Aggregate
                </span>
                <span className="text-2xl font-black text-amber-300 font-mono">
                  {jambMockDisplayScore}{' '}
                  <span className="text-xs font-normal text-slate-400 font-sans">/ 400</span>
                </span>
              </div>
              <div className="border-l border-slate-700 pl-3.5 text-center">
                <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-500/20 text-emerald-300 font-mono block">
                  {jambMockPercentage}%
                </span>
                <span className="text-[10px] text-slate-400 block mt-0.5 font-medium">
                  {jambMockDisplayScore >= 280 ? 'Distinction' : jambMockDisplayScore >= 200 ? 'Credit' : 'Pass'}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Main Student Header Card (Screen Only) */}
        <div className="bg-slate-900 border border-slate-800 p-6 sm:p-8 rounded-2xl shadow-xl fis-card-accent relative overflow-hidden print:hidden">
          {/* School Crest Watermark */}
          <div className="absolute right-0 top-0 bottom-0 opacity-5 pointer-events-none flex items-center pr-8">
            <img src={FIS_LOGOS.crest} alt="FIS Crest" className="h-48 w-auto" />
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-10">
            <div className="flex items-start sm:items-center gap-4">
              <div
                onClick={() => setPhotoModalOpen(true)}
                className="relative group cursor-pointer shrink-0"
                title="Click to upload or change student passport photograph"
              >
                <div className="w-16 h-20 sm:w-20 sm:h-24 rounded-2xl bg-slate-900 text-amber-300 flex items-center justify-center text-xl font-bold shadow-lg shadow-emerald-950 border-2 border-amber-400/40 overflow-hidden">
                  {studentPhoto ? (
                    <img
                      src={studentPhoto}
                      alt={student.firstName}
                      className="w-full h-full object-cover object-center group-hover:scale-105 transition duration-200"
                    />
                  ) : (
                    <div className="w-full h-full bg-emerald-700 flex items-center justify-center text-amber-300">
                      {student.firstName?.[0] || 'S'}
                      {student.surname?.[0] || 'C'}
                    </div>
                  )}
                </div>
                {/* Camera Overlay Badge on Hover */}
                <div className="absolute inset-0 rounded-2xl bg-black/45 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-white transition duration-150 backdrop-blur-[2px]">
                  <Camera className="w-5 h-5 text-amber-300" />
                  <span className="text-[9px] font-bold mt-1 text-amber-200">Change</span>
                </div>
                <div className="absolute -bottom-1 -right-1 bg-amber-500 text-slate-950 p-1.5 rounded-full shadow-md border-2 border-slate-900 group-hover:bg-amber-400 transition">
                  <Camera className="w-3.5 h-3.5" />
                </div>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl font-bold text-white tracking-tight">
                    {formatStudentFullName(student)}
                  </h1>
                  <span className="px-3 py-1 bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-full text-xs font-semibold">
                    Class: {student.currentClass}
                  </span>
                  <span className="px-3 py-1 bg-slate-800 text-slate-300 rounded-full text-xs font-medium">
                    {student.gender || 'Scholar'}
                  </span>

                  {/* Residence Badge (Hostel vs Day) */}
                  {feeBreakdown.residenceType === 'hostel' ? (
                    <span className="px-3 py-1 bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 rounded-full text-xs font-semibold flex items-center gap-1.5 shadow-sm">
                      <span>🛏️ Boarder (Hostel)</span>
                      {feeBreakdown.hostelFee > 0 && (
                        <span className="text-[10px] opacity-80 font-mono">
                          (+₦{feeBreakdown.hostelFee.toLocaleString()})
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="px-3 py-1 bg-slate-800/80 text-slate-300 border border-slate-700 rounded-full text-xs font-medium flex items-center gap-1">
                      <span>🏠 Day Scholar</span>
                    </span>
                  )}

                  {/* Scholarship Subsidy Badge */}
                  {feeBreakdown.scholarshipType !== 'none' && (
                    <span className="px-3 py-1 bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 rounded-full text-xs font-bold flex items-center gap-1.5 shadow-sm">
                      <span>🎓 {feeBreakdown.scholarshipLabel}</span>
                      {feeBreakdown.scholarshipName && (
                        <span className="text-[10px] opacity-80">
                          • {feeBreakdown.scholarshipName}
                        </span>
                      )}
                    </span>
                  )}

                  {/* Bursary Clearance State */}
                  <button
                    onClick={() => setShowFeeModal(true)}
                    className="cursor-pointer transition hover:opacity-90 inline-flex items-center"
                    title="Click to view detailed bursary ledger and fee breakdown"
                  >
                    {isLockedForFees ? (
                      <span className="px-2.5 py-1 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 rounded-full text-[11px] font-bold flex items-center gap-1">
                        🔒 Results Withheld (Fees Unpaid) • View Ledger
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 rounded-full text-[11px] font-bold flex items-center gap-1">
                        🟢 Financially Cleared • View Statement
                      </span>
                    )}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 mt-2.5 text-xs text-slate-400">
                  <span className="font-mono text-emerald-400 font-bold text-sm">
                    Admission ID: {student.studentId}
                  </span>
                  <span className="text-slate-300">School: {student.school || 'Fenster International School'}</span>
                  <span>Session: {student.session || '2026/2027'}</span>
                  {student.email && <span>Email: {student.email}</span>}
                </div>
              </div>
            </div>

            <div className="bg-slate-950/80 border border-slate-800 p-4 rounded-xl text-xs space-y-1 sm:min-w-[220px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-400 font-medium">Guardian Contact:</span>
                <button
                  type="button"
                  onClick={() => {
                    setEditParentName(student.parentName || '');
                    setEditParentPhone(student.parentPhone || '');
                    setGuardianModalOpen(true);
                  }}
                  className="text-[11px] text-amber-400 hover:text-amber-300 font-semibold underline cursor-pointer flex items-center gap-1"
                  title="Update parent or guardian contact information"
                >
                  <Edit2 className="w-2.5 h-2.5" />
                  Edit
                </button>
              </div>
              <p className="text-white font-semibold text-sm">{student.parentName || 'Not recorded'}</p>
              <p className="text-amber-400 font-mono font-medium">{student.parentPhone || 'No phone number'}</p>
            </div>
          </div>

          {/* Academic Performance KPI Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-8 pt-6 border-t border-slate-700">
            {/* Card 1: First Half GPA (on First Half view) vs Cumulative GPA (on Terminal view) */}
            <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-700/80 shadow-md">
              <span className="text-xs text-slate-400 flex items-center justify-between mb-1">
                <span className="flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                  {selectedExamType === 'midterm'
                    ? 'First Half GPA (5.0 Scale)'
                    : isSenior
                    ? 'Cumulative GPA (5.0 Scale)'
                    : 'Terminal Class Average'}
                </span>
              </span>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-white font-mono">
                  {selectedExamType === 'midterm'
                    ? `${(cumulativeCgpaRes.firstHalfGpa ?? cgpaSummary.cgpa).toFixed(2)}`
                    : isSenior
                    ? `${cumulativeCgpaRes.cgpa.toFixed(2)}`
                    : `${juniorAverageSummary.averagePercentage}%`}
                </span>
                {(selectedExamType === 'midterm' || isSenior) && (
                  <span className="text-xs font-semibold text-slate-400">/ 5.00</span>
                )}
              </div>
              <span className="text-[11px] text-emerald-400 font-semibold block mt-1 truncate">
                {selectedExamType === 'midterm'
                  ? `${cgpaSummary.standing} • ${cgpaSummary.totalUnits} Units`
                  : isSenior
                  ? `${cumulativeCgpaRes.standing} • ${cumulativeCgpaRes.totalUnits} Units`
                  : `${juniorAverageSummary.standing} • ${juniorAverageSummary.totalMarks}/${juniorAverageSummary.obtainableMarks}`}
              </span>
            </div>

            {/* Card 2: Highest Evaluated Subject */}
            <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-700/80 shadow-md">
              <span className="text-xs text-slate-400 flex items-center gap-1.5 mb-1">
                <Award className="w-3.5 h-3.5 text-emerald-400" />
                Top Subject Performance
              </span>
              <span className="text-2xl font-bold text-emerald-400 font-mono">
                {highestSubjectScore} <span className="text-xs text-slate-400 font-semibold">(100)</span>
              </span>
              <span className="text-[11px] text-slate-400 block mt-1">
                Peak {selectedExamType === 'midterm' ? 'First Half' : 'Terminal'} Assessment
              </span>
            </div>

            {/* Card 3: School Attendance Record (Times School Opened & Times Present) */}
            <div className="bg-slate-900/80 p-4 rounded-xl border border-amber-500/30 shadow-md relative group/att">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-slate-400 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                  School Attendance
                </span>
                {canManageScores && (
                  <button
                    onClick={() => setAttendanceModalOpen(true)}
                    className="text-[11px] text-amber-300 hover:text-amber-200 bg-amber-500/10 hover:bg-amber-500/20 px-2 py-0.5 rounded-lg border border-amber-500/30 flex items-center gap-1 transition cursor-pointer"
                    title="Teacher: Input times school open & times present"
                  >
                    <Edit2 className="w-3 h-3" />
                    Input
                  </button>
                )}
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-amber-300 font-mono">
                  {attendance.timesPresent} <span className="text-xs text-slate-400 font-normal">/ {attendance.timesOpened} days</span>
                </span>
              </div>
              <span className="text-[11px] text-slate-300 block mt-1">
                <strong className="text-emerald-400">{attendance.rate}% Present</strong> • {attendance.timesAbsent} days absent
              </span>
            </div>

            {/* Card 4: Evaluated Subjects Count */}
            <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-700/80 shadow-md">
              <span className="text-xs text-slate-400 flex items-center gap-1.5 mb-1">
                <FileText className="w-3.5 h-3.5 text-purple-400" />
                Subjects Evaluated
              </span>
              <span className="text-2xl font-bold text-purple-400 font-mono">
                {groupedSubjectRows.length} <span className="text-xs text-slate-400 font-normal">Registered</span>
              </span>
              <span className="text-[11px] text-slate-400 block mt-1">
                CA (max 40) + Exam (max 60) = 100
              </span>
            </div>
          </div>
        </div>

        {/* View Switcher: Assessments vs SS3 Mock Results vs Printable Report + First Half / Terminal Score Toggle & Dedicated Print Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3 print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setProfileTab('assessments')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                profileTab === 'assessments'
                  ? 'bg-emerald-700 text-white shadow-md shadow-emerald-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              Assessments & Score Ledger ({periodFilteredAssessments.length})
            </button>

            {isSS3 && (
              <button
                onClick={() => setProfileTab('mock-results')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                  profileTab === 'mock-results'
                    ? 'bg-amber-600 text-white shadow-md shadow-amber-950'
                    : 'bg-slate-800 text-amber-300 hover:bg-slate-700'
                }`}
              >
                <Award className="w-3.5 h-3.5 text-amber-300" />
                SS3 Mock Results & Aggregate (/400)
              </button>
            )}

            <button
              onClick={() => setProfileTab('printable-slip')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                profileTab === 'printable-slip'
                  ? 'bg-indigo-700 text-white shadow-md shadow-indigo-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <Printer className="w-3.5 h-3.5 text-indigo-300" />
              Official Result Slip
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Clickable First Half Score vs Terminal Score Switcher */}
            <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-xl p-1">
              <button
                type="button"
                onClick={() => {
                  hasUserSelectedPeriodRef.current = true;
                  setSelectedExamType('midterm');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                  selectedExamType === 'midterm'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <span>First Half Score</span>
                <span className={`px-1.5 py-0.2 rounded text-[10px] font-mono ${selectedExamType === 'midterm' ? 'bg-slate-950/20 text-slate-950 font-black' : 'bg-slate-800 text-amber-300'}`}>
                  {firstHalfAssessmentsCount}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  hasUserSelectedPeriodRef.current = true;
                  setSelectedExamType('terminal');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                  selectedExamType === 'terminal'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <span>Terminal Score</span>
                <span className={`px-1.5 py-0.2 rounded text-[10px] font-mono ${selectedExamType === 'terminal' ? 'bg-slate-950/25 text-white font-black' : 'bg-slate-800 text-emerald-300'}`}>
                  {terminalAssessmentsCount}
                </span>
              </button>
            </div>

            {/* Dedicated Print First Half Result & Print Terminal Result Buttons */}
            {!(isStudent && isLockedForFees) && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    hasUserSelectedPeriodRef.current = true;
                    setSelectedExamType('midterm');
                    setProfileTab('printable-slip');
                    setTimeout(() => window.print(), 180);
                  }}
                  className="px-3 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-extrabold transition cursor-pointer flex items-center gap-1.5 shadow-md"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print First Half Result
                </button>
                <button
                  type="button"
                  onClick={() => {
                    hasUserSelectedPeriodRef.current = true;
                    setSelectedExamType('terminal');
                    setProfileTab('printable-slip');
                    setTimeout(() => window.print(), 180);
                  }}
                  className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-extrabold transition cursor-pointer flex items-center gap-1.5 shadow-md"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Terminal Result
                </button>
              </div>
            )}
          </div>
        </div>

        {/* TAB 1: CONTINUOUS ASSESSMENTS */}
        {profileTab === 'assessments' &&
          (isStudent && isLockedForFees ? (
            <div className="space-y-4">
              <FeeWithheldNotice
                studentName={formatStudentFullName(student)}
                studentId={student.studentId}
                reason={lockDetails?.reason || 'Outstanding tuition / school fees for the current academic session'}
                breakdown={itemizedStatement}
              />
              {isSS3 && (
                <div className="p-4 bg-emerald-950/40 border border-emerald-500/40 rounded-2xl text-center text-xs text-emerald-300 space-y-2">
                  <p className="font-semibold">
                    💡 Official Notice: SS3 JAMB Mock Examination Results do not require bursary clearance and are exempt from fee restriction.
                  </p>
                  <button
                    onClick={() => setProfileTab('mock-results')}
                    className="px-4 py-2 bg-emerald-700 hover:bg-emerald-600 text-white rounded-xl text-xs font-bold transition cursor-pointer inline-flex items-center gap-1.5 shadow-md shadow-emerald-950"
                  >
                    <Award className="w-3.5 h-3.5 text-amber-300" />
                    Switch to SS3 Mock Results Tab (/400)
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              {/* Subject-Wise Breakdown (Filtered by selected First Half Score vs Terminal Score) */}
              {Object.keys(subjectPerformance).length > 0 && (
                <div className="bg-slate-800/80 border border-slate-700 p-6 rounded-2xl">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <h3 className="text-base font-bold text-white flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-emerald-400" />
                      Subject Performance Summary ({selectedExamType === 'midterm' ? 'First Half Score' : 'Terminal Score'})
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {Object.entries(subjectPerformance).map(([subj, records]) => {
                      const validRecords = (Array.isArray(records) ? records : []).filter(
                        (r) => r.assessmentType === 'SS3_MOCK' || detectAssessmentExamPeriod(r) === targetPeriod
                      );
                      if (validRecords.length === 0) return null;
                      const total = validRecords.reduce(
                        (acc, curr) => acc + (Number(curr?.percentage) || 0),
                        0
                      );
                      const avg = validRecords.length > 0 ? (total / validRecords.length).toFixed(1) : '0';
                      return (
                        <div key={subj} className="bg-slate-900/70 border border-slate-700/70 p-4 rounded-xl">
                          <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-semibold text-white text-sm truncate">{subj}</span>
                              {canManageScores && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!confirm(`Are you sure you want to delete the ${selectedExamType === 'midterm' ? 'First Half' : 'Terminal'} recorded scores for "${subj}"?`)) return;
                                    for (const rec of validRecords) {
                                      await handleDeleteScore(rec.id, subj, rec);
                                    }
                                  }}
                                  title={`Delete ${selectedExamType === 'midterm' ? 'First Half' : 'Terminal'} scores for ${subj}`}
                                  className="p-1 rounded-md text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            <span className="text-xs font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 shrink-0">
                              Avg: {avg}%
                            </span>
                          </div>
                          <div className="space-y-1.5 mt-3 text-xs">
                            {validRecords.map((r, rIdx) => (
                              <div
                                key={`rec_${r.id}_${rIdx}`}
                                className="flex items-center justify-between text-slate-300 py-1.5 border-b border-slate-800/60 last:border-0"
                              >
                                <span className="text-slate-400 truncate max-w-[120px] sm:max-w-[140px]">
                                  {r.assessmentTitle || 'Test'}
                                </span>
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-medium text-white">
                                    {r.score} <span className="text-[11px] text-slate-400">({Number(r.maxScore) === 60 ? '60' : Number(r.maxScore) === 100 ? '100' : r.maxScore})</span>
                                  </span>
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                      r.grade === 'A' || r.grade === 'A1'
                                        ? 'bg-emerald-500/20 text-emerald-400'
                                        : r.grade === 'B' || r.grade === 'B2' || r.grade === 'B3'
                                        ? 'bg-blue-500/20 text-blue-400'
                                        : r.grade === 'C' || r.grade === 'C4' || r.grade === 'C5' || r.grade === 'C6'
                                        ? 'bg-amber-500/20 text-amber-400'
                                        : 'bg-rose-500/20 text-rose-400'
                                    }`}
                                  >
                                    {r.grade || 'C'}
                                  </span>
                                  {canManageScores && (
                                    <div className="flex items-center gap-1 ml-1 pl-1 border-l border-slate-800">
                                      <button
                                        type="button"
                                        onClick={() => handleOpenEdit(r)}
                                        title="Edit score or reassign subject"
                                        className="p-1 rounded text-slate-400 hover:text-amber-400 hover:bg-amber-500/10 transition cursor-pointer"
                                      >
                                        <Edit2 className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          if (!confirm(`Are you sure you want to delete this score record (${r.assessmentTitle || 'Test'}: ${r.score}/${r.maxScore})?`)) return;
                                          await handleDeleteScore(r.id, subj, r);
                                        }}
                                        title="Delete this score"
                                        className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Assessment History Table with Edit & Delete actions */}
              <div className="bg-slate-800/80 border border-slate-700 rounded-2xl overflow-hidden shadow-xl">
                <div className="p-4 sm:p-5 border-b border-slate-700 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-white text-sm flex items-center gap-2">
                      <Clock className="w-4 h-4 text-emerald-400" />
                      Complete Assessment & Score Ledger ({selectedExamType === 'midterm' ? 'First Half Score' : 'Terminal Score'})
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Continuous assessments (CA max 40), periodic tests, and examination (max 60) recorded on sheet, totaling 100 per subject.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {/* First Half Score vs Terminal Score Toggle inside Ledger Header */}
                    <div className="flex items-center gap-1 bg-slate-900 border border-slate-700 rounded-xl p-1">
                      <button
                        type="button"
                        onClick={() => {
                          hasUserSelectedPeriodRef.current = true;
                          setSelectedExamType('midterm');
                        }}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                          selectedExamType === 'midterm'
                            ? 'bg-amber-500 text-slate-950 shadow-sm'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        First Half Score
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          hasUserSelectedPeriodRef.current = true;
                          setSelectedExamType('terminal');
                        }}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                          selectedExamType === 'terminal'
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Terminal Score
                      </button>
                    </div>

                    {/* Term Filter Bar */}
                    <div className="flex items-center gap-1 bg-slate-900 border border-slate-700 rounded-xl p-1">
                      {(['all', 'First Term', 'Second Term', 'Third Term'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => {
                            setLedgerTermFilter(t);
                            if (t !== 'all') setSelectedPrintTerm(t);
                          }}
                          className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                            ledgerTermFilter === t
                              ? 'bg-emerald-600 text-white shadow-sm'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {t === 'all' ? 'All Terms' : t}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* GPA & Percentage Breakdown Banner: First Half shows First Half GPA & Avg alone; Terminal shows Previous GPA, First Half GPA, Terminal GPA, Cumulative GPA, Terminal %, and Cumulative % */}
                {selectedExamType === 'midterm' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 px-5 py-3.5 bg-slate-950/85 border-b border-slate-800 text-xs">
                    <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40">
                      <span className="text-[10px] uppercase font-bold text-amber-300 block">
                        First Half GPA
                      </span>
                      <strong className="text-sm font-mono font-black text-amber-300 mt-0.5 block">
                        {`${(cumulativeCgpaRes.firstHalfGpa ?? cgpaSummary.cgpa).toFixed(2)} / 5.00`}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">
                        First Half Average (%)
                      </span>
                      <strong className="text-sm font-mono font-black text-emerald-400 mt-0.5 block">
                        {`${(cumulativeCgpaRes.firstHalfPercentage ?? Number(seniorAverageOver100)).toFixed(1)}%`}
                      </strong>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 px-5 py-3.5 bg-slate-950/85 border-b border-slate-800 text-xs">
                    <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">
                        Previous GPA
                      </span>
                      <strong className="text-sm font-mono font-black text-slate-200 mt-0.5 block">
                        {cumulativeCgpaRes.previousGpa !== null
                          ? `${cumulativeCgpaRes.previousGpa.toFixed(2)} / 5.00`
                          : '—'}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800">
                      <span className="text-[10px] uppercase font-bold text-amber-300 block">
                        First Half GPA
                      </span>
                      <strong className="text-sm font-mono font-black text-amber-300 mt-0.5 block">
                        {cumulativeCgpaRes.firstHalfGpa !== null
                          ? `${cumulativeCgpaRes.firstHalfGpa.toFixed(2)} / 5.00`
                          : '—'}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-indigo-500/15 border border-indigo-500/40">
                      <span className="text-[10px] uppercase font-bold text-indigo-300 block">
                        Terminal GPA
                      </span>
                      <strong className="text-sm font-mono font-black text-indigo-300 mt-0.5 block">
                        {cumulativeCgpaRes.terminalGpa !== null
                          ? `${cumulativeCgpaRes.terminalGpa.toFixed(2)} / 5.00`
                          : '—'}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/40">
                      <span className="text-[10px] uppercase font-bold text-emerald-300 block">
                        Cumulative GPA (CGPA)
                      </span>
                      <strong className="text-sm font-mono font-black text-emerald-400 mt-0.5 block">
                        {`${cumulativeCgpaRes.cgpa.toFixed(2)} / 5.00`}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800">
                      <span className="text-[10px] uppercase font-bold text-amber-300 block">
                        Terminal Percentage
                      </span>
                      <strong className="text-sm font-mono font-black text-amber-300 mt-0.5 block">
                        {cumulativeCgpaRes.terminalPercentage !== null
                          ? `${cumulativeCgpaRes.terminalPercentage.toFixed(1)}%`
                          : `${seniorAverageOver100}%`}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/40">
                      <span className="text-[10px] uppercase font-bold text-emerald-300 block">
                        Cumulative Percentage
                      </span>
                      <strong className="text-sm font-mono font-black text-emerald-400 mt-0.5 block">
                        {cumulativeCgpaRes.cumulativePercentage !== null
                          ? `${cumulativeCgpaRes.cumulativePercentage.toFixed(1)}%`
                          : `${seniorAverageOver100}%`}
                      </strong>
                    </div>
                  </div>
                )}

                {/* Grading standard & Curriculum summary banner */}
                <div className="px-5 py-3 bg-slate-900/90 border-b border-slate-800 flex flex-col md:flex-row md:items-center justify-between text-xs text-slate-300 gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                    {isSenior ? (
                      <span>
                        <strong>Senior Secondary Scale (SS 1 - SS 3):</strong> All subjects carry <strong>2 Units</strong> each. Evaluated on the <strong>5.0 CGPA scale</strong>.
                      </span>
                    ) : (
                      <span>
                        <strong>Junior / Primary Class Scale:</strong> Evaluated by overall <strong>Terminal Average Percentage</strong> across enrolled subjects.
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5 ml-1">
                      <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-semibold">
                        Curriculum: <strong className="text-white">{groupedSubjectRows.length}</strong>
                      </span>
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold">
                        Scored: <strong className="text-emerald-400">{scoredSubjectRows.length}</strong>
                      </span>
                      {groupedSubjectRows.length > scoredSubjectRows.length && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-semibold">
                          Pending: <strong className="text-amber-400">{groupedSubjectRows.length - scoredSubjectRows.length}</strong>
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-slate-400">
                    <span>
                      Attendance: <strong className="text-amber-300 font-mono">{attendance.timesPresent}/{attendance.timesOpened} days</strong> ({attendance.rate}%)
                    </span>
                  </div>
                </div>

                {groupedSubjectRows.length === 0 ? (
                  <div className="p-12 text-center text-slate-400">
                    <FileText className="w-10 h-10 mx-auto mb-2 text-slate-600" />
                    <p className="text-sm font-medium text-slate-300">No continuous assessment scores recorded yet</p>
                    <p className="text-xs mt-1">
                      {canAddScore
                        ? 'Click "Add Score" above to record the scholar\'s first assessment.'
                        : 'Scores will appear here once submitted by subject teachers.'}
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-900/95 text-slate-400 border-b border-slate-700 uppercase tracking-wider font-semibold">
                        <tr>
                          <th className="py-3 px-3 text-center w-10">#</th>
                          <th className="py-3 px-4">Subject</th>
                          {isSenior && <th className="py-3 px-3 text-center">Units</th>}
                          <th className="py-3 px-3 text-right">CA (40)</th>
                          <th className="py-3 px-3 text-right">Exam (60)</th>
                          <th className="py-3 px-3 text-right">Total (100)</th>
                          <th className="py-3 px-3 text-center">Grade</th>
                          <th className="py-3 px-3 text-center">Point</th>
                          <th className="py-3 px-4">Session / Term</th>
                          {canManageScores && (
                            <th className="py-3 px-4 text-center">Actions</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-700/60 text-slate-300">
                        {groupedSubjectRows.map((r, idx) => (
                          <tr key={`${r.subjectId}_${idx}`} className="hover:bg-slate-700/30 transition">
                            <td className="py-3 px-3 text-center text-slate-500 font-mono">{idx + 1}</td>
                            <td className="py-3.5 px-4 font-semibold text-white">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span>{r.subjectName}</span>
                                <span className="text-slate-400 font-normal text-xs">({r.subjectCode})</span>
                                {r.isPending && (
                                  <span className="text-[10px] font-bold text-amber-300 bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded">
                                    Curriculum Enrolled
                                  </span>
                                )}
                                {r.isMock && (
                                  <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded">
                                    SS3 Mock
                                  </span>
                                )}
                              </div>
                            </td>
                            {isSenior && (
                              <td className="py-3 px-3 text-center font-mono font-bold text-amber-300">
                                {r.units} u
                              </td>
                            )}
                            <td className="py-3.5 px-3 text-right font-mono font-medium text-slate-200">
                              {r.caScore !== null ? (
                                <span className="text-emerald-300 font-bold">{r.caScore}</span>
                              ) : (
                                <span className="text-slate-500">—</span>
                              )}
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono font-medium text-slate-200">
                              {r.examScore !== null ? (
                                <span className="text-blue-300 font-bold">{r.examScore}</span>
                              ) : (
                                <span className="text-slate-500">—</span>
                              )}
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono font-black text-white text-sm bg-slate-900/40">
                              {r.isPending ? <span className="text-slate-500 font-normal text-xs">—</span> : r.totalScore}
                            </td>
                            <td className="py-3.5 px-3 text-center">
                              {r.isPending ? (
                                <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-400 border border-slate-700">
                                  Pending
                                </span>
                              ) : (
                                <span
                                  className={`inline-block px-2 py-0.5 rounded font-bold ${
                                    r.grade === 'A' || r.grade === 'A1'
                                      ? 'bg-emerald-500/20 text-emerald-400'
                                      : r.grade === 'B' || r.grade === 'B2' || r.grade === 'B3'
                                      ? 'bg-blue-500/20 text-blue-400'
                                      : r.grade === 'C' || r.grade === 'C4' || r.grade === 'C5' || r.grade === 'C6'
                                      ? 'bg-amber-500/20 text-amber-400'
                                      : 'bg-rose-500/20 text-rose-400'
                                  }`}
                                >
                                  {r.grade}
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-3 text-center font-mono font-bold text-amber-400">
                              {r.isPending ? <span className="text-slate-500 font-normal">—</span> : getGradePointLabel(r.totalScore)}
                            </td>
                            <td className="py-3.5 px-4 text-xs text-slate-400">
                              {r.session} • {r.term}
                            </td>
                            {canManageScores && (
                              <td className="py-3.5 px-4 text-center">
                                {r.isPending ? (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditSubjectRow(r)}
                                    className="px-2.5 py-1 bg-emerald-600/90 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition flex items-center justify-center gap-1 mx-auto cursor-pointer shadow-sm hover:shadow-emerald-950"
                                    title={`Record score for ${r.subjectName}`}
                                  >
                                    <PlusCircle className="w-3.5 h-3.5" />
                                    Record Score
                                  </button>
                                ) : (
                                  <div className="flex items-center justify-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditSubjectRow(r)}
                                      className="p-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 hover:border-amber-400 transition cursor-pointer"
                                      title="Edit this subject score (CA & Exam)"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteSubjectRow(r)}
                                      className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 text-rose-400 border border-rose-500/30 hover:border-rose-400 transition cursor-pointer"
                                      title="Delete recorded score for this subject"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ))}

        {/* TAB 2: SS3 MOCK RESULTS (OVER 400) */}
        {profileTab === 'mock-results' && (
          <div className="bg-slate-800/80 border border-slate-700 rounded-2xl p-6 shadow-xl space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-700">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Award className="w-5 h-5 text-amber-400" />
                  SS3 UTME / JAMB Mock Examination Records (Over 400)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Official weekly mock trajectory. Standard aggregate is calculated across 4 core UTME subjects (max 400 marks).
                </p>
              </div>

              <div className="bg-slate-900 border border-amber-500/40 rounded-xl px-4 py-2 text-right">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">Latest Mock Aggregate</span>
                <span className="text-lg font-black text-amber-300 font-mono">
                  {jambMockDisplayScore} <span className="text-xs font-normal text-slate-400">/ 400</span>
                </span>
              </div>
            </div>

            {mockScores.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <Award className="w-10 h-10 mx-auto mb-2 text-slate-600" />
                <p className="text-sm font-semibold text-slate-300">No SS3 Mock scores recorded yet for this student</p>
                <p className="text-xs mt-1">
                  Mock examinations entered through the SS3 Weekly Mock module will populate here automatically.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-700 uppercase tracking-wider font-semibold">
                    <tr>
                      <th className="py-3 px-4">Subject</th>
                      <th className="py-3 px-4 text-center">Week</th>
                      <th className="py-3 px-4 text-right">Feasible Score (100)</th>
                      <th className="py-3 px-4 text-center">Grade</th>
                      <th className="py-3 px-4 text-center">Point</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-700/60 text-slate-300">
                    {mockScores.map((m, idx) => (
                      <tr key={`mock_row_${m.id || ''}_${m.weekNumber}_${m.subjectId || ''}_${idx}`} className="hover:bg-slate-700/30 transition">
                        <td className="py-3.5 px-4 font-semibold text-white">
                          {m.subjectName} ({m.subjectCode || 'MOCK'})
                        </td>
                        <td className="py-3.5 px-4 text-center font-mono">Week {m.weekNumber}</td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-emerald-400">
                          {m.score} <span className="text-xs text-slate-400 font-normal">(100)</span>
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span className="px-2 py-0.5 rounded font-bold bg-emerald-500/20 text-emerald-400 text-[10px]">
                            {m.grade || calculateSubjectGrade(Number(m.score) || 0)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center font-mono font-bold text-amber-400">
                          {getGradePointLabel(Number(m.score) || 0)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: OFFICIAL PRINTABLE RESULT SLIP */}
        {profileTab === 'printable-slip' &&
          (isStudent && isLockedForFees ? (
            <div className="space-y-4">
              <FeeWithheldNotice
                studentName={formatStudentFullName(student)}
                studentId={student.studentId}
                reason={lockDetails?.reason || 'Outstanding tuition / school fees for the current academic session'}
                breakdown={itemizedStatement}
              />
            </div>
          ) : (
            <div className="space-y-6">
              {/* Term & Exam Period Controls Toolbar (Screen Only) */}
              <div className="bg-slate-800/90 border border-slate-700 p-4 rounded-2xl flex flex-wrap items-center justify-between gap-4 shadow-lg print:hidden">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-xl p-1">
                    {(['First Term', 'Second Term', 'Third Term'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setSelectedPrintTerm(t)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                          selectedPrintTerm === t
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-xl p-1">
                    <button
                      type="button"
                      onClick={() => {
                        hasUserSelectedPeriodRef.current = true;
                        setSelectedExamType('midterm');
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        selectedExamType === 'midterm'
                          ? 'bg-amber-500 text-slate-950 shadow-sm'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      First Half Score
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        hasUserSelectedPeriodRef.current = true;
                        setSelectedExamType('terminal');
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        selectedExamType === 'terminal'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Terminal Score
                    </button>
                  </div>

                  {/* Resumption Date Control (Terminal Result Card Only) */}
                  {selectedExamType === 'terminal' && canManageScores && (
                    <div className="flex items-center gap-2 bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs">
                      <Calendar className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="text-slate-400 font-semibold">Resumption Date:</span>
                      {editingResumptionDate ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={resumptionDraft}
                            onChange={(e) => setResumptionDraft(e.target.value)}
                            placeholder="e.g. 12 Jan 2027"
                            className="w-32 bg-slate-800 border border-amber-500/50 rounded-lg px-2 py-1 text-xs text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={handleSaveResumptionDate}
                            disabled={savingResumptionDate}
                            className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold text-[11px] cursor-pointer"
                          >
                            {savingResumptionDate ? '...' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingResumptionDate(false)}
                            className="px-1.5 py-1 text-slate-400 hover:text-white text-[11px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setResumptionDraft(resumptionDate);
                            setEditingResumptionDate(true);
                          }}
                          className="text-amber-300 hover:text-amber-200 font-bold underline decoration-dotted cursor-pointer"
                        >
                          {resumptionDate || 'Set Resumption Date'}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`/?tab=student-profile&student=${encodeURIComponent(student.studentId || String(student.id))}&term=${encodeURIComponent(selectedPrintTerm)}&period=${selectedExamType === 'midterm' ? 'first-half' : 'terminal'}&view=slip`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2.5 bg-slate-900 hover:bg-slate-700 text-indigo-300 border border-indigo-500/40 text-xs font-bold rounded-xl shadow flex items-center gap-1.5 transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open in New Tab
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      hasUserSelectedPeriodRef.current = true;
                      setSelectedExamType('midterm');
                      setTimeout(() => window.print(), 180);
                    }}
                    className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold rounded-xl shadow-lg flex items-center gap-2 transition cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    Print First Half Result
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      hasUserSelectedPeriodRef.current = true;
                      setSelectedExamType('terminal');
                      setTimeout(() => window.print(), 180);
                    }}
                    className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold rounded-xl shadow-lg shadow-emerald-950 flex items-center gap-2 transition cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    Print Terminal Result
                  </button>
                </div>
              </div>

              {/* Print Stylesheet for Single Report Card: Portrait, clean without clipping */}
              <style dangerouslySetInnerHTML={{
                __html: `
                  @page {
                    size: A4 portrait;
                    margin: 5mm 6mm;
                  }
                  @media print {
                    body {
                      background: white !important;
                      color: black !important;
                      -webkit-print-color-adjust: exact !important;
                      print-color-adjust: exact !important;
                    }
                    .report-card-single-page {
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

              {/* OFFICIAL REPORT CARD SHEET */}
              <div className="report-card-single-page bg-slate-900 border-2 border-slate-700 rounded-3xl p-6 sm:p-10 shadow-2xl relative overflow-hidden print:overflow-visible print:p-0 print:border-none print:shadow-none print:bg-white print:text-black">
                {/* 1. Header with BOTH School Logos Boldly Placed */}
                <div className="flex items-center justify-between pb-6 border-b-2 border-emerald-600 print:border-black gap-4 sm:gap-6 print:pb-1 print:gap-2">
                  <img
                    src={FIS_LOGOS.crest}
                    alt="Fenster International School Crest"
                    className="h-20 sm:h-24 print:h-11 w-auto object-contain shrink-0 filter drop-shadow-md"
                  />

                  <div className="flex flex-col items-center text-center flex-1 px-2">
                    <h2 className="text-xl sm:text-2xl lg:text-3xl print:text-[14px] font-black text-white print:text-black tracking-tight uppercase leading-tight">
                      Fenster International School
                    </h2>
                    <span className="text-xs sm:text-sm print:text-[9px] text-amber-400 print:text-slate-800 font-extrabold uppercase tracking-wider mt-1 print:mt-0.5">
                      Excellence in Academics & Moral Discipline • Official Examination Registry
                    </span>
                    <span className="text-[11px] print:text-[8px] text-slate-300 print:text-slate-700 mt-0.5 print:mt-0">
                      Accredited Basic & Senior Secondary Comprehensive Education
                    </span>
                    <span className="text-[11px] sm:text-xs print:text-[8px] font-semibold text-emerald-400 print:text-black mt-1 print:mt-0.5 flex items-center justify-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 print:w-2.5 print:h-2.5 text-amber-400 print:text-black shrink-0" />
                      {FIS_LOGOS.address}
                    </span>
                  </div>

                  <img
                    src={FIS_LOGOS.full}
                    alt="Fenster International School Brand Logo"
                    className="h-14 sm:h-20 print:h-8 w-auto object-contain shrink-0 filter drop-shadow-md"
                  />
                </div>

                {/* 2. Student Name & Designated Season/Term with Official Passport Photo Frame */}
                <div className="flex items-center justify-between my-6 pb-4 border-b border-slate-800 print:border-slate-300 print:my-1 print:pb-1 gap-4">
                  <div className="flex-1 text-center sm:text-left print:text-left">
                    <h1 className="text-2xl sm:text-3xl print:text-[14px] font-black text-white print:text-black tracking-tight uppercase print:leading-tight">
                      {formatStudentFullName(student)}
                    </h1>

                    {/* Season/Term in Nigerian Academic Format under name */}
                    <div className="text-sm sm:text-base print:text-[10px] font-bold text-amber-400 print:text-emerald-900 mt-1 print:mt-0.5 uppercase tracking-wide">
                      {selectedPrintTerm} {student.session || '2026/2027'}{' '}
                      {selectedExamType === 'midterm' ? 'First Half Exam' : 'Terminal Exam'}
                    </div>

                    <div className="text-xs print:text-[8.5px] text-slate-400 print:text-slate-600 font-mono mt-0.5 print:mt-0">
                      Admission Number: {student.studentId}
                    </div>
                  </div>

                  {/* Official Passport Photograph Frame */}
                  <div className="flex flex-col items-center justify-center shrink-0">
                    <div className="w-20 h-24 sm:w-24 sm:h-28 print:w-16 print:h-20 rounded-lg border-2 border-slate-700 print:border-black bg-white overflow-hidden shadow-md flex items-center justify-center">
                      {studentPhoto ? (
                        <img
                          src={studentPhoto}
                          alt={`${student.firstName} Passport`}
                          className="w-full h-full object-cover object-center"
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center p-1 text-center h-full w-full bg-slate-100 print:bg-white text-slate-400 print:text-black">
                          <User className="w-8 h-8 print:w-6 print:h-6 text-slate-400 print:text-black stroke-[1.5]" />
                          <span className="text-[8px] print:text-[6.5px] font-bold uppercase tracking-tight text-slate-600 print:text-black mt-1 leading-none">
                            PASSPORT
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* 3. Student Details Row: First Half Result shows First Half GPA & First Half % alone; Terminal Result shows Resumption Date column + GPAs + Terminal % & Cumulative % */}
                {selectedExamType === 'midterm' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4 p-4 bg-slate-950/80 print:bg-slate-100 rounded-2xl border border-slate-800 print:border-slate-300 text-xs print:my-1 print:p-1.5 print:gap-1 print:grid-cols-4 print:text-[8.5px] print:rounded-lg">
                    <div>
                      <span className="text-slate-400 print:text-slate-600 block text-[10px] print:text-[7.5px] uppercase font-semibold">
                        Scholar Name
                      </span>
                      <strong className="text-white print:text-black text-sm print:text-[9px]">
                        {formatStudentFullName(student)}
                      </strong>
                    </div>

                    <div>
                      <span className="text-slate-400 print:text-slate-600 block text-[10px] print:text-[7.5px] uppercase font-semibold">
                        Class
                      </span>
                      <strong className="text-white print:text-black text-sm print:text-[9px] font-bold">
                        {student.currentClass}
                      </strong>
                    </div>

                    <div className="col-span-2">
                      <span className="text-slate-400 print:text-slate-600 block text-[10px] print:text-[7.5px] uppercase font-semibold">
                        Guidance Detail (Parent / Guardian)
                      </span>
                      <strong className="text-white print:text-black print:text-[9px] truncate block">
                        {student.parentName || 'Parent / Guardian on File'}{' '}
                        {student.parentPhone ? `• Contact: ${student.parentPhone}` : ''}
                      </strong>
                    </div>

                    <div>
                      <span className="text-slate-400 print:text-slate-600 block text-[10px] print:text-[7.5px] uppercase font-semibold">
                        Term Recorded
                      </span>
                      <strong className="text-white print:text-black font-semibold print:text-[9px]">
                        {selectedPrintTerm} (First Half)
                      </strong>
                    </div>

                    <div>
                      <span className="text-slate-400 print:text-slate-600 block text-[10px] print:text-[7.5px] uppercase font-semibold">
                        First Half GPA
                      </span>
                      <strong className="text-emerald-400 print:text-emerald-900 font-mono font-black text-sm print:text-[9.5px]">
                        {`${(cumulativeCgpaRes.firstHalfGpa ?? cgpaSummary.cgpa).toFixed(2)} / 5.00`}
                      </strong>
                    </div>

                    <div className="col-span-2">
                      <span className="text-slate-400 print:text-slate-600 block text-[10px] print:text-[7.5px] uppercase font-semibold">
                        First Half Percentage
                      </span>
                      <strong className="text-amber-300 print:text-amber-900 font-mono font-black text-sm print:text-[9px]">
                        {`${(cumulativeCgpaRes.firstHalfPercentage ?? Number(seniorAverageOver100)).toFixed(1)}%`}
                      </strong>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4 p-4 bg-slate-950/80 print:bg-slate-100 rounded-2xl border border-slate-800 print:border-slate-300 text-xs print:my-1 print:p-1.5 print:gap-1 print:grid-cols-4 print:text-[8.5px] print:rounded-lg">
                    <div>
                      <span className="text-slate-400 print:text-slate-600 block text-[10px] print:text-[7.5px] uppercase font-semibold">
                        Scholar Name
                      </span>
                      <strong className="text-white print:text-black text-sm print:text-[9px]">
                        {formatStudentFullName(student)}
                      </strong>
                    </div>

                    <div>
                      <span className="text-slate-400 print:text-slate-600 block text-[10px] print:text-[7.5px] uppercase font-semibold">
                        Class
                      </span>
                      <strong className="text-white print:text-black text-sm print:text-[9px] font-bold">
                        {student.currentClass}
                      </strong>
                    </div>

                    <div>
                      <span className="text-slate-400 print:text-slate-600 block text-[10px] print:text-[7.5px] uppercase font-semibold">
                        Term Recorded
                      </span>
                      <strong className="text-white print:text-black font-semibold print:text-[9px]">
                        {selectedPrintTerm} (Terminal)
                      </strong>
                    </div>

                    {/* Top-Page Resumption Date Column (Terminal Result Card ONLY) */}
                    <div>
                      <span className="text-slate-400 print:text-slate-600 block text-[10px] print:text-[7.5px] uppercase font-semibold">
                        Resumption Date
                      </span>
                      <strong className="text-amber-300 print:text-black font-bold text-sm print:text-[9px]">
                        {resumptionDate && resumptionDate.trim() !== '' ? resumptionDate.trim() : '________________'}
                      </strong>
                    </div>

                    {/* Row 2: Previous GPA | First Half GPA | Terminal GPA | Cumulative GPA (CGPA) — answer only */}
                    <div className="pt-2 border-t border-slate-800/80 print:border-slate-300 print:pt-1">
                      <span className="text-slate-400 print:text-slate-600 block text-[10px] print:text-[7.5px] uppercase font-semibold">
                        Previous GPA
                      </span>
                      <strong className="text-slate-200 print:text-black font-mono font-bold text-sm print:text-[9px]">
                        {cumulativeCgpaRes.previousGpa !== null
                          ? `${cumulativeCgpaRes.previousGpa.toFixed(2)} / 5.00`
                          : '—'}
                      </strong>
                    </div>

                    <div className="pt-2 border-t border-slate-800/80 print:border-slate-300 print:pt-1">
                      <span className="text-slate-400 print:text-slate-600 block text-[10px] print:text-[7.5px] uppercase font-semibold">
                        First Half GPA
                      </span>
                      <strong className="text-amber-300 print:text-black font-mono font-bold text-sm print:text-[9px]">
                        {cumulativeCgpaRes.firstHalfGpa !== null
                          ? `${cumulativeCgpaRes.firstHalfGpa.toFixed(2)} / 5.00`
                          : '—'}
                      </strong>
                    </div>

                    <div className="pt-2 border-t border-slate-800/80 print:border-slate-300 print:pt-1">
                      <span className="text-slate-400 print:text-slate-600 block text-[10px] print:text-[7.5px] uppercase font-semibold">
                        Terminal GPA
                      </span>
                      <strong className="text-indigo-300 print:text-black font-mono font-bold text-sm print:text-[9px]">
                        {cumulativeCgpaRes.terminalGpa !== null
                          ? `${cumulativeCgpaRes.terminalGpa.toFixed(2)} / 5.00`
                          : '—'}
                      </strong>
                    </div>

                    <div className="pt-2 border-t border-slate-800/80 print:border-slate-300 print:pt-1">
                      <span className="text-emerald-400 print:text-emerald-900 block text-[10px] print:text-[7.5px] uppercase font-extrabold">
                        Cumulative GPA (CGPA)
                      </span>
                      <strong className="text-emerald-400 print:text-emerald-900 font-mono font-black text-sm print:text-[9.5px]">
                        {`${cumulativeCgpaRes.cgpa.toFixed(2)} / 5.00`}
                      </strong>
                    </div>

                    {/* Row 3: Terminal Percentage | Cumulative Percentage | Guidance Detail */}
                    <div className="pt-2 border-t border-slate-800/80 print:border-slate-300 print:pt-1">
                      <span className="text-slate-400 print:text-slate-600 block text-[10px] print:text-[7.5px] uppercase font-semibold">
                        Terminal Percentage
                      </span>
                      <strong className="text-amber-300 print:text-amber-900 font-mono font-black text-sm print:text-[9px]">
                        {cumulativeCgpaRes.terminalPercentage !== null
                          ? `${cumulativeCgpaRes.terminalPercentage.toFixed(1)}%`
                          : `${seniorAverageOver100}%`}
                      </strong>
                    </div>

                    <div className="pt-2 border-t border-slate-800/80 print:border-slate-300 print:pt-1">
                      <span className="text-emerald-400 print:text-emerald-900 block text-[10px] print:text-[7.5px] uppercase font-extrabold">
                        Cumulative Percentage
                      </span>
                      <strong className="text-emerald-400 print:text-emerald-900 font-mono font-black text-sm print:text-[9.5px]">
                        {cumulativeCgpaRes.cumulativePercentage !== null
                          ? `${cumulativeCgpaRes.cumulativePercentage.toFixed(1)}%`
                          : `${seniorAverageOver100}%`}
                      </strong>
                    </div>

                    <div className="col-span-2 pt-2 border-t border-slate-800/80 print:border-slate-300 print:pt-1">
                      <span className="text-slate-400 print:text-slate-600 block text-[10px] print:text-[7.5px] uppercase font-semibold">
                        Guidance Detail (Parent / Guardian)
                      </span>
                      <strong className="text-white print:text-black print:text-[9px] truncate block">
                        {student.parentName || 'Parent / Guardian on File'}{' '}
                        {student.parentPhone ? `• ${student.parentPhone}` : ''}
                      </strong>
                    </div>
                  </div>
                )}

                {/* 4. Official Academic Scores Table */}
                <div className="overflow-x-auto my-6 print:my-1">
                  <table className="w-full text-left text-xs print:text-[7.5px] border-collapse border border-slate-800 print:border-black">
                    <thead className="bg-slate-800 print:bg-slate-200 text-slate-300 print:text-black font-bold uppercase text-[11px] print:text-[7px]">
                      <tr>
                        <th className="py-2.5 px-3 print:py-[1px] print:px-1 border border-slate-700 print:border-black text-center w-8">#</th>
                        <th className="py-2.5 px-3 print:py-[1px] print:px-1.5 border border-slate-700 print:border-black">Subject</th>
                        <th className="py-2.5 px-3 print:py-[1px] print:px-1 border border-slate-700 print:border-black text-center w-8">Unit</th>
                        <th className="py-2.5 px-3 print:py-[1px] print:px-1.5 border border-slate-700 print:border-black text-right">CA (40)</th>
                        <th className="py-2.5 px-3 print:py-[1px] print:px-1.5 border border-slate-700 print:border-black text-right">Exam (60)</th>
                        <th className="py-2.5 px-3 print:py-[1px] print:px-1.5 border border-slate-700 print:border-black text-right font-black">Total (100)</th>
                        <th className="py-2.5 px-3 print:py-[1px] print:px-1 border border-slate-700 print:border-black text-center">Grade</th>
                        <th className="py-2.5 px-3 print:py-[1px] print:px-1 border border-slate-700 print:border-black text-center">Point</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-700 print:divide-black text-slate-200 print:text-black">
                      {scoredSubjectRows.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-8 print:py-2 text-center text-slate-400 print:text-slate-600">
                            No subject assessment scores recorded yet for this academic term.
                          </td>
                        </tr>
                      ) : (
                        scoredSubjectRows.map((r, idx) => (
                          <tr key={`grp_sub_${r.subjectId || r.subjectCode}_${idx}`} className="print:leading-tight">
                            <td className="py-2.5 px-3 print:py-[1px] print:px-1 text-center font-mono border border-slate-800 print:border-black">
                              {idx + 1}
                            </td>
                            {/* Subject title */}
                            <td className="py-2.5 px-3 print:py-[1px] print:px-1.5 font-semibold text-white print:text-black border border-slate-800 print:border-black truncate max-w-[200px]">
                              {r.subjectName}
                            </td>
                            {/* Unit column: 2 alone, no 2U */}
                            <td className="py-2.5 px-3 print:py-[1px] print:px-1 text-center font-mono font-bold text-amber-300 print:text-black border border-slate-800 print:border-black">
                              2
                            </td>
                            <td className="py-2.5 px-3 print:py-[1px] print:px-1.5 text-right font-mono border border-slate-800 print:border-black">
                              {r.caScore !== null ? r.caScore : '—'}
                            </td>
                            <td className="py-2.5 px-3 print:py-[1px] print:px-1.5 text-right font-mono border border-slate-800 print:border-black">
                              {r.examScore !== null ? r.examScore : '—'}
                            </td>
                            <td className="py-2.5 px-3 print:py-[1px] print:px-1.5 text-right font-mono font-black text-white print:text-black text-sm print:text-[8px] border border-slate-800 print:border-black bg-slate-950/40 print:bg-slate-100">
                              {r.totalScore}
                            </td>
                            <td className="py-2.5 px-3 print:py-[1px] print:px-1 text-center font-bold border border-slate-800 print:border-black">
                              {r.grade}
                            </td>
                            <td className="py-2.5 px-3 print:py-[1px] print:px-1 text-center font-mono font-bold text-amber-400 print:text-black border border-slate-800 print:border-black">
                              {getGradePointLabel(r.totalScore)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                  <div className="mt-2 print:mt-1 px-3 py-1.5 print:py-0.5 bg-slate-950/80 print:bg-slate-100 border border-slate-800 print:border-black rounded-lg text-[10px] print:text-[6.5px] font-bold text-slate-300 print:text-black text-center tracking-tight">
                    GRADING KEY: A1 = 5 point • B2 = 4 point • B3 = 4 point • C4 = 3 point • C5 = 3 point • C6 = 3 point • D7 = 2 point • E8 = 1 point • F9 (≤40) = POOR PERFORMANCE
                  </div>
                </div>

                {/* 5. CLASS TEACHER'S & PRINCIPAL'S COMMENTS (Rendered side-by-side in print for single-page fit) */}
                <div className="print:grid print:grid-cols-2 print:gap-2 print:my-1">
                  {/* 5A. CLASS TEACHER'S COMMENT (Class Teacher's name removed as requested) */}
                  <div className="my-5 p-5 bg-slate-950/80 print:bg-slate-50 rounded-2xl border-2 border-slate-800 print:border-black print:my-0 print:p-2 print:rounded-lg">
                    <div className="flex items-center justify-between mb-2 print:mb-0.5">
                      <span className="text-xs print:text-[8.5px] font-bold text-amber-400 print:text-black uppercase tracking-wider flex items-center gap-1.5">
                        <GraduationCap className="w-4 h-4 print:w-3 print:h-3 text-amber-400 print:text-black" />
                        Class Teacher's Comment
                      </span>
                      {canEditClassTeacherRemark && !editingTeacherRemark && (
                        <button
                          type="button"
                          onClick={() => setEditingTeacherRemark(true)}
                          className="text-[11px] text-amber-300 hover:text-amber-200 bg-amber-500/10 hover:bg-amber-500/20 px-2.5 py-1 rounded-lg border border-amber-500/30 flex items-center gap-1 transition cursor-pointer print:hidden"
                        >
                          <Edit2 className="w-3 h-3" />
                          Edit Class Teacher's Comment
                        </button>
                      )}
                    </div>

                    {editingTeacherRemark ? (
                      <div className="space-y-3 print:hidden">
                        <textarea
                          value={remarkDraft}
                          onChange={(e) => setRemarkDraft(e.target.value)}
                          rows={3}
                          placeholder="Enter official Class Teacher's comment for this scholar..."
                          className="w-full bg-slate-900 border border-amber-500/50 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-amber-400"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingTeacherRemark(false)}
                            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveTeacherRemark}
                            disabled={savingRemark}
                            className="px-4 py-1.5 bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
                          >
                            {savingRemark ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                            Save Comment
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-white print:text-black text-sm print:text-[8px] italic font-medium leading-relaxed print:leading-snug">
                        "{classTeacherRemark || 'An exemplary and disciplined scholar whose commitment to academic excellence and moral conduct is highly commendable.'}"
                      </p>
                    )}

                    <div className="mt-4 pt-3 print:mt-1 print:pt-1 border-t border-slate-800 print:border-slate-300 flex flex-wrap items-center justify-between text-xs print:text-[7.5px] text-slate-400 print:text-slate-800 gap-2">
                      <span>
                        <strong>Class:</strong> {student.currentClass}
                      </span>
                      <span>
                        <strong>Attendance:</strong> {attendance.timesPresent} / {attendance.timesOpened} Days ({attendance.rate}%)
                      </span>
                    </div>
                  </div>

                  {/* 5B. PRINCIPAL'S COMMENT */}
                  <div className="my-5 p-5 bg-slate-950/80 print:bg-slate-50 rounded-2xl border-2 border-slate-800 print:border-black print:my-0 print:p-2 print:rounded-lg">
                    <div className="flex items-center justify-between mb-2 print:mb-0.5">
                      <span className="text-xs print:text-[8.5px] font-bold text-emerald-400 print:text-black uppercase tracking-wider flex items-center gap-1.5">
                        <Award className="w-4 h-4 print:w-3 print:h-3 text-emerald-400 print:text-black" />
                        Principal's Comment
                      </span>
                      {canEditPrincipalComment && !editingPrincipalComment && (
                        <button
                          type="button"
                          onClick={() => setEditingPrincipalComment(true)}
                          className="text-[11px] text-emerald-300 hover:text-emerald-200 bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-1 rounded-lg border border-emerald-500/30 flex items-center gap-1 transition cursor-pointer print:hidden"
                        >
                          <Edit2 className="w-3 h-3" />
                          Edit Principal's Comment
                        </button>
                      )}
                    </div>

                    {editingPrincipalComment ? (
                      <div className="space-y-3 print:hidden">
                        <textarea
                          value={principalDraft}
                          onChange={(e) => setPrincipalDraft(e.target.value)}
                          rows={3}
                          placeholder="Enter official School Principal's comment and executive remarks..."
                          className="w-full bg-slate-900 border border-emerald-500/50 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-emerald-400"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingPrincipalComment(false)}
                            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={handleSavePrincipalComment}
                            disabled={savingPrincipalComment}
                            className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
                          >
                            {savingPrincipalComment ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                            Save Comment
                          </button>
                        </div>
                      </div>
                    ) : (
                      principalComment ? (
                        <p className="text-white print:text-black text-sm print:text-[8px] italic font-medium leading-relaxed print:leading-snug">
                          "{principalComment}"
                        </p>
                      ) : (
                        <div className="py-1">
                          <p className="text-slate-400 print:hidden text-xs italic font-normal">
                            (Awaiting School Principal's manual remark)
                          </p>
                          <div className="hidden print:block min-h-[16px] border-b border-dotted border-black/30" />
                        </div>
                      )
                    )}

                    <div className="mt-4 pt-3 print:mt-1 print:pt-1 border-t border-slate-800 print:border-slate-300 flex flex-wrap items-center justify-between text-xs print:text-[7.5px] text-slate-400 print:text-slate-800 gap-2">
                      <span>
                        <strong>Executive Endorsement:</strong> Fenster International School Directorate
                      </span>
                      <span>
                        <strong>Status:</strong> Approved for Next Academic Period
                      </span>
                    </div>
                  </div>
                </div>

                {/* 6. Official School Stamp, Next Term Begins (Terminal Only) & School Principal Signature */}
                <OfficialStampSignature
                  isTerminal={selectedExamType === 'terminal'}
                  resumptionDate={resumptionDate}
                />
              </div>
            </div>
          ))}
      </div>

      {/* Edit Assessment Score Modal */}
      {editingAssessment && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-700">
              <h3 className="font-bold text-white text-base flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-amber-400" />
                Edit Recorded Score
              </h3>
              <button
                onClick={() => setEditingAssessment(null)}
                className="text-slate-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              {/* Subject Selection & Reassignment Dropdown */}
              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Assigned Subject
                </label>
                <select
                  value={editSubjectId}
                  onChange={(e) => setEditSubjectId(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white font-medium focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  {availableSubjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name} ({sub.code})
                    </option>
                  ))}
                </select>
                {editSubjectId && String(editSubjectId) !== String(editingAssessment.subjectId) && (
                  <div className="mt-1.5 p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] leading-snug">
                    💡 <strong>Correcting score mistake:</strong> Score will be transferred from <em>{editingAssessment.subjectName}</em> to the newly selected subject on the student profile and broadsheet.
                  </div>
                )}
              </div>

              <div className="bg-slate-800/60 p-2.5 rounded-xl border border-slate-700">
                <span className="text-slate-400 block text-[11px] font-medium">Assessment Reference:</span>
                <p className="font-bold text-white text-xs mt-0.5">{editingAssessment.assessmentTitle || 'Academic Evaluation'}</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    CA Score (Max 40)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="40"
                    step="0.5"
                    value={editCa}
                    onChange={(e) => setEditCa(e.target.value)}
                    placeholder="0 - 40"
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white font-mono font-bold focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    Exam Score (Max 60)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="60"
                    step="0.5"
                    value={editExam}
                    onChange={(e) => setEditExam(e.target.value)}
                    placeholder="0 - 60"
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white font-mono font-bold focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Teacher Remarks / Pedagogical Notes
                </label>
                <input
                  type="text"
                  value={editComment}
                  onChange={(e) => setEditComment(e.target.value)}
                  placeholder="Feedback on scholar performance"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-700">
              <button
                type="button"
                onClick={() => setEditingAssessment(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={handleSaveEdit}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shadow-md disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5 text-amber-300" />
                {savingEdit ? 'Updating...' : 'Update Score Record'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Teacher School Attendance Input Modal */}
      {attendanceModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-700">
              <h3 className="font-bold text-white text-base flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-400" />
                Input Student Attendance
              </h3>
              <button
                onClick={() => setAttendanceModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAttendance} className="space-y-4 text-xs">
              <div className="bg-slate-800/80 p-3.5 rounded-xl border border-slate-700 space-y-1">
                <span className="text-slate-400 block font-medium">Scholar Details:</span>
                <p className="font-bold text-white text-sm">
                  {formatStudentFullName(student)}
                </p>
                <p className="text-emerald-400 font-mono text-xs">
                  {student.studentId} • Class {student.currentClass} • {student.session || '2026/2027'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    Times School Opened *
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="365"
                    required
                    value={inputTimesOpened}
                    onChange={(e) => setInputTimesOpened(e.target.value)}
                    placeholder="e.g. 115"
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-amber-400"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">Total school days</span>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    Times Present *
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={inputTimesOpened || '365'}
                    required
                    value={inputTimesPresent}
                    onChange={(e) => setInputTimesPresent(e.target.value)}
                    placeholder="e.g. 110"
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-emerald-400"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">Days scholar attended</span>
                </div>
              </div>

              {/* Live Attendance Preview */}
              <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800 flex items-center justify-between text-xs font-mono">
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase">Times Absent</span>
                  <span className="font-bold text-rose-400">
                    {Math.max(0, (Number(inputTimesOpened) || 0) - (Number(inputTimesPresent) || 0))} days
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-slate-400 block text-[10px] uppercase">Attendance Rate</span>
                  <span className="font-black text-emerald-400 text-sm">
                    {Number(inputTimesOpened) > 0
                      ? Math.round(((Number(inputTimesPresent) || 0) / (Number(inputTimesOpened) || 1)) * 1000) / 10
                      : 0}
                    %
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-700">
                <button
                  type="button"
                  onClick={() => setAttendanceModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAttendance}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shadow-md disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5 text-amber-300" />
                  {savingAttendance ? 'Saving...' : 'Save & Reflect on Result'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Guardian / Parent Contact Update Modal */}
      {guardianModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-700">
              <h3 className="font-bold text-white text-base flex items-center gap-2">
                <User className="w-4 h-4 text-amber-400" />
                Update Guardian Details
              </h3>
              <button
                onClick={() => setGuardianModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveGuardian} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Parent / Guardian Full Name
                </label>
                <input
                  type="text"
                  value={editParentName}
                  onChange={(e) => setEditParentName(e.target.value)}
                  placeholder="e.g. Mr. Robert Johnson"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Parent / Guardian Phone Number
                </label>
                <input
                  type="tel"
                  value={editParentPhone}
                  onChange={(e) => setEditParentPhone(e.target.value)}
                  placeholder="+234..."
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white font-mono focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-700">
                <button
                  type="button"
                  onClick={() => setGuardianModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold cursor-pointer transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingGuardian}
                  className="px-5 py-2 bg-amber-600 hover:bg-amber-500 text-slate-950 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shadow-md disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5 text-slate-950" />
                  {savingGuardian ? 'Saving...' : 'Save Guardian Info'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bursary Clearance & Fee Schedule Statement Modal */}
      {showFeeModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl animate-in fade-in zoom-in-95">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-sm">
                    Bursary Clearance & Fee Ledger
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Fenster International School • Session {student.session || '2026/2027'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowFeeModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-xs text-slate-300">
              {/* Scholar Header Details */}
              <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-semibold block">Scholar Name</span>
                  <strong className="text-white text-sm">
                    {formatStudentFullName(student)}
                  </strong>
                  <span className="text-[11px] text-emerald-400 font-mono block mt-0.5">
                    {student.studentId} • {student.currentClass}
                  </span>
                </div>
                <div className="text-right space-y-1">
                  {itemizedStatement.residenceType === 'hostel' ? (
                    <span className="px-2.5 py-1 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 text-[10px] font-bold block">
                      🛏️ Boarder (Hostel)
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full bg-slate-800 text-slate-300 text-[10px] font-medium block">
                      🏠 Day Scholar
                    </span>
                  )}
                  {itemizedStatement.scholarshipType !== 'none' && (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold block">
                      🎓 {itemizedStatement.scholarshipLabel}
                    </span>
                  )}
                </div>
              </div>

              {/* Itemized Fee Table */}
              <div className="bg-slate-950/90 rounded-xl border border-slate-800 p-4 space-y-2.5">
                <div className="flex items-center justify-between text-slate-400 font-semibold border-b border-slate-800 pb-2 text-[11px]">
                  <span>Itemized Fee Item</span>
                  <span>Amount (NGN)</span>
                </div>

                <div className="flex justify-between">
                  <span className="text-slate-300">Base Class Tuition ({student.currentClass}):</span>
                  <span className="font-mono text-white font-medium">
                    ₦{itemizedStatement.baseClassFee.toLocaleString()}
                  </span>
                </div>

                {itemizedStatement.hostelFee > 0 && (
                  <div className="flex justify-between text-indigo-300">
                    <span className="flex items-center gap-1">
                      🛏️ Boarding & Hostel Accommodation:
                    </span>
                    <span className="font-mono font-medium">
                      +₦{itemizedStatement.hostelFee.toLocaleString()}
                    </span>
                  </div>
                )}

                {itemizedStatement.scholarshipDiscount > 0 && (
                  <div className="flex justify-between text-emerald-400 font-semibold">
                    <span className="flex items-center gap-1">
                      🎓 Scholarship Subsidy Discount:
                      {itemizedStatement.scholarshipName ? ` (${itemizedStatement.scholarshipName})` : ''}
                    </span>
                    <span className="font-mono">
                      -₦{itemizedStatement.scholarshipDiscount.toLocaleString()}
                    </span>
                  </div>
                )}

                <div className="flex justify-between border-t border-slate-800 pt-2 font-bold text-white text-sm">
                  <span>Net Total Required Fee:</span>
                  <span className="font-mono text-amber-300">
                    ₦{itemizedStatement.netRequiredFee.toLocaleString()}
                  </span>
                </div>

                <div className="flex justify-between text-emerald-400 font-medium">
                  <span>Total Amount Paid to Date:</span>
                  <span className="font-mono">
                    ₦{itemizedStatement.amountPaid.toLocaleString()}
                  </span>
                </div>

                <div className="flex justify-between border-t border-slate-800 pt-2 font-extrabold text-sm">
                  <span className={itemizedStatement.balanceDue > 0 ? 'text-rose-400' : 'text-emerald-400'}>
                    Outstanding Balance Due:
                  </span>
                  <span className={`font-mono text-base ${itemizedStatement.balanceDue > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                    ₦{itemizedStatement.balanceDue.toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Clearance Status Banner */}
              <div
                className={`p-4 rounded-xl border flex items-center gap-3 ${
                  itemizedStatement.balanceDue <= 0
                    ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                    : 'bg-rose-950/40 border-rose-500/40 text-rose-300'
                }`}
              >
                <div className="shrink-0 text-xl">
                  {itemizedStatement.balanceDue <= 0 ? '🟢' : '🔒'}
                </div>
                <div>
                  <strong className="block text-sm">
                    {itemizedStatement.balanceDue <= 0
                      ? 'Fully Cleared • All School Fees Settle'
                      : 'Fee Clearance Pending • Outstanding Balance'}
                  </strong>
                  <p className="text-[11px] opacity-90 mt-0.5">
                    {itemizedStatement.balanceDue <= 0
                      ? 'Academic reports and official result slips are fully accessible without restriction.'
                      : 'Kindly contact the Bursary Department to complete payment and release withheld records.'}
                  </p>
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-950/80 border-t border-slate-800 flex justify-end">
              <button
                onClick={() => setShowFeeModal(false)}
                className="px-5 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Close Statement
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Class Teacher / Academic Faculty Student Profile Editor */}
      {editProfileModalOpen && student && (
        <EditStudentModal
          student={student}
          onClose={() => setEditProfileModalOpen(false)}
          onStudentUpdated={(updatedStudent) => {
            setStudent(updatedStudent);
            setEditProfileModalOpen(false);
            loadProfile();
          }}
        />
      )}

      {/* Student Passport Photograph Upload Modal */}
      {photoModalOpen && student && (
        <PhotoUploadModal
          isOpen={photoModalOpen}
          onClose={() => setPhotoModalOpen(false)}
          onPhotoSaved={handleSaveStudentPhoto}
          title={`Passport Photo • ${formatStudentFullName(student)}`}
          subtitle={`Student ID: ${student.studentId} (${student.currentClass})`}
          currentPhotoUrl={studentPhoto}
        />
      )}
    </ErrorBoundary>
  );
};
