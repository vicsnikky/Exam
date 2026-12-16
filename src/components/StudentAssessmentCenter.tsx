import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import {
  Clock,
  CheckCircle2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Send,
  BookOpen,
  Award,
  BarChart3,
  Layers,
  Play,
  Eye,
  X,
  Loader2,
  Lock,
  Calendar,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { fetchAllSubjectsUnified } from '../lib/subjectStore.ts';
import {
  AssessmentCategory,
  OnlineAssessment,
  OnlineAttemptRecord,
  OnlineQuestionType,
  Subject,
} from '../types/index.ts';

type StudentSubTab = 'catalogue' | 'results';

function readParam(k: string): string {
  try {
    if (typeof window !== 'undefined') return new URLSearchParams(window.location.search).get(k) || '';
  } catch {}
  return '';
}

interface StudentAssessmentCenterProps {
  forcedSubTab?: StudentSubTab;
}

export const StudentAssessmentCenter: React.FC<StudentAssessmentCenterProps> = ({ forcedSubTab }) => {
  const { token, user } = useAuth();
  const authHeaders = useMemo(
    () => ({
      Authorization: `Bearer ${token || 'local-student-auth:FEN-2026-000001'}`,
    }),
    [token]
  );

  const [subTab, setSubTab] = useState<StudentSubTab>(() =>
    forcedSubTab || (readParam('sub') === 'results' ? 'results' : 'catalogue')
  );

  useEffect(() => {
    if (forcedSubTab) {
      setSubTab(forcedSubTab);
    }
  }, [forcedSubTab]);

  useEffect(() => {
    const onPop = () => {
      const s = readParam('sub');
      if (s === 'results' || s === 'catalogue') setSubTab(s);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const [categories, setCategories] = useState<AssessmentCategory[]>([]);
  const [assessments, setAssessments] = useState<OnlineAssessment[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(() => readParam('category') || 'all');
  const [filterSubjectId, setFilterSubjectId] = useState<string>('all');
  const [filterTerm, setFilterTerm] = useState<string>('all');
  const [loading, setLoading] = useState(false);

  // Active Exam Runner State
  const [activeExam, setActiveExam] = useState<{
    attempt: any;
    assessment: any;
    questions: any[];
  } | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [examError, setExamError] = useState<string | null>(null);
  const [submittedSummary, setSubmittedSummary] = useState<any | null>(null);

  // Results & Analytics State
  const [myAttempts, setMyAttempts] = useState<OnlineAttemptRecord[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [reviewModalData, setReviewModalData] = useState<any | null>(null);

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const activeExamRef = useRef(activeExam);
  activeExamRef.current = activeExam;
  const submittingRef = useRef(false);

  const makeHref = (tab: StudentSubTab, extra?: Record<string, string>) => {
    const p = new URLSearchParams({ tab: 'assessments', sub: tab, ...(extra || {}) });
    return `/?${p.toString()}`;
  };

  const handleNav = (e: React.MouseEvent<HTMLAnchorElement>, tab: StudentSubTab) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    setSubTab(tab);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', 'assessments');
      url.searchParams.set('sub', tab);
      window.history.replaceState({}, '', url.toString());
    }
  };

  const safeParseResponse = async (res: Response) => {
    const raw = await res.text();
    let parsed: any = null;
    if (raw) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new Error(
          res.ok
            ? 'Received unexpected non-JSON response from server'
            : `Server error (${res.status}): ${raw.replace(/<[^>]+>/g, '').trim().slice(0, 140) || res.statusText}`
        );
      }
    }
    if (!res.ok) {
      throw new Error(parsed?.error || parsed?.message || `Request failed (${res.status})`);
    }
    return parsed || {};
  };

  const loadCatalogue = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedCategoryId !== 'all') params.set('categoryId', selectedCategoryId);
      if (filterSubjectId !== 'all') params.set('subjectId', filterSubjectId);
      if (filterTerm !== 'all') params.set('term', filterTerm);

      const [subs, catRes] = await Promise.all([
        fetchAllSubjectsUnified(token),
        fetch(`/api/assessment-module/student/catalogue?${params.toString()}`, {
          headers: authHeaders,
        }).then(safeParseResponse),
      ]);
      setSubjects(subs || []);
      setCategories(catRes.categories || []);
      setAssessments(catRes.assessments || []);
    } catch (e: any) {
      console.error('Failed to load student assessments:', e);
      setExamError(e?.message || 'Unable to load available assessments');
    } finally {
      setLoading(false);
    }
  };

  const loadResultsAndAnalytics = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedCategoryId !== 'all') params.set('categoryId', selectedCategoryId);
      if (filterSubjectId !== 'all') params.set('subjectId', filterSubjectId);
      if (filterTerm !== 'all') params.set('term', filterTerm);

      const [resData, anaData] = await Promise.all([
        fetch(`/api/assessment-module/results?${params.toString()}`, { headers: authHeaders }).then(safeParseResponse),
        fetch(`/api/assessment-module/analytics/student?${params.toString()}`, { headers: authHeaders }).then(
          safeParseResponse
        ),
      ]);
      setMyAttempts(resData.attempts || []);
      setAnalytics(anaData);
    } catch (e: any) {
      console.error('Failed to load student results:', e);
      setExamError(e?.message || 'Unable to load assessment results');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === 'catalogue') loadCatalogue();
    else loadResultsAndAnalytics();
  }, [subTab, selectedCategoryId, filterSubjectId, filterTerm, token]);

  // Start or Resume Assessment
  const handleStartOrResume = async (assessmentId: number) => {
    setExamError(null);
    setSubmittedSummary(null);
    setLoading(true);
    try {
      const res = await fetch('/api/assessment-module/attempts/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ assessmentId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not launch assessment');

      // Merge server saved answers with localStorage recovery cache (if newer/missing on server)
      const localKey = `fis_exam_draft_${data.attempt.id}`;
      let mergedAnswers: Record<number, string> = { ...(data.savedAnswers || {}) };
      try {
        const rawLocal = localStorage.getItem(localKey);
        if (rawLocal) {
          const parsedLocal = JSON.parse(rawLocal);
          mergedAnswers = { ...parsedLocal, ...mergedAnswers };
        }
      } catch {}

      setActiveExam({
        attempt: data.attempt,
        assessment: data.assessment,
        questions: data.questions || [],
      });
      setAnswers(mergedAnswers);
      setCurrentIdx(0);
      setSecondsLeft(Math.max(0, Number(data.attempt.remainingSeconds) || 0));
      submittingRef.current = false;
    } catch (e: any) {
      setExamError(e.message || 'Failed to start assessment');
    } finally {
      setLoading(false);
    }
  };

  // Timer Countdown + Auto-Submit on Expiry
  useEffect(() => {
    if (!activeExam || submittedSummary) return;

    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          performSubmit(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [activeExam, submittedSummary]);

  // Periodic & Debounced Auto-Save
  const persistAnswer = async (snapshotId: number, val: string) => {
    const next = { ...answersRef.current, [snapshotId]: val };
    setAnswers(next);
    const attemptId = activeExamRef.current?.attempt?.id;
    if (!attemptId) return;

    try {
      localStorage.setItem(`fis_exam_draft_${attemptId}`, JSON.stringify(next));
    } catch {}

    setSaveState('saving');
    try {
      await fetch(`/api/assessment-module/attempts/${attemptId}/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ answers: { [snapshotId]: val } }),
      });
      setSaveState('saved');
    } catch {
      setSaveState('idle');
    }
  };

  const performSubmit = async (autoExpired = false) => {
    const current = activeExamRef.current;
    if (!current || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setConfirmSubmitOpen(false);

    try {
      const res = await fetch(`/api/assessment-module/attempts/${current.attempt.id}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ answers: answersRef.current }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Submission failed');

      try {
        localStorage.removeItem(`fis_exam_draft_${current.attempt.id}`);
      } catch {}

      setSubmittedSummary({
        ...data.result,
        autoExpired,
        assessmentTitle: current.assessment.title,
      });
      setActiveExam(null);
      loadCatalogue();
    } catch (e: any) {
      setExamError(e.message || 'Submission failed');
      submittingRef.current = false;
    } finally {
      setSubmitting(false);
    }
  };

  const openAnswerReview = async (attemptId: number) => {
    try {
      const res = await fetch(`/api/assessment-module/attempts/${attemptId}/details`, {
        headers: authHeaders,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load review');
      setReviewModalData(data);
    } catch (e: any) {
      setExamError(e.message);
    }
  };

  const formatCountdown = (totalSec: number) => {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (hrs > 0) return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  // ====================================================
  // VIEW 1: ACTIVE ONLINE EXAMINATION INTERFACE
  // ====================================================
  if (activeExam) {
    const qList = activeExam.questions || [];
    const currentQ = qList[currentIdx];
    const answeredCount = qList.filter((q) => (answers[q.snapshotId] || '').trim() !== '').length;

    return (
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Top Exam Header */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs text-emerald-400 font-medium">
              {activeExam.assessment.subjectName} · {activeExam.assessment.categoryName}
            </div>
            <h2 className="text-base sm:text-lg font-bold text-white">{activeExam.assessment.title}</h2>
            <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-3">
              <span>Attempt #{activeExam.attempt.attemptNumber}</span>
              <span>·</span>
              <span>{saveState === 'saving' ? 'Saving...' : saveState === 'saved' ? 'Progress saved' : 'Auto-save active'}</span>
            </div>
          </div>

          <div
            className={`px-4 py-2 rounded-lg border font-mono text-base font-bold tabular-nums flex items-center gap-2 shrink-0 ${
              secondsLeft <= 120
                ? 'bg-rose-950/60 border-rose-500/60 text-rose-300'
                : 'bg-slate-950 border-slate-700 text-amber-300'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>{formatCountdown(secondsLeft)}</span>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs text-slate-400 tabular-nums">
            <span>
              Question {currentIdx + 1} of {qList.length}
            </span>
            <span>
              {answeredCount} of {qList.length} Answered
            </span>
          </div>
          <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all"
              style={{ width: `${qList.length > 0 ? Math.round((answeredCount / qList.length) * 100) : 0}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
          {/* Question Workspace */}
          <div className="lg:col-span-3 bg-slate-900 border border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
            {currentQ && (
              <>
                <div className="flex items-center justify-between text-xs text-slate-400 border-b border-slate-800 pb-3">
                  <span className="font-semibold text-white">Question {currentQ.displayNumber}</span>
                  <span className="font-mono tabular-nums">{currentQ.marks} mark(s)</span>
                </div>

                <p className="text-sm sm:text-base text-white whitespace-pre-wrap leading-relaxed">
                  {currentQ.questionText}
                </p>

                {currentQ.mediaUrl && (
                  <img
                    src={currentQ.mediaUrl}
                    alt="Question diagram"
                    className="max-h-64 rounded-lg border border-slate-700 bg-white p-1"
                  />
                )}

                {/* Answer Input By Type */}
                {(currentQ.questionType === 'mcq' || currentQ.questionType === 'true_false') && (
                  <div className="space-y-2.5">
                    {(currentQ.options || []).map((opt: any) => {
                      const selected = answers[currentQ.snapshotId] === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => persistAnswer(currentQ.snapshotId, opt.key)}
                          className={`w-full text-left p-3.5 rounded-lg border flex items-center gap-3 transition cursor-pointer ${
                            selected
                              ? 'bg-emerald-600/20 border-emerald-500 text-white'
                              : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <span
                            className={`w-7 h-7 rounded font-bold text-xs flex items-center justify-center shrink-0 border ${
                              selected
                                ? 'bg-emerald-600 text-white border-emerald-500'
                                : 'bg-slate-900 text-slate-400 border-slate-700'
                            }`}
                          >
                            {opt.key}
                          </span>
                          <span className="text-sm">{opt.text}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {currentQ.questionType === 'fill_blank' && (
                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5">Your Answer</label>
                    <input
                      type="text"
                      value={answers[currentQ.snapshotId] || ''}
                      onChange={(e) => persistAnswer(currentQ.snapshotId, e.target.value)}
                      placeholder="Type the missing word or phrase..."
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3.5 py-2.5 text-sm text-white"
                    />
                  </div>
                )}

                {(currentQ.questionType === 'short_answer' || currentQ.questionType === 'essay') && (
                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5">
                      {currentQ.questionType === 'essay' ? 'Essay Response' : 'Short Answer Response'}
                    </label>
                    <textarea
                      rows={currentQ.questionType === 'essay' ? 8 : 3}
                      value={answers[currentQ.snapshotId] || ''}
                      onChange={(e) => persistAnswer(currentQ.snapshotId, e.target.value)}
                      placeholder="Write your response clearly..."
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3.5 py-2.5 text-sm text-white"
                    />
                  </div>
                )}

                <div className="flex items-center justify-between pt-4 border-t border-slate-800">
                  <button
                    type="button"
                    disabled={currentIdx === 0}
                    onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                    className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" /> Previous
                  </button>

                  {currentIdx < qList.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => setCurrentIdx((i) => Math.min(qList.length - 1, i + 1))}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
                    >
                      Next <ChevronRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmSubmitOpen(true)}
                      className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" /> Submit Assessment
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Question Navigation Panel */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-4 h-fit">
            <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              Question Navigator
            </h3>
            <div className="grid grid-cols-5 gap-2">
              {qList.map((q, idx) => {
                const isAnswered = (answers[q.snapshotId] || '').trim() !== '';
                const isCurrent = idx === currentIdx;
                return (
                  <button
                    key={q.snapshotId}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    className={`h-8 rounded text-xs font-mono font-semibold border cursor-pointer transition ${
                      isCurrent
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : isAnswered
                        ? 'bg-emerald-600/25 text-emerald-300 border-emerald-500/50'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div className="text-[11px] text-slate-400 space-y-1 pt-2 border-t border-slate-800">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded bg-emerald-600/25 border border-emerald-500/50 inline-block" />
                <span>Answered ({answeredCount})</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded bg-slate-950 border border-slate-800 inline-block" />
                <span>Unanswered ({qList.length - answeredCount})</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setConfirmSubmitOpen(true)}
              className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
            >
              Finish &amp; Submit
            </button>
          </div>
        </div>

        {/* Submission Confirmation Modal */}
        {confirmSubmitOpen && (
          <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-md w-full p-5 space-y-4">
              <h3 className="text-base font-bold text-white">Confirm Final Submission</h3>
              <p className="text-xs text-slate-300">
                You have answered <strong>{answeredCount}</strong> out of <strong>{qList.length}</strong> questions.
                {answeredCount < qList.length && (
                  <span className="block text-amber-300 mt-1">
                    {qList.length - answeredCount} question(s) are still unanswered.
                  </span>
                )}
              </p>
              <p className="text-xs text-slate-400">
                Once submitted, responses cannot be modified.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmSubmitOpen(false)}
                  className="px-3.5 py-2 rounded-lg bg-slate-800 text-xs text-slate-200 cursor-pointer"
                >
                  Continue Exam
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => performSubmit(false)}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
                >
                  {submitting ? 'Submitting...' : 'Confirm & Submit'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ====================================================
  // VIEW 2: STUDENT PORTAL (CATALOGUE OR RESULTS & ANALYTICS)
  // ====================================================
  return (
    <div className="space-y-6">
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] uppercase font-bold text-emerald-400 tracking-wider">
            Student Online Assessments · {user?.currentClass || 'Scholar'}
          </span>
          <h1 className="text-lg font-bold text-white mt-0.5">Assessments &amp; Online Examinations</h1>
        </div>

        <nav className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 p-1 rounded-lg">
          <a
            href={makeHref('catalogue')}
            onClick={(e) => handleNav(e, 'catalogue')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 ${
              subTab === 'catalogue' ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" /> Available Assessments
          </a>
          <a
            href={makeHref('results')}
            onClick={(e) => handleNav(e, 'results')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 ${
              subTab === 'results' ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" /> Assessment Results &amp; Analytics
          </a>
        </nav>
      </div>

      {examError && (
        <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-300 flex items-center justify-between">
          <span>{examError}</span>
          <button onClick={() => setExamError(null)} className="text-rose-200 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {submittedSummary && (
        <div className="bg-slate-900 border border-emerald-500/40 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-emerald-400">
              {submittedSummary.autoExpired ? 'Time Expired — Auto-Submitted Successfully' : 'Assessment Submitted Successfully'}
            </div>
            <h3 className="text-base font-bold text-white">{submittedSummary.assessmentTitle}</h3>
            <p className="text-xs text-slate-300">
              {submittedSummary.status === 'pending_grading'
                ? 'Objective questions have been auto-marked. Your subjective/essay answers are pending teacher grading.'
                : submittedSummary.isPublishedToStudent
                ? `Score: ${submittedSummary.totalMarksObtained} / ${submittedSummary.totalAvailableMarks} (${submittedSummary.percentage}%)`
                : 'Your submission is recorded and awaiting administrator result release.'}
            </p>
          </div>
          <a
            href={makeHref('results')}
            onClick={(e) => handleNav(e, 'results')}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white shrink-0"
          >
            View in Assessment Results
          </a>
        </div>
      )}

      {/* Categories & Filters Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedCategoryId('all')}
          className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
            selectedCategoryId === 'all'
              ? 'bg-emerald-600 text-white border-emerald-500'
              : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
          }`}
        >
          All Categories
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setSelectedCategoryId(String(c.id))}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
              selectedCategoryId === String(c.id)
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
            }`}
          >
            {c.name} ({c.assessmentCount || 0})
          </button>
        ))}

        <div className="ml-auto flex items-center gap-2">
          <select
            value={filterSubjectId}
            onChange={(e) => setFilterSubjectId(e.target.value)}
            className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="all">All Subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>

          <select
            value={filterTerm}
            onChange={(e) => setFilterTerm(e.target.value)}
            className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="all">All Terms</option>
            <option value="First Term">First Term</option>
            <option value="Second Term">Second Term</option>
            <option value="Third Term">Third Term</option>
          </select>
        </div>
      </div>

      {/* SUBTAB A: CATALOGUE */}
      {subTab === 'catalogue' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {loading ? (
            <div className="md:col-span-2 p-10 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-400" /> Loading assessments...
            </div>
          ) : assessments.length === 0 ? (
            <div className="md:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-10 text-center text-xs text-slate-400">
              No assessments are currently scheduled in this category for your class.
            </div>
          ) : (
            assessments.map((ass: any) => (
              <div
                key={ass.id}
                className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-emerald-400">
                      {ass.subjectName} · {ass.categoryName}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                        ass.computedStatus === 'Available'
                          ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                          : ass.computedStatus === 'In Progress'
                          ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                          : ass.computedStatus === 'Completed'
                          ? 'bg-indigo-500/10 text-indigo-300 border-indigo-500/30'
                          : 'bg-slate-800 text-slate-400 border-slate-700'
                      }`}
                    >
                      {ass.computedStatus}
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-white">{ass.title}</h3>

                  <div className="text-xs text-slate-400 flex flex-wrap gap-x-2 gap-y-1 tabular-nums">
                    <span>{ass.durationMinutes} mins</span>
                    <span>·</span>
                    <span>{ass.questionCount} Questions</span>
                    <span>·</span>
                    <span>{ass.totalMarks} Marks</span>
                    <span>·</span>
                    <span>
                      Attempts: {ass.attemptsUsed}/{ass.maxAttempts}
                    </span>
                  </div>

                  {(ass.opensAt || ass.closesAt) && (
                    <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>
                        {ass.opensAt ? `Opens ${new Date(ass.opensAt).toLocaleString()}` : ''}{' '}
                        {ass.closesAt ? `· Closes ${new Date(ass.closesAt).toLocaleString()}` : ''}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                  {ass.activeAttemptId ? (
                    <button
                      type="button"
                      onClick={() => handleStartOrResume(ass.id)}
                      className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" /> Resume Exam
                    </button>
                  ) : ass.canStartNewAttempt ? (
                    <button
                      type="button"
                      onClick={() => handleStartOrResume(ass.id)}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" /> Start Assessment
                    </button>
                  ) : ass.latestAttemptId ? (
                    <button
                      type="button"
                      onClick={() => openAnswerReview(ass.latestAttemptId)}
                      className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" /> View Submission
                    </button>
                  ) : (
                    <span className="text-xs text-slate-500 flex items-center gap-1">
                      <Lock className="w-3.5 h-3.5" /> {ass.computedStatus}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* SUBTAB B: STUDENT ASSESSMENT RESULTS & VISUAL ANALYTICS */}
      {subTab === 'results' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[
              { label: 'Completed Assessments', val: analytics?.summary?.totalCompleted ?? 0, tone: 'text-white' },
              { label: 'Average Percentage', val: `${analytics?.summary?.averagePercentage ?? 0}%`, tone: 'text-emerald-400' },
              { label: 'Highest Score', val: `${analytics?.summary?.highestScore ?? 0}%`, tone: 'text-indigo-300' },
              { label: 'Lowest Score', val: `${analytics?.summary?.lowestScore ?? 0}%`, tone: 'text-amber-300' },
            ].map((k) => (
              <div key={k.label} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                <span className="text-xs text-slate-400 block">{k.label}</span>
                <span className={`text-2xl font-bold font-mono tabular-nums mt-1 block ${k.tone}`}>{k.val}</span>
              </div>
            ))}
          </div>

          {/* Analytics Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-4">Performance by Subject</h3>
              <div className="h-56">
                {analytics?.bySubject?.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.bySubject}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="subject" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                      <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                      <Bar dataKey="averagePercentage" name="Average %" fill="#10b981" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-500">
                    Complete published assessments to view subject trends.
                  </div>
                )}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-4">Score Progression Over Time</h3>
              <div className="h-56">
                {analytics?.trendOverTime?.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={analytics.trendOverTime}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                      <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                      <Line type="monotone" dataKey="percentage" name="Score %" stroke="#6366f1" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-500">
                    Score progression will appear after your assessments are graded.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Completed Assessments Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-medium">Assessment</th>
                  <th className="py-3 px-4 font-medium">Category &amp; Subject</th>
                  <th className="py-3 px-4 font-medium">Marks</th>
                  <th className="py-3 px-4 font-medium">%</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Feedback</th>
                  <th className="py-3 px-4 font-medium text-right">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-200">
                {myAttempts.map((att) => (
                  <tr key={att.id}>
                    <td className="py-3 px-4 font-medium text-white">
                      {att.assessmentTitle}
                      <div className="text-[11px] text-slate-400">
                        {att.submittedAt ? new Date(att.submittedAt).toLocaleString() : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-300">
                      {att.subjectName} · {att.categoryName}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums">
                      {att.isPublishedToStudent ? `${att.totalMarksObtained} / ${att.totalAvailableMarks}` : 'Pending'}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-emerald-400 font-semibold">
                      {att.isPublishedToStudent ? `${att.percentage}%` : '—'}
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[11px]">
                        {att.status === 'pending_grading'
                          ? 'Pending Grading'
                          : att.isPublishedToStudent
                          ? 'Completed'
                          : 'Submitted'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-300 max-w-xs truncate">
                      {att.teacherFeedback || '—'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {att.isPublishedToStudent && att.allowStudentReview ? (
                        <button
                          type="button"
                          onClick={() => openAnswerReview(att.id)}
                          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-emerald-300 border border-slate-700 cursor-pointer"
                        >
                          Review Answers
                        </button>
                      ) : (
                        <span className="text-slate-500">Locked</span>
                      )}
                    </td>
                  </tr>
                ))}
                {myAttempts.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No submitted assessments recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ANSWER REVIEW MODAL */}
      {reviewModalData && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-3xl w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white">{reviewModalData.assessment?.title}</h3>
                <p className="text-xs text-slate-400">
                  {reviewModalData.attempt?.isPublishedToStudent
                    ? `Final Score: ${reviewModalData.attempt?.totalMarksObtained} / ${reviewModalData.attempt?.totalAvailableMarks} (${reviewModalData.attempt?.percentage}%)`
                    : 'Awaiting grading / result publication'}
                </p>
              </div>
              <button onClick={() => setReviewModalData(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {reviewModalData.attempt?.teacherFeedback && (
              <div className="p-3 rounded-lg bg-emerald-950/30 border border-emerald-500/30 text-xs text-emerald-200">
                <strong>Teacher Feedback:</strong> {reviewModalData.attempt.teacherFeedback}
              </div>
            )}

            <div className="space-y-3">
              {(reviewModalData.items || []).map((it: any) => (
                <div key={it.questionSnapshotId} className="p-3.5 bg-slate-950 border border-slate-800 rounded-lg space-y-2 text-xs">
                  <div className="flex justify-between text-slate-400">
                    <span>Question {it.displayNumber}</span>
                    <span className="font-mono tabular-nums">
                      {it.marksAwarded} / {it.marks} marks
                    </span>
                  </div>
                  <p className="text-sm text-white">{it.questionText}</p>
                  <div className="text-slate-300">
                    <strong>Your Answer:</strong> {it.studentAnswer || '(No response)'}
                  </div>
                  {reviewModalData.canRevealCorrectAnswers && it.correctAnswer && (
                    <div className="text-emerald-400">
                      <strong>Correct Answer:</strong> {it.correctAnswer}
                    </div>
                  )}
                  {reviewModalData.canRevealCorrectAnswers && it.explanation && (
                    <div className="text-slate-400">
                      <strong>Explanation:</strong> {it.explanation}
                    </div>
                  )}
                  {it.teacherComment && (
                    <div className="text-amber-300">
                      <strong>Marker Note:</strong> {it.teacherComment}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
