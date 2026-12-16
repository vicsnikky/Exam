import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import {
  FileUp,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  AlertTriangle,
  Eye,
  Trash2,
  ArrowUp,
  ArrowDown,
  BookOpen,
  Layers,
  BarChart3,
  ClipboardCheck,
  Archive,
  Send,
  Save,
  Download,
  Printer,
  Clock,
  Shuffle,
  Image as ImageIcon,
  FileText,
  Edit3,
  X,
  CheckSquare,
  Square,
  FolderPlus,
  Loader2,
  ShieldCheck,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { SCHOOL_CLASSES } from '../constants/classes.ts';
import { fetchAllSubjectsUnified } from '../lib/subjectStore.ts';
import {
  AssessmentCategory,
  AssessmentQuestionSnapshot,
  DifficultyLevel,
  OnlineAssessment,
  OnlineAttemptRecord,
  OnlineQuestionType,
  QuestionBankItem,
  Subject,
} from '../types/index.ts';

type HubSubTab = 'assessments' | 'builder' | 'bank' | 'results' | 'analytics';

const QUESTION_TYPE_LABELS: Record<OnlineQuestionType, string> = {
  mcq: 'Multiple Choice',
  true_false: 'True / False',
  fill_blank: 'Fill in the Blank',
  short_answer: 'Short Answer',
  essay: 'Essay / Theory',
};

const MATH_SYMBOLS = ['±', '×', '÷', '√', 'π', 'θ', 'Δ', '∑', '≤', '≥', '≠', '≈', '²', '³', '½', '→'];

function readInitialParam(key: string): string {
  try {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get(key) || '';
    }
  } catch {}
  return '';
}

export const AssessmentManagementHub: React.FC = () => {
  const { token, user } = useAuth();
  const authHeaders = useMemo(
    () => ({
      Authorization: `Bearer ${token || 'local-admin-auth:admin@school.edu'}`,
    }),
    [token]
  );

  const [subTab, setSubTab] = useState<HubSubTab>(() => {
    const sub = readInitialParam('sub') as HubSubTab;
    return ['assessments', 'builder', 'bank', 'results', 'analytics'].includes(sub) ? sub : 'assessments';
  });

  useEffect(() => {
    const onPop = () => {
      const sub = readInitialParam('sub') as HubSubTab;
      if (['assessments', 'builder', 'bank', 'results', 'analytics'].includes(sub)) {
        setSubTab(sub);
      }
      const subj = readInitialParam('subjectId');
      if (subj) setBankSubFilter(subj);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [categories, setCategories] = useState<AssessmentCategory[]>([]);
  const [assessments, setAssessments] = useState<OnlineAssessment[]>([]);
  const [bankQuestions, setBankQuestions] = useState<QuestionBankItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  // Category modal state
  const [showCatModal, setShowCatModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [editingCat, setEditingCat] = useState<AssessmentCategory | null>(null);
  const [savingCat, setSavingCat] = useState(false);
  const [catModalError, setCatModalError] = useState<string | null>(null);

  // List filters
  const [filterCat, setFilterCat] = useState('all');
  const [filterSub, setFilterSub] = useState('all');
  const [filterCls, setFilterCls] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');

  // Assessment Builder / Editor State
  const [editingAssessmentId, setEditingAssessmentId] = useState<number | null>(() => {
    const idParam = Number(readInitialParam('assessmentId'));
    return !isNaN(idParam) && idParam > 0 && readInitialParam('sub') === 'builder' ? idParam : null;
  });
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState<number | ''>('');
  const [subjectId, setSubjectId] = useState<number | ''>('');
  const [targetClass, setTargetClass] = useState('JSS 1');
  const [session, setSession] = useState('2026/2027');
  const [term, setTerm] = useState('First Term');
  const [instructions, setInstructions] = useState('Answer all questions carefully within the allocated time.');
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [totalMarks, setTotalMarks] = useState(100);
  const [opensAt, setOpensAt] = useState('');
  const [closesAt, setClosesAt] = useState('');
  const [maxAttempts, setMaxAttempts] = useState(1);
  const [randomiseQuestions, setRandomiseQuestions] = useState(false);
  const [randomiseOptions, setRandomiseOptions] = useState(false);
  const [poolCount, setPoolCount] = useState<string>('');
  const [allowStudentReview, setAllowStudentReview] = useState(true);
  const [publishMode, setPublishMode] = useState<'immediate' | 'after_approval'>('immediate');
  const [sourceDocId, setSourceDocId] = useState<number | null>(null);
  const [saveToQuestionBank, setSaveToQuestionBank] = useState(true);
  const [draftQuestions, setDraftQuestions] = useState<AssessmentQuestionSnapshot[]>([]);
  const [extractedImagesPool, setExtractedImagesPool] = useState<Array<{ name: string; dataUrl: string }>>([]);
  const [extractingDoc, setExtractingDoc] = useState(false);
  const [savingAssessment, setSavingAssessment] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showBankPicker, setShowBankPicker] = useState(false);
  const [selectedBankIds, setSelectedBankIds] = useState<Set<number>>(new Set());

  // Question Bank filters & modal
  const [bankSubFilter, setBankSubFilter] = useState(() => readInitialParam('subjectId') || 'all');
  const [bankClsFilter, setBankClsFilter] = useState('all');
  const [bankTypeFilter, setBankTypeFilter] = useState('all');
  const [bankDiffFilter, setBankDiffFilter] = useState('all');
  const [bankTopicFilter, setBankTopicFilter] = useState('');
  const [bankKeyword, setBankKeyword] = useState('');
  const [editingBankItem, setEditingBankItem] = useState<Partial<QuestionBankItem> | null>(null);

  // Results & Grading State
  const [resultsAssessmentId, setResultsAssessmentId] = useState<string>(() => readInitialParam('assessmentId') || 'all');
  const [resultsCatId, setResultsCatId] = useState('all');
  const [resultsSubId, setResultsSubId] = useState('all');
  const [resultsClass, setResultsClass] = useState('all');
  const [resultsSearch, setResultsSearch] = useState('');
  const [attemptsList, setAttemptsList] = useState<OnlineAttemptRecord[]>([]);
  const [notStartedList, setNotStartedList] = useState<any[]>([]);
  const [gradingModalAttempt, setGradingModalAttempt] = useState<any | null>(null);
  const [gradingItems, setGradingItems] = useState<any[]>([]);
  const [gradingFeedback, setGradingFeedback] = useState('');
  const [savingGrades, setSavingGrades] = useState(false);

  // Analytics State
  const [analyticsFilterClass, setAnalyticsFilterClass] = useState('all');
  const [analyticsFilterSub, setAnalyticsFilterSub] = useState('all');
  const [analyticsFilterCat, setAnalyticsFilterCat] = useState('all');
  const [analyticsFilterAss, setAnalyticsFilterAss] = useState('all');
  const [analyticsData, setAnalyticsData] = useState<any>(null);

  const switchSubTab = (tab: HubSubTab, extraParams?: Record<string, string>) => {
    setSubTab(tab);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', 'assessment-management');
      url.searchParams.set('sub', tab);
      if (extraParams) {
        Object.entries(extraParams).forEach(([k, v]) => url.searchParams.set(k, v));
      } else {
        url.searchParams.delete('assessmentId');
      }
      window.history.replaceState({}, '', url.toString());
    }
  };

  const makeNavHref = (tab: HubSubTab, extra?: Record<string, string>) => {
    const params = new URLSearchParams({ tab: 'assessment-management', sub: tab, ...(extra || {}) });
    return `/?${params.toString()}`;
  };

  const handleLinkNav = (
    e: React.MouseEvent<HTMLAnchorElement>,
    tab: HubSubTab,
    extra?: Record<string, string>,
    callback?: () => void
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    callback?.();
    switchSubTab(tab, extra);
  };

  const safeParseResponse = async (res: Response, allowStatuses: number[] = []) => {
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
    if (!res.ok && !allowStatuses.includes(res.status)) {
      throw new Error(parsed?.error || parsed?.message || `Request failed (${res.status})`);
    }
    return parsed || {};
  };

  const loadCoreData = async () => {
    setLoading(true);
    try {
      const [subsRes, catResPromise, assResPromise] = await Promise.allSettled([
        fetchAllSubjectsUnified(token),
        fetch('/api/assessment-module/categories', { headers: authHeaders }).then(safeParseResponse),
        fetch('/api/assessment-module/assessments', { headers: authHeaders }).then(safeParseResponse),
      ]);

      const subs = subsRes.status === 'fulfilled' ? subsRes.value || [] : [];
      setSubjects(subs);
      if (!subjectId && subs.length > 0) {
        setSubjectId(subs[0].id);
      }

      const errors: string[] = [];
      if (catResPromise.status === 'fulfilled') {
        const cats = catResPromise.value?.categories || [];
        setCategories(cats);
        if (!categoryId && cats.length > 0) {
          setCategoryId(cats[0].id);
        }
      } else {
        errors.push(catResPromise.reason?.message || 'Failed to load categories');
      }

      if (assResPromise.status === 'fulfilled') {
        setAssessments(assResPromise.value?.assessments || []);
      } else {
        errors.push(assResPromise.reason?.message || 'Failed to load assessments');
      }

      if (errors.length > 0) {
        showToast('error', errors[0]);
      }
    } catch (e: any) {
      showToast('error', e.message || 'Failed to load assessment module data');
    } finally {
      setLoading(false);
    }
  };

  const loadBankQuestions = async () => {
    try {
      const params = new URLSearchParams();
      if (bankSubFilter !== 'all') params.set('subjectId', bankSubFilter);
      if (bankClsFilter !== 'all') params.set('classLevel', bankClsFilter);
      if (bankTypeFilter !== 'all') params.set('questionType', bankTypeFilter);
      if (bankDiffFilter !== 'all') params.set('difficulty', bankDiffFilter);
      if (bankTopicFilter.trim()) params.set('topic', bankTopicFilter.trim());
      if (bankKeyword.trim()) params.set('search', bankKeyword.trim());

      const res = await fetch(`/api/assessment-module/question-bank?${params.toString()}`, {
        headers: authHeaders,
      });
      const data = await safeParseResponse(res);
      if (Array.isArray(data.questions)) {
        setBankQuestions(data.questions);
      }
    } catch (e: any) {
      console.error('Question bank load failed:', e);
      showToast('error', e?.message || 'Failed to load Question Bank');
    }
  };

  const loadResults = async () => {
    try {
      const params = new URLSearchParams();
      if (resultsAssessmentId !== 'all') params.set('assessmentId', resultsAssessmentId);
      if (resultsCatId !== 'all') params.set('categoryId', resultsCatId);
      if (resultsSubId !== 'all') params.set('subjectId', resultsSubId);
      if (resultsClass !== 'all') params.set('targetClass', resultsClass);
      if (resultsSearch.trim()) params.set('search', resultsSearch.trim());

      const res = await fetch(`/api/assessment-module/results?${params.toString()}`, {
        headers: authHeaders,
      });
      const data = await safeParseResponse(res);
      setAttemptsList(data.attempts || []);
      setNotStartedList(data.notStartedStudents || []);
    } catch (e: any) {
      console.error('Results load failed:', e);
      showToast('error', e?.message || 'Failed to load assessment results');
    }
  };

  const loadAnalytics = async () => {
    try {
      const params = new URLSearchParams();
      if (analyticsFilterClass !== 'all') params.set('targetClass', analyticsFilterClass);
      if (analyticsFilterSub !== 'all') params.set('subjectId', analyticsFilterSub);
      if (analyticsFilterCat !== 'all') params.set('categoryId', analyticsFilterCat);
      if (analyticsFilterAss !== 'all') params.set('assessmentId', analyticsFilterAss);

      const res = await fetch(`/api/assessment-module/analytics/admin?${params.toString()}`, {
        headers: authHeaders,
      });
      const data = await safeParseResponse(res);
      setAnalyticsData(data);
    } catch (e: any) {
      console.error('Analytics load failed:', e);
      showToast('error', e?.message || 'Failed to load analytics');
    }
  };

  useEffect(() => {
    loadCoreData();
  }, [token]);

  useEffect(() => {
    if (subTab === 'bank' || showBankPicker) loadBankQuestions();
  }, [subTab, showBankPicker, bankSubFilter, bankClsFilter, bankTypeFilter, bankDiffFilter]);

  useEffect(() => {
    if (subTab === 'results') loadResults();
  }, [subTab, resultsAssessmentId, resultsCatId, resultsSubId, resultsClass]);

  useEffect(() => {
    if (subTab === 'analytics') loadAnalytics();
  }, [subTab, analyticsFilterClass, analyticsFilterSub, analyticsFilterCat, analyticsFilterAss]);

  useEffect(() => {
    if (editingAssessmentId && subTab === 'builder') {
      openAssessmentInBuilder(editingAssessmentId);
    }
  }, []);

  const resetBuilder = () => {
    setEditingAssessmentId(null);
    setTitle('');
    setCategoryId(categories[0]?.id || '');
    setSubjectId(subjects[0]?.id || '');
    setTargetClass('JSS 1');
    setSession('2026/2027');
    setTerm('First Term');
    setInstructions('Answer all questions carefully within the allocated time.');
    setDurationMinutes(45);
    setTotalMarks(100);
    setOpensAt('');
    setClosesAt('');
    setMaxAttempts(1);
    setRandomiseQuestions(false);
    setRandomiseOptions(false);
    setPoolCount('');
    setAllowStudentReview(true);
    setPublishMode('immediate');
    setSourceDocId(null);
    setDraftQuestions([]);
    setExtractedImagesPool([]);
  };

  const openAssessmentInBuilder = async (id: number) => {
    try {
      const res = await fetch(`/api/assessment-module/assessments/${id}`, { headers: authHeaders });
      const data = await safeParseResponse(res);
      const a = data.assessment;
      setEditingAssessmentId(a.id);
      setTitle(a.title);
      setCategoryId(a.categoryId);
      setSubjectId(a.subjectId);
      setTargetClass(a.targetClass);
      setSession(a.session);
      setTerm(a.term);
      setInstructions(a.instructions || '');
      setDurationMinutes(a.durationMinutes);
      setTotalMarks(Number(a.totalMarks));
      setOpensAt(a.opensAt ? new Date(a.opensAt).toISOString().slice(0, 16) : '');
      setClosesAt(a.closesAt ? new Date(a.closesAt).toISOString().slice(0, 16) : '');
      setMaxAttempts(a.maxAttempts);
      setRandomiseQuestions(a.randomiseQuestions);
      setRandomiseOptions(a.randomiseOptions);
      setPoolCount(a.poolCount ? String(a.poolCount) : '');
      setAllowStudentReview(a.allowStudentReview);
      setPublishMode(a.publishMode || 'immediate');
      setSourceDocId(a.sourceDocId || null);
      setDraftQuestions(data.questions || []);
      switchSubTab('builder', { assessmentId: String(id) });
    } catch (e: any) {
      showToast('error', e.message);
    }
  };

  // Document Extraction Handler (PDF, DOCX, Scanned Image)
  const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExtractingDoc(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/assessment-module/extract-document', {
        method: 'POST',
        headers: authHeaders,
        body: formData,
      });
      const data = await safeParseResponse(res);

      setSourceDocId(data.docId || null);
      if (Array.isArray(data.extractedImages)) {
        setExtractedImagesPool((prev) => [...prev, ...data.extractedImages]);
      }
      const extracted: AssessmentQuestionSnapshot[] = (data.questions || []).map((q: any, idx: number) => ({
        ...q,
        orderIndex: draftQuestions.length + idx,
      }));
      setDraftQuestions((prev) => [...prev, ...extracted]);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' '));
      }
      showToast(
        'success',
        `Extracted ${extracted.length} question(s) from ${file.name}. ${
          data.lowConfidenceCount > 0
            ? `${data.lowConfidenceCount} flagged for manual review.`
            : 'Ready for verification.'
        }`
      );
    } catch (err: any) {
      showToast('error', err.message || 'Extraction error');
    } finally {
      setExtractingDoc(false);
      e.target.value = '';
    }
  };

  // Question Editor Mutations
  const addManualQuestion = (type: OnlineQuestionType = 'mcq') => {
    const newQ: AssessmentQuestionSnapshot = {
      orderIndex: draftQuestions.length,
      questionType: type,
      topic: 'General',
      difficulty: 'Medium',
      marks: type === 'essay' ? 10 : type === 'short_answer' ? 2 : 1,
      questionText: '',
      options:
        type === 'mcq'
          ? [
              { key: 'A', text: '' },
              { key: 'B', text: '' },
              { key: 'C', text: '' },
              { key: 'D', text: '' },
            ]
          : type === 'true_false'
          ? [
              { key: 'True', text: 'True' },
              { key: 'False', text: 'False' },
            ]
          : [],
      correctAnswer: type === 'mcq' ? 'A' : type === 'true_false' ? 'True' : '',
      acceptedAnswers: [],
      caseSensitive: false,
      explanation: '',
      mediaUrl: null,
      needsReview: false,
      extractionConfidence: 'high',
      reviewNote: '',
    };
    setDraftQuestions((prev) => [...prev, newQ]);
  };

  const updateDraftQuestion = (idx: number, patch: Partial<AssessmentQuestionSnapshot>) => {
    setDraftQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const moveDraftQuestion = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= draftQuestions.length) return;
    setDraftQuestions((prev) => {
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy.map((q, i) => ({ ...q, orderIndex: i }));
    });
  };

  const handleQuestionImageUpload = (idx: number, file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateDraftQuestion(idx, { mediaUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const importSelectedFromBank = () => {
    const chosen = bankQuestions.filter((b) => selectedBankIds.has(b.id));
    const snapshots: AssessmentQuestionSnapshot[] = chosen.map((b, i) => ({
      sourceBankQuestionId: b.id, // Snapshot created independently!
      orderIndex: draftQuestions.length + i,
      questionType: b.questionType,
      topic: b.topic,
      difficulty: b.difficulty,
      marks: Number(b.marks) || 1,
      questionText: b.questionText,
      options: b.options || [],
      correctAnswer: b.correctAnswer || '',
      acceptedAnswers: b.acceptedAnswers || [],
      caseSensitive: b.caseSensitive,
      explanation: b.explanation || '',
      mediaUrl: b.mediaUrl || null,
      needsReview: false,
      extractionConfidence: 'high',
      reviewNote: '',
    }));
    setDraftQuestions((prev) => [...prev, ...snapshots]);
    setSelectedBankIds(new Set());
    setShowBankPicker(false);
    showToast('success', `Imported ${snapshots.length} independent question snapshot(s) from Question Bank.`);
  };

  const handleSaveAssessment = async (publishAfterSave = false) => {
    if (!title.trim() || !categoryId || !subjectId || !targetClass) {
      showToast('error', 'Assessment Title, Category, Subject, and Target Class are required.');
      return;
    }
    if (draftQuestions.length === 0) {
      showToast('error', 'Please add at least one question before saving.');
      return;
    }
    const invalidQ = draftQuestions.findIndex((q) => !q.questionText.trim());
    if (invalidQ >= 0) {
      showToast('error', `Question #${invalidQ + 1} has empty question text.`);
      return;
    }

    setSavingAssessment(true);
    try {
      const selectedSub = subjects.find((s) => Number(s.id) === Number(subjectId));
      const payload = {
        title: title.trim(),
        categoryId: Number(categoryId),
        subjectId: Number(subjectId),
        subjectName: selectedSub?.name || '',
        targetClass,
        session,
        term,
        instructions,
        durationMinutes: Number(durationMinutes) || 30,
        totalMarks: Number(totalMarks) || 100,
        opensAt: opensAt || null,
        closesAt: closesAt || null,
        maxAttempts: Number(maxAttempts) || 1,
        randomiseQuestions,
        randomiseOptions,
        poolCount: poolCount ? Number(poolCount) : null,
        allowStudentReview,
        publishMode,
        sourceDocId,
        saveToQuestionBank,
        questions: draftQuestions.map((q, idx) => ({ ...q, orderIndex: idx })),
      };

      const url = editingAssessmentId
        ? `/api/assessment-module/assessments/${editingAssessmentId}`
        : '/api/assessment-module/assessments';
      const method = editingAssessmentId ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(payload),
      });
      const data = await safeParseResponse(res);

      const savedId = editingAssessmentId || data.assessment?.id;
      setEditingAssessmentId(savedId);

      if (publishAfterSave && savedId) {
        const flagged = draftQuestions.filter((q) => q.needsReview).length;
        const pubRes = await fetch(`/api/assessment-module/assessments/${savedId}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({ status: 'published', confirmNeedsReviewOverride: flagged === 0 }),
        });
        const pubData = await safeParseResponse(pubRes, [409]);
        if (!pubRes.ok) {
          showToast('error', pubData.error || 'Saved as Draft. Resolve flagged questions before publishing.');
        } else {
          showToast('success', 'Assessment verified, approved, and published to students.');
          await loadCoreData();
          switchSubTab('assessments');
          return;
        }
      } else {
        showToast('success', 'Assessment saved as Draft (not published to students yet).');
      }
      await loadCoreData();
    } catch (e: any) {
      showToast('error', e.message);
    } finally {
      setSavingAssessment(false);
    }
  };

  const handleToggleAssessmentStatus = async (ass: OnlineAssessment, newStatus: 'published' | 'archived' | 'draft') => {
    try {
      let res = await fetch(`/api/assessment-module/assessments/${ass.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ status: newStatus }),
      });
      let data = await safeParseResponse(res, [409]);
      if (res.status === 409 && newStatus === 'published') {
        // Explicit administrator review confirmation if flagged questions exist
        showToast('error', data.error);
        openAssessmentInBuilder(ass.id);
        return;
      }
      showToast('success', `"${ass.title}" updated to ${newStatus}.`);
      loadCoreData();
    } catch (e: any) {
      showToast('error', e.message);
    }
  };

  // Category CRUD handlers
  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim() || savingCat) return;
    setSavingCat(true);
    setCatModalError(null);
    try {
      const url = editingCat
        ? `/api/assessment-module/categories/${editingCat.id}`
        : '/api/assessment-module/categories';
      const method = editingCat ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ name: newCatName.trim(), description: newCatDesc.trim() }),
      });
      const data = await safeParseResponse(res);
      if (data.category) {
        if (editingCat) {
          setCategories((prev) =>
            prev.map((c) => (c.id === editingCat.id ? { ...c, ...data.category } : c))
          );
        } else {
          setCategories((prev) => [...prev.filter((c) => c.id !== data.category.id), data.category]);
          setCategoryId(data.category.id);
        }
      }
      showToast('success', editingCat ? 'Category updated.' : 'Category created.');
      setNewCatName('');
      setNewCatDesc('');
      setEditingCat(null);
    } catch (e: any) {
      const msg = e.message || 'Failed to save category';
      setCatModalError(msg);
      showToast('error', msg);
    } finally {
      setSavingCat(false);
    }
  };

  const handleDeleteCategory = async (cat: AssessmentCategory) => {
    setCatModalError(null);
    try {
      const res = await fetch(`/api/assessment-module/categories/${cat.id}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      await safeParseResponse(res);
      setCategories((prev) => prev.filter((c) => c.id !== cat.id));
      showToast('success', `Deleted category "${cat.name}".`);
    } catch (e: any) {
      const msg = e.message || 'Failed to delete category';
      setCatModalError(msg);
      showToast('error', msg);
    }
  };

  // Bank Item Save/Delete
  const handleSaveBankItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBankItem?.questionText?.trim() || !editingBankItem?.subjectId) return;
    try {
      const isEdit = Boolean(editingBankItem.id);
      const url = isEdit
        ? `/api/assessment-module/question-bank/${editingBankItem.id}`
        : '/api/assessment-module/question-bank';
      const bankSub = subjects.find((s) => Number(s.id) === Number(editingBankItem.subjectId));
      const res = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ ...editingBankItem, subjectName: bankSub?.name || '' }),
      });
      await safeParseResponse(res);
      showToast('success', isEdit ? 'Question Bank item updated (historical assessments untouched).' : 'Question added to Centralised Bank.');
      setEditingBankItem(null);
      loadBankQuestions();
    } catch (e: any) {
      showToast('error', e.message);
    }
  };

  const handleDeleteBankItem = async (id: number) => {
    try {
      const res = await fetch(`/api/assessment-module/question-bank/${id}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      await safeParseResponse(res);
      showToast('success', 'Removed question from bank.');
      loadBankQuestions();
    } catch (e: any) {
      showToast('error', e.message);
    }
  };

  // Manual Subjective Grading
  const openGradingModal = async (attemptId: number) => {
    try {
      const res = await fetch(`/api/assessment-module/attempts/${attemptId}/details`, { headers: authHeaders });
      const data = await safeParseResponse(res);
      setGradingModalAttempt(data);
      setGradingItems(data.items || []);
      setGradingFeedback(data.attempt?.teacherFeedback || '');
    } catch (e: any) {
      showToast('error', e.message);
    }
  };

  const submitManualGrades = async (publishToStudent: boolean) => {
    if (!gradingModalAttempt) return;
    setSavingGrades(true);
    try {
      const gradesPayload = gradingItems
        .filter((it) => !it.autoGraded)
        .map((it) => ({
          questionSnapshotId: it.questionSnapshotId,
          marksAwarded: Number(it.marksAwarded) || 0,
          teacherComment: it.teacherComment || '',
        }));

      const res = await fetch(`/api/assessment-module/attempts/${gradingModalAttempt.attempt.id}/grade`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          grades: gradesPayload,
          teacherFeedback: gradingFeedback,
          publishToStudent,
        }),
      });
      await safeParseResponse(res);
      showToast('success', 'Grades and feedback saved cleanly.');
      setGradingModalAttempt(null);
      loadResults();
    } catch (e: any) {
      showToast('error', e.message);
    } finally {
      setSavingGrades(false);
    }
  };

  const togglePublishAttempt = async (att: OnlineAttemptRecord) => {
    try {
      const res = await fetch(`/api/assessment-module/attempts/${att.id}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ publish: !att.isPublishedToStudent }),
      });
      if (!res.ok) throw new Error('Failed to update publish status');
      loadResults();
    } catch (e: any) {
      showToast('error', e.message);
    }
  };

  // Excel Exports
  const exportResultsToExcel = () => {
    const rows = attemptsList.map((a) => ({
      'Student ID': a.studentNumber,
      'Student Name': a.studentName,
      Class: a.studentClass,
      Assessment: a.assessmentTitle,
      Category: a.categoryName,
      Subject: a.subjectName,
      Term: a.term,
      Session: a.session,
      Attempt: a.attemptNumber,
      'Objective Marks': a.objectiveMarks,
      'Subjective Marks': a.subjectiveMarks,
      'Marks Obtained': a.totalMarksObtained,
      'Total Marks': a.totalAvailableMarks,
      'Percentage (%)': a.percentage,
      Status: a.status,
      Published: a.isPublishedToStudent ? 'Published' : 'Withheld',
      'Submitted At': a.submittedAt ? new Date(a.submittedAt).toLocaleString() : 'In Progress',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Assessment Results');
    XLSX.writeFile(wb, `FIS_Assessment_Results_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const exportAnalyticsToExcel = () => {
    if (!analyticsData) return;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([analyticsData.classSummary || {}]),
      'Summary'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(analyticsData.subjectPerformance || []),
      'By Subject'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(analyticsData.questionAnalysis || []),
      'Question Analysis'
    );
    XLSX.writeFile(wb, `FIS_Assessment_Analytics_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const filteredAssessments = useMemo(() => {
    return assessments.filter((a) => {
      if (filterCat !== 'all' && a.categoryId !== Number(filterCat)) return false;
      if (filterSub !== 'all' && a.subjectId !== Number(filterSub)) return false;
      if (filterCls !== 'all' && a.targetClass !== filterCls) return false;
      if (filterStatus !== 'all' && a.status !== filterStatus) return false;
      return true;
    });
  }, [assessments, filterCat, filterSub, filterCls, filterStatus]);

  const totalDraftMarks = useMemo(
    () => draftQuestions.reduce((acc, q) => acc + (Number(q.marks) || 0), 0),
    [draftQuestions]
  );

  return (
    <div className="space-y-6">
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-[100] px-4 py-3 rounded-xl border text-xs font-medium shadow-xl flex items-center gap-2 ${
            toast.type === 'success'
              ? 'bg-slate-900 border-emerald-500/50 text-emerald-300'
              : 'bg-slate-900 border-rose-500/50 text-rose-300'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Workspace Header & Sub-Navigation */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-emerald-400" />
            Assessment, Online Examination &amp; Question Bank
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Upload PDF/DOCX exams, verify extracted questions, manage reusable banks, grade submissions, and track analytics.
          </p>
        </div>

        <nav className="flex flex-wrap items-center gap-1.5 border border-slate-800 bg-slate-950/60 p-1 rounded-lg">
          {(
            [
              { id: 'assessments', label: 'Assessments', icon: Layers },
              { id: 'builder', label: editingAssessmentId ? 'Edit Assessment' : 'Create & Upload', icon: FileUp },
              { id: 'bank', label: 'Question Bank', icon: BookOpen },
              { id: 'results', label: 'Results & Grading', icon: CheckCircle2 },
              { id: 'analytics', label: 'Analytics', icon: BarChart3 },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <a
                key={item.id}
                href={makeNavHref(item.id)}
                onClick={(e) =>
                  handleLinkNav(e, item.id, undefined, () => {
                    if (item.id === 'builder' && subTab !== 'builder' && !editingAssessmentId) {
                      resetBuilder();
                    }
                  })
                }
                className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition ${
                  active
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </a>
            );
          })}
        </nav>
      </div>

      {/* TAB 1: ASSESSMENTS & CATEGORIES */}
      {subTab === 'assessments' && (
        <div className="space-y-5">
          {/* Action & Filters Toolbar */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterCat}
                onChange={(e) => setFilterCat(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={filterSub}
                onChange={(e) => setFilterSub(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200"
              >
                <option value="all">All Subjects</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <select
                value={filterCls}
                onChange={(e) => setFilterCls(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200"
              >
                <option value="all">All Classes</option>
                {SCHOOL_CLASSES.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200"
              >
                <option value="all">All Statuses</option>
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="archived">Archived</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCatModal(true)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5 text-amber-400" />
                Manage Categories ({categories.length})
              </button>
              <a
                href={makeNavHref('builder')}
                onClick={(e) => handleLinkNav(e, 'builder', undefined, resetBuilder)}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                New Assessment
              </a>
            </div>
          </div>

          {/* Assessments Table / List */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            {loading ? (
              <div className="p-10 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-400" /> Loading assessments...
              </div>
            ) : filteredAssessments.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <FileText className="w-8 h-8 text-slate-600 mx-auto" />
                <p className="text-sm font-medium text-slate-300">No assessments match your filter</p>
                <p className="text-xs text-slate-400">
                  Upload a PDF/DOCX question paper or pick questions from the Question Bank to get started.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-800">
                {filteredAssessments.map((ass) => (
                  <div
                    key={ass.id}
                    className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-800/40 transition"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <a
                          href={makeNavHref('builder', { assessmentId: String(ass.id) })}
                          onClick={(e) =>
                            handleLinkNav(e, 'builder', { assessmentId: String(ass.id) }, () =>
                              openAssessmentInBuilder(ass.id)
                            )
                          }
                          className="text-sm font-semibold text-white hover:text-emerald-400 transition"
                        >
                          {ass.title}
                        </a>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border ${
                            ass.status === 'published'
                              ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                              : ass.status === 'archived'
                              ? 'bg-slate-800 text-slate-400 border-slate-700'
                              : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                          }`}
                        >
                          {ass.status === 'published' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : ass.status === 'archived' ? (
                            <Archive className="w-3 h-3" />
                          ) : (
                            <Edit3 className="w-3 h-3" />
                          )}
                          {ass.status.toUpperCase()}
                        </span>
                        {(ass.lowConfidenceCount || 0) > 0 && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-amber-400 font-medium">
                            <AlertTriangle className="w-3 h-3" />
                            {ass.lowConfidenceCount} flagged for review
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                        <span className="text-slate-200 font-medium">{ass.categoryName}</span>
                        <span>·</span>
                        <span>{ass.subjectName}</span>
                        <span>·</span>
                        <span>{ass.targetClass}</span>
                        <span>·</span>
                        <span>{ass.term} ({ass.session})</span>
                        <span>·</span>
                        <span>{ass.durationMinutes} mins</span>
                        <span>·</span>
                        <span>{ass.questionCount || 0} Qs ({ass.totalMarks} marks)</span>
                        <span>·</span>
                        <span>{ass.attemptCount || 0} attempt(s)</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <a
                        href={makeNavHref('builder', { assessmentId: String(ass.id) })}
                        onClick={(e) =>
                          handleLinkNav(e, 'builder', { assessmentId: String(ass.id) }, () =>
                            openAssessmentInBuilder(ass.id)
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700 flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit / Review
                      </a>

                      <a
                        href={makeNavHref('results', { assessmentId: String(ass.id) })}
                        onClick={(e) =>
                          handleLinkNav(e, 'results', { assessmentId: String(ass.id) }, () =>
                            setResultsAssessmentId(String(ass.id))
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700 flex items-center gap-1"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5 text-emerald-400" /> Results
                      </a>

                      {ass.status !== 'published' ? (
                        <button
                          type="button"
                          onClick={() => handleToggleAssessmentStatus(ass, 'published')}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white flex items-center gap-1 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" /> Approve &amp; Publish
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleToggleAssessmentStatus(ass, 'archived')}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-amber-300 border border-amber-500/30 flex items-center gap-1 cursor-pointer"
                        >
                          <Archive className="w-3.5 h-3.5" /> Archive
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: ASSESSMENT BUILDER, PDF/DOCX EXTRACTOR & VERIFICATION STUDIO */}
      {subTab === 'builder' && (
        <div className="space-y-6">
          {/* Metadata Form */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-sm font-semibold text-white">
                {editingAssessmentId ? `Editing Assessment #${editingAssessmentId}` : '1. Assessment Configuration'}
              </h2>
              {editingAssessmentId && (
                <button
                  type="button"
                  onClick={resetBuilder}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  + Start New Assessment
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs text-slate-400 mb-1">Assessment Title *</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. First Term Mathematics Revision Test"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1 flex items-center justify-between">
                  <span>Category *</span>
                  <button
                    type="button"
                    onClick={() => setShowCatModal(true)}
                    className="text-emerald-400 hover:underline text-[11px] cursor-pointer"
                  >
                    + New Category
                  </button>
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Subject *</label>
                <select
                  value={subjectId}
                  onChange={(e) => setSubjectId(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Class / Year Group *</label>
                <select
                  value={targetClass}
                  onChange={(e) => setTargetClass(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                >
                  <option value="All">All Classes</option>
                  {SCHOOL_CLASSES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Session</label>
                  <input
                    type="text"
                    value={session}
                    onChange={(e) => setSession(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Term</label>
                  <select
                    value={term}
                    onChange={(e) => setTerm(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                  >
                    <option value="First Term">First Term</option>
                    <option value="Second Term">Second Term</option>
                    <option value="Third Term">Third Term</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Duration (Minutes)</label>
                <input
                  type="number"
                  min={1}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Total Marks <span className="text-slate-500">(Sum of Qs: {totalDraftMarks})</span>
                </label>
                <input
                  type="number"
                  min={1}
                  value={totalMarks}
                  onChange={(e) => setTotalMarks(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Attempts Allowed</label>
                <input
                  type="number"
                  min={1}
                  value={maxAttempts}
                  onChange={(e) => setMaxAttempts(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Opening Date &amp; Time</label>
                <input
                  type="datetime-local"
                  value={opensAt}
                  onChange={(e) => setOpensAt(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Closing Date &amp; Time</label>
                <input
                  type="datetime-local"
                  value={closesAt}
                  onChange={(e) => setClosesAt(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Random Pool Subset <span className="text-slate-500">(e.g. 20 of {draftQuestions.length})</span>
                </label>
                <input
                  type="number"
                  min={1}
                  placeholder="All questions"
                  value={poolCount}
                  onChange={(e) => setPoolCount(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white tabular-nums"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs text-slate-400 mb-1">Assessment Instructions</label>
                <textarea
                  rows={2}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            {/* Toggles & Publishing Rules */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-800 text-xs">
              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={randomiseQuestions}
                  onChange={(e) => setRandomiseQuestions(e.target.checked)}
                />
                <span>Randomise Question Order</span>
              </label>

              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={randomiseOptions}
                  onChange={(e) => setRandomiseOptions(e.target.checked)}
                />
                <span>Randomise Answer Options</span>
              </label>

              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowStudentReview}
                  onChange={(e) => setAllowStudentReview(e.target.checked)}
                />
                <span>Allow Student Answer Review</span>
              </label>

              <div>
                <select
                  value={publishMode}
                  onChange={(e) => setPublishMode(e.target.value as 'immediate' | 'after_approval')}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
                >
                  <option value="immediate">Publish Results: Immediately</option>
                  <option value="after_approval">Publish Results: After Approval</option>
                </select>
              </div>
            </div>
          </div>

          {/* 3-Source Input Bar: PDF/DOCX Upload + Question Bank + Manual */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-white">2. Import or Author Questions</h2>
                <p className="text-xs text-slate-400">
                  Combine automatic PDF/DOCX extraction (with OCR &amp; equations), Question Bank snapshots, and manual entry.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer">
                  {extractingDoc ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
                  <span>{extractingDoc ? 'Extracting & OCR...' : 'Upload PDF / DOCX / Scan'}</span>
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt,image/png,image/jpeg,image/webp"
                    onChange={handleDocumentUpload}
                    disabled={extractingDoc}
                    className="hidden"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setShowBankPicker(true)}
                  className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <BookOpen className="w-4 h-4 text-amber-400" />
                  Pick from Question Bank
                </button>

                <button
                  type="button"
                  onClick={() => addManualQuestion('mcq')}
                  className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add Question
                </button>
              </div>
            </div>

            {extractedImagesPool.length > 0 && (
              <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg space-y-2">
                <span className="text-[11px] font-medium text-slate-400 block">
                  Extracted Document Diagrams ({extractedImagesPool.length}) — click a question&apos;s image picker or copy below
                </span>
                <div className="flex flex-wrap gap-2">
                  {extractedImagesPool.map((img, i) => (
                    <img
                      key={i}
                      src={img.dataUrl}
                      alt={img.name}
                      className="h-14 w-auto rounded border border-slate-700 bg-white p-0.5"
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Question Verification & Editing List */}
            {draftQuestions.length === 0 ? (
              <div className="border border-dashed border-slate-700 rounded-xl p-10 text-center text-xs text-slate-400">
                No questions yet. Upload a PDF/DOCX file above, pick from the Question Bank, or add questions manually.
              </div>
            ) : (
              <div className="space-y-4">
                {draftQuestions.map((q, idx) => (
                  <div
                    key={`dq_${idx}_${q.id || ''}`}
                    className={`rounded-xl border p-4 space-y-3 ${
                      q.needsReview
                        ? 'bg-amber-950/15 border-amber-500/40'
                        : 'bg-slate-950/60 border-slate-800'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-white tabular-nums">Question #{idx + 1}</span>
                        <select
                          value={q.questionType}
                          onChange={(e) => {
                            const newType = e.target.value as OnlineQuestionType;
                            const patch: Partial<AssessmentQuestionSnapshot> = { questionType: newType };
                            if (newType === 'true_false') {
                              patch.options = [
                                { key: 'True', text: 'True' },
                                { key: 'False', text: 'False' },
                              ];
                              patch.correctAnswer = 'True';
                            } else if (newType === 'mcq' && (!q.options || q.options.length === 0)) {
                              patch.options = [
                                { key: 'A', text: '' },
                                { key: 'B', text: '' },
                                { key: 'C', text: '' },
                                { key: 'D', text: '' },
                              ];
                              patch.correctAnswer = 'A';
                            }
                            updateDraftQuestion(idx, patch);
                          }}
                          className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200"
                        >
                          {Object.entries(QUESTION_TYPE_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>
                              {lbl}
                            </option>
                          ))}
                        </select>

                        <select
                          value={q.difficulty}
                          onChange={(e) => updateDraftQuestion(idx, { difficulty: e.target.value as DifficultyLevel })}
                          className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200"
                        >
                          <option value="Easy">Easy</option>
                          <option value="Medium">Medium</option>
                          <option value="Hard">Hard</option>
                        </select>

                        <input
                          type="text"
                          value={q.topic}
                          onChange={(e) => updateDraftQuestion(idx, { topic: e.target.value })}
                          placeholder="Topic"
                          className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200 w-32"
                        />

                        <div className="flex items-center gap-1 text-xs text-slate-400">
                          <span>Marks:</span>
                          <input
                            type="number"
                            min={0.5}
                            step={0.5}
                            value={q.marks}
                            onChange={(e) => updateDraftQuestion(idx, { marks: Number(e.target.value) || 1 })}
                            className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white w-16 tabular-nums"
                          />
                        </div>

                        {q.needsReview && (
                          <button
                            type="button"
                            onClick={() => updateDraftQuestion(idx, { needsReview: false, reviewNote: '' })}
                            className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                            title="Click to mark verified"
                          >
                            <AlertTriangle className="w-3 h-3" />
                            Needs Review ({q.extractionConfidence}) — Mark Verified
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveDraftQuestion(idx, -1)}
                          disabled={idx === 0}
                          className="p-1.5 rounded bg-slate-900 border border-slate-700 text-slate-400 hover:text-white disabled:opacity-40 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveDraftQuestion(idx, 1)}
                          disabled={idx === draftQuestions.length - 1}
                          className="p-1.5 rounded bg-slate-900 border border-slate-700 text-slate-400 hover:text-white disabled:opacity-40 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDraftQuestions((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 rounded bg-slate-900 border border-slate-700 text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {q.reviewNote && q.needsReview && (
                      <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded px-2.5 py-1.5">
                        Extraction Note: {q.reviewNote}
                      </div>
                    )}

                    {/* Quick Math Bar */}
                    <div className="flex items-center gap-1 flex-wrap text-[11px]">
                      <span className="text-slate-500 mr-1">Math symbols:</span>
                      {MATH_SYMBOLS.map((sym) => (
                        <button
                          key={sym}
                          type="button"
                          onClick={() => updateDraftQuestion(idx, { questionText: `${q.questionText}${sym}` })}
                          className="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 cursor-pointer"
                        >
                          {sym}
                        </button>
                      ))}
                    </div>

                    <textarea
                      rows={3}
                      value={q.questionText}
                      onChange={(e) => updateDraftQuestion(idx, { questionText: e.target.value })}
                      placeholder="Enter question text (supports equations and tables)..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                    />

                    {/* Diagram / Media Attachment */}
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="text-xs text-indigo-300 hover:underline flex items-center gap-1 cursor-pointer">
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>{q.mediaUrl ? 'Replace Diagram Image' : 'Attach Diagram / Table Image'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleQuestionImageUpload(idx, f);
                          }}
                        />
                      </label>
                      {q.mediaUrl && (
                        <div className="flex items-center gap-2">
                          <img src={q.mediaUrl} alt="Diagram" className="h-14 rounded border border-slate-700 bg-white" />
                          <button
                            type="button"
                            onClick={() => updateDraftQuestion(idx, { mediaUrl: null })}
                            className="text-xs text-rose-400 hover:underline cursor-pointer"
                          >
                            Remove Image
                          </button>
                        </div>
                      )}
                    </div>

                    {/* MCQ Options Editor */}
                    {q.questionType === 'mcq' && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {(q.options || []).map((opt, oIdx) => (
                          <div key={opt.key} className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => updateDraftQuestion(idx, { correctAnswer: opt.key })}
                              className={`w-7 h-7 rounded font-bold text-xs shrink-0 cursor-pointer border ${
                                q.correctAnswer?.toUpperCase() === opt.key.toUpperCase()
                                  ? 'bg-emerald-600 text-white border-emerald-500'
                                  : 'bg-slate-900 text-slate-400 border-slate-700'
                              }`}
                              title="Set as correct option"
                            >
                              {opt.key}
                            </button>
                            <input
                              type="text"
                              value={opt.text}
                              onChange={(e) => {
                                const updatedOpts = q.options.map((o, i) =>
                                  i === oIdx ? { ...o, text: e.target.value } : o
                                );
                                updateDraftQuestion(idx, { options: updatedOpts });
                              }}
                              placeholder={`Option ${opt.key}`}
                              className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    {/* True / False Answer Selector */}
                    {q.questionType === 'true_false' && (
                      <div className="flex items-center gap-3 text-xs">
                        <span className="text-slate-400">Correct Answer:</span>
                        {['True', 'False'].map((val) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => updateDraftQuestion(idx, { correctAnswer: val })}
                            className={`px-3 py-1 rounded border font-medium cursor-pointer ${
                              q.correctAnswer === val
                                ? 'bg-emerald-600 text-white border-emerald-500'
                                : 'bg-slate-900 text-slate-300 border-slate-700'
                            }`}
                          >
                            {val}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Fill-in-Blank & Short Answer Auto-Grade Config */}
                    {(q.questionType === 'fill_blank' || q.questionType === 'short_answer') && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">
                            Accepted Answers (comma-separated; leave blank for manual grading)
                          </label>
                          <input
                            type="text"
                            value={(q.acceptedAnswers && q.acceptedAnswers.length > 0
                              ? q.acceptedAnswers
                              : q.correctAnswer
                              ? [q.correctAnswer]
                              : []
                            ).join(', ')}
                            onChange={(e) => {
                              const arr = e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean);
                              updateDraftQuestion(idx, {
                                acceptedAnswers: arr,
                                correctAnswer: arr[0] || '',
                              });
                            }}
                            placeholder="e.g. photosynthesis, Photosynthesis"
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                          />
                        </div>
                        <div className="flex items-end pb-1.5">
                          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={q.caseSensitive}
                              onChange={(e) => updateDraftQuestion(idx, { caseSensitive: e.target.checked })}
                            />
                            Case-sensitive auto-grading
                          </label>
                        </div>
                      </div>
                    )}

                    {/* Explanation / Marking Guide */}
                    <input
                      type="text"
                      value={q.explanation || ''}
                      onChange={(e) => updateDraftQuestion(idx, { explanation: e.target.value })}
                      placeholder={
                        q.questionType === 'essay'
                          ? 'Marking guide / rubric points for teacher grading...'
                          : 'Explanation shown during student review...'
                      }
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-300"
                    />
                  </div>
                ))}
              </div>
            )}

            {/* Save / Preview / Approve Footer */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-slate-800">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveToQuestionBank}
                  onChange={(e) => setSaveToQuestionBank(e.target.checked)}
                />
                <span>Save newly created/extracted questions to Centralised Question Bank</span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowPreviewModal(true)}
                  disabled={draftQuestions.length === 0}
                  className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <Eye className="w-3.5 h-3.5" /> Preview Complete Assessment
                </button>

                <button
                  type="button"
                  onClick={() => handleSaveAssessment(false)}
                  disabled={savingAssessment}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white border border-slate-600 flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingAssessment ? 'Saving...' : 'Save as Draft'}
                </button>

                <button
                  type="button"
                  onClick={() => handleSaveAssessment(true)}
                  disabled={savingAssessment}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Approve &amp; Publish Assessment
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: CENTRALISED QUESTION BANK */}
      {subTab === 'bank' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={bankKeyword}
                  onChange={(e) => setBankKeyword(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadBankQuestions()}
                  placeholder="Search keywords..."
                  className="bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white w-48"
                />
              </div>

              <select
                value={bankSubFilter}
                onChange={(e) => setBankSubFilter(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="all">All Subjects</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <select
                value={bankClsFilter}
                onChange={(e) => setBankClsFilter(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="all">All Classes</option>
                {SCHOOL_CLASSES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={bankTypeFilter}
                onChange={(e) => setBankTypeFilter(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="all">All Types</option>
                {Object.entries(QUESTION_TYPE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>

              <select
                value={bankDiffFilter}
                onChange={(e) => setBankDiffFilter(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="all">All Difficulties</option>
                <option value="Easy">Easy</option>
                <option value="Medium">Medium</option>
                <option value="Hard">Hard</option>
              </select>

              <input
                type="text"
                value={bankTopicFilter}
                onChange={(e) => setBankTopicFilter(e.target.value)}
                placeholder="Topic..."
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white w-28"
              />

              <button
                type="button"
                onClick={loadBankQuestions}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white border border-slate-700 cursor-pointer"
              >
                Apply
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                setEditingBankItem({
                  subjectId: subjects[0]?.id || 1,
                  classLevel: 'JSS 1',
                  topic: 'General',
                  difficulty: 'Medium',
                  questionType: 'mcq',
                  marks: 1,
                  questionText: '',
                  options: [
                    { key: 'A', text: '' },
                    { key: 'B', text: '' },
                    { key: 'C', text: '' },
                    { key: 'D', text: '' },
                  ],
                  correctAnswer: 'A',
                  acceptedAnswers: [],
                  caseSensitive: false,
                  explanation: '',
                })
              }
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Add Reusable Question
            </button>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl divide-y divide-slate-800">
            {bankQuestions.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400">
                No questions found in the Question Bank matching these filters.
              </div>
            ) : (
              bankQuestions.map((bq) => (
                <div key={bq.id} className="p-4 flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-1.5 flex-1">
                    <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2">
                      <span className="text-emerald-400 font-medium">{bq.subjectName}</span>
                      <span>·</span>
                      <span>{bq.classLevel}</span>
                      <span>·</span>
                      <span>{bq.topic}</span>
                      <span>·</span>
                      <span>{QUESTION_TYPE_LABELS[bq.questionType]}</span>
                      <span>·</span>
                      <span>{bq.difficulty}</span>
                      <span>·</span>
                      <span className="tabular-nums">{bq.marks} mark(s)</span>
                    </div>
                    <p className="text-sm text-white whitespace-pre-wrap">{bq.questionText}</p>
                    {bq.mediaUrl && (
                      <img src={bq.mediaUrl} alt="Question diagram" className="h-20 rounded border border-slate-700 bg-white" />
                    )}
                    {bq.options && bq.options.length > 0 && (
                      <div className="flex flex-wrap gap-3 text-xs text-slate-300 pt-1">
                        {bq.options.map((o) => (
                          <span
                            key={o.key}
                            className={
                              bq.correctAnswer?.toUpperCase() === o.key.toUpperCase()
                                ? 'text-emerald-400 font-semibold'
                                : ''
                            }
                          >
                            {o.key}. {o.text}
                          </span>
                        ))}
                      </div>
                    )}
                    {bq.correctAnswer && bq.questionType !== 'mcq' && (
                      <div className="text-xs text-emerald-400">Answer: {bq.correctAnswer}</div>
                    )}
                    <div className="text-[11px] text-slate-500">
                      Added by {bq.createdByName || 'Staff'} on {new Date(bq.createdAt).toLocaleDateString()}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingBankItem(bq)}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700 cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteBankItem(bq.id)}
                      className="p-1.5 rounded bg-slate-800 hover:bg-rose-500/20 text-rose-400 border border-slate-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: ADMINISTRATOR RESULTS MANAGEMENT & MANUAL GRADING */}
      {subTab === 'results' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 print:hidden">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={resultsSearch}
                onChange={(e) => setResultsSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadResults()}
                placeholder="Search student name or ID..."
                className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white w-48"
              />
              <select
                value={resultsAssessmentId}
                onChange={(e) => setResultsAssessmentId(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 max-w-xs"
              >
                <option value="all">All Assessments</option>
                {assessments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title} ({a.targetClass})
                  </option>
                ))}
              </select>
              <select
                value={resultsCatId}
                onChange={(e) => setResultsCatId(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={resultsClass}
                onChange={(e) => setResultsClass(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="all">All Classes</option>
                {SCHOOL_CLASSES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={loadResults}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white border border-slate-700 cursor-pointer"
              >
                Refresh
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exportResultsToExcel}
                className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export Excel
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print / PDF
              </button>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-medium">Student</th>
                  <th className="py-3 px-4 font-medium">Assessment &amp; Subject</th>
                  <th className="py-3 px-4 font-medium">Score</th>
                  <th className="py-3 px-4 font-medium">%</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Submitted</th>
                  <th className="py-3 px-4 font-medium text-right print:hidden">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-200">
                {attemptsList.map((att) => (
                  <tr key={att.id} className="hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <a
                        href={`/?tab=student-profile&student=${encodeURIComponent(att.studentNumber || String(att.studentId))}`}
                        className="font-medium text-white hover:text-emerald-400 block"
                      >
                        {att.studentName}
                      </a>
                      <span className="text-[11px] text-slate-400 font-mono">
                        {att.studentNumber} · {att.studentClass}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-100">{att.assessmentTitle}</div>
                      <div className="text-[11px] text-slate-400">
                        {att.subjectName} · {att.categoryName} · Attempt #{att.attemptNumber}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold">
                      {att.totalMarksObtained} / {att.totalAvailableMarks}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-emerald-400 font-semibold">
                      {att.percentage}%
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] border ${
                          att.status === 'pending_grading'
                            ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                            : att.isPublishedToStudent
                            ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                            : 'bg-slate-800 text-slate-300 border-slate-700'
                        }`}
                      >
                        {att.status === 'pending_grading'
                          ? 'Pending Grading'
                          : att.isPublishedToStudent
                          ? 'Published'
                          : 'Graded (Withheld)'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-400 tabular-nums">
                      {att.submittedAt ? new Date(att.submittedAt).toLocaleString() : 'In Progress'}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 print:hidden">
                      <button
                        type="button"
                        onClick={() => openGradingModal(att.id)}
                        className="px-2.5 py-1 rounded bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/40 text-xs cursor-pointer"
                      >
                        {att.status === 'pending_grading' ? 'Grade Subjective' : 'Inspect / Feedback'}
                      </button>
                      <button
                        type="button"
                        onClick={() => togglePublishAttempt(att)}
                        className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs cursor-pointer"
                      >
                        {att.isPublishedToStudent ? 'Withhold' : 'Publish'}
                      </button>
                    </td>
                  </tr>
                ))}

                {notStartedList.map((ns) => (
                  <tr key={`ns_${ns.studentId}`} className="bg-slate-950/40 text-slate-400">
                    <td className="py-2.5 px-4">
                      <a
                        href={`/?tab=student-profile&student=${encodeURIComponent(ns.studentNumber)}`}
                        className="text-slate-300 hover:text-emerald-400"
                      >
                        {ns.studentName}
                      </a>
                      <div className="text-[11px] font-mono">
                        {ns.studentNumber} · {ns.currentClass}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-500">Selected Assessment</td>
                    <td className="py-2.5 px-4 font-mono">—</td>
                    <td className="py-2.5 px-4 font-mono">—</td>
                    <td className="py-2.5 px-4">
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700 text-[11px]">
                        Not Started
                      </span>
                    </td>
                    <td className="py-2.5 px-4">—</td>
                    <td className="py-2.5 px-4 print:hidden" />
                  </tr>
                ))}

                {attemptsList.length === 0 && notStartedList.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      No student attempts recorded for these filters yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: ADMIN & TEACHER PERFORMANCE ANALYTICS */}
      {subTab === 'analytics' && (
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 print:hidden">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={analyticsFilterClass}
                onChange={(e) => setAnalyticsFilterClass(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="all">All Classes</option>
                {SCHOOL_CLASSES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={analyticsFilterSub}
                onChange={(e) => setAnalyticsFilterSub(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="all">All Subjects</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <select
                value={analyticsFilterCat}
                onChange={(e) => setAnalyticsFilterCat(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={analyticsFilterAss}
                onChange={(e) => setAnalyticsFilterAss(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 max-w-xs"
              >
                <option value="all">All Assessments</option>
                {assessments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exportAnalyticsToExcel}
                className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export Excel
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print / PDF
              </button>
            </div>
          </div>

          {/* KPI Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
            {[
              { label: 'Class Average', val: `${analyticsData?.classSummary?.classAverage ?? 0}%`, tone: 'text-emerald-400' },
              { label: 'Highest Score', val: `${analyticsData?.classSummary?.highestScore ?? 0}%`, tone: 'text-white' },
              { label: 'Lowest Score', val: `${analyticsData?.classSummary?.lowestScore ?? 0}%`, tone: 'text-amber-300' },
              { label: 'Completion Rate', val: `${analyticsData?.classSummary?.completionRate ?? 0}%`, tone: 'text-indigo-300' },
              { label: 'Not Submitted', val: `${analyticsData?.classSummary?.notSubmittedCount ?? 0}`, tone: 'text-rose-300' },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                <span className="text-xs text-slate-400 block">{kpi.label}</span>
                <span className={`text-2xl font-bold font-mono tabular-nums mt-1 block ${kpi.tone}`}>
                  {kpi.val}
                </span>
              </div>
            ))}
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-4">Subject Performance (Average %)</h3>
              <div className="h-64">
                {analyticsData?.subjectPerformance?.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analyticsData.subjectPerformance}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="subject" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }}
                      />
                      <Bar dataKey="averagePercentage" name="Average %" fill="#10b981" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-500">
                    No graded submission data yet.
                  </div>
                )}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-white mb-4">Performance by Class &amp; Category</h3>
              <div className="h-64">
                {analyticsData?.classComparison?.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analyticsData.classComparison}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="className" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }}
                      />
                      <Bar dataKey="averagePercentage" name="Class Avg %" fill="#6366f1" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-500">
                    No class comparison data yet.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Question-Level Analysis & Teaching Gaps */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">
                Question Item Analysis (Lowest Success Rate First)
              </h3>
              <span className="text-xs text-slate-400">Items &lt; 50% success flagged as teaching gaps</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-4">Question &amp; Topic</th>
                    <th className="py-2.5 px-4">Assessment</th>
                    <th className="py-2.5 px-4">Attempts</th>
                    <th className="py-2.5 px-4">Missed</th>
                    <th className="py-2.5 px-4">Success Rate</th>
                    <th className="py-2.5 px-4">Diagnostic</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-slate-200">
                  {(analyticsData?.questionAnalysis || []).map((qa: any) => (
                    <tr key={qa.questionSnapshotId}>
                      <td className="py-2.5 px-4 max-w-md">
                        <div className="text-white line-clamp-2">{qa.questionText}</div>
                        <div className="text-[11px] text-slate-400">
                          {qa.topic} · {QUESTION_TYPE_LABELS[qa.questionType as OnlineQuestionType] || qa.questionType}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-300">{qa.assessmentTitle}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums">{qa.attempts}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-rose-300">{qa.missedCount}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums font-semibold">{qa.successRate}%</td>
                      <td className="py-2.5 px-4">
                        {qa.learningGapFlag ? (
                          <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5" /> Teaching Gap
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Mastered
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {(!analyticsData?.questionAnalysis || analyticsData.questionAnalysis.length === 0) && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        No question-level response statistics recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CATEGORY MANAGER */}
      {showCatModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white">Assessment Categories</h3>
              <button
                onClick={() => {
                  setShowCatModal(false);
                  setEditingCat(null);
                  setCatModalError(null);
                }}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {catModalError && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/40 text-xs text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{catModalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveCategory} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                required
                value={newCatName}
                onChange={(e) => {
                  setNewCatName(e.target.value);
                  if (catModalError) setCatModalError(null);
                }}
                placeholder="Category name (e.g. Midterm Revision)"
                className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
              />
              <button
                type="submit"
                disabled={savingCat || !newCatName.trim()}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-medium text-white cursor-pointer flex items-center justify-center gap-1.5"
              >
                {savingCat && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {editingCat ? 'Update' : savingCat ? 'Adding...' : 'Add'}
              </button>
            </form>

            <div className="divide-y divide-slate-800 max-h-72 overflow-y-auto">
              {categories.map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="text-white font-medium">{c.name}</div>
                    <div className="text-[11px] text-slate-400">{c.assessmentCount || 0} linked assessment(s)</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCat(c);
                        setNewCatName(c.name);
                        setNewCatDesc(c.description || '');
                      }}
                      className="text-slate-300 hover:text-white cursor-pointer"
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCategory(c)}
                      className="text-rose-400 hover:text-rose-300 cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: QUESTION BANK PICKER FOR BUILDER */}
      {showBankPicker && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-3xl w-full p-5 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white">Select Questions from Question Bank</h3>
                <p className="text-[11px] text-slate-400">
                  Selected items create independent snapshots on this assessment; future bank edits never alter past assessments.
                </p>
              </div>
              <button onClick={() => setShowBankPicker(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={bankKeyword}
                onChange={(e) => setBankKeyword(e.target.value)}
                placeholder="Search question text..."
                className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
              />
              <button
                type="button"
                onClick={loadBankQuestions}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-white border border-slate-700 cursor-pointer"
              >
                Search
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-800">
              {bankQuestions.map((bq) => {
                const checked = selectedBankIds.has(bq.id);
                return (
                  <label
                    key={bq.id}
                    className="py-3 flex items-start gap-3 cursor-pointer hover:bg-slate-800/40 px-2 rounded"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        const next = new Set(selectedBankIds);
                        if (next.has(bq.id)) next.delete(bq.id);
                        else next.add(bq.id);
                        setSelectedBankIds(next);
                      }}
                      className="mt-1"
                    />
                    <div className="text-xs space-y-1">
                      <div className="text-slate-400">
                        {bq.subjectName} · {bq.classLevel} · {bq.topic} · {QUESTION_TYPE_LABELS[bq.questionType]} · {bq.marks}m
                      </div>
                      <div className="text-white">{bq.questionText}</div>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-800">
              <span className="text-xs text-slate-400">{selectedBankIds.size} selected</span>
              <button
                type="button"
                disabled={selectedBankIds.size === 0}
                onClick={importSelectedFromBank}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer"
              >
                Import Selected Snapshots
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ASSESSMENT PREVIEW */}
      {showPreviewModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-3xl w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <span className="text-[11px] uppercase font-bold text-emerald-400">Administrator Assessment Preview</span>
                <h3 className="text-base font-bold text-white">{title || 'Untitled Assessment'}</h3>
                <p className="text-xs text-slate-400">
                  {targetClass} · {durationMinutes} mins · {draftQuestions.length} Questions · {totalMarks} Total Marks
                </p>
              </div>
              <button onClick={() => setShowPreviewModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {instructions && (
              <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-300">
                <strong>Instructions:</strong> {instructions}
              </div>
            )}

            <div className="space-y-4">
              {draftQuestions.map((q, idx) => (
                <div key={idx} className="p-4 bg-slate-950/70 border border-slate-800 rounded-lg space-y-2">
                  <div className="flex justify-between text-xs text-slate-400">
                    <span>Question {idx + 1} ({QUESTION_TYPE_LABELS[q.questionType]})</span>
                    <span className="font-mono">{q.marks} mark(s)</span>
                  </div>
                  <p className="text-sm text-white whitespace-pre-wrap">{q.questionText}</p>
                  {q.mediaUrl && <img src={q.mediaUrl} alt="Diagram" className="max-h-40 rounded bg-white p-1" />}
                  {q.options && q.options.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      {q.options.map((o) => (
                        <div key={o.key} className="p-2 rounded border border-slate-800 bg-slate-900 text-xs text-slate-200">
                          <strong className="text-emerald-400 mr-1.5">{o.key}.</strong>
                          {o.text}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: BANK ITEM EDITOR */}
      {editingBankItem && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveBankItem}
            className="bg-slate-900 border border-slate-700 rounded-xl max-w-xl w-full p-5 space-y-3 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-bold text-white">
                {editingBankItem.id ? 'Edit Question Bank Item' : 'New Reusable Question'}
              </h3>
              <button type="button" onClick={() => setEditingBankItem(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <select
                value={editingBankItem.subjectId}
                onChange={(e) => setEditingBankItem({ ...editingBankItem, subjectId: Number(e.target.value) })}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <select
                value={editingBankItem.classLevel}
                onChange={(e) => setEditingBankItem({ ...editingBankItem, classLevel: e.target.value })}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
              >
                <option value="All">All Classes</option>
                {SCHOOL_CLASSES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                value={editingBankItem.questionType}
                onChange={(e) => setEditingBankItem({ ...editingBankItem, questionType: e.target.value as OnlineQuestionType })}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
              >
                {Object.entries(QUESTION_TYPE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{lbl}</option>
                ))}
              </select>
              <select
                value={editingBankItem.difficulty}
                onChange={(e) => setEditingBankItem({ ...editingBankItem, difficulty: e.target.value as DifficultyLevel })}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
              >
                <option value="Easy">Easy</option>
                <option value="Medium">Medium</option>
                <option value="Hard">Hard</option>
              </select>
              <input
                type="text"
                placeholder="Topic"
                value={editingBankItem.topic || ''}
                onChange={(e) => setEditingBankItem({ ...editingBankItem, topic: e.target.value })}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
              />
              <input
                type="number"
                min={0.5}
                step={0.5}
                placeholder="Marks"
                value={editingBankItem.marks || 1}
                onChange={(e) => setEditingBankItem({ ...editingBankItem, marks: Number(e.target.value) })}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
              />
            </div>

            <textarea
              required
              rows={3}
              placeholder="Question text..."
              value={editingBankItem.questionText || ''}
              onChange={(e) => setEditingBankItem({ ...editingBankItem, questionText: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
            />

            {editingBankItem.questionType === 'mcq' && (
              <div className="grid grid-cols-2 gap-2">
                {(editingBankItem.options || []).map((o, idx) => (
                  <input
                    key={o.key}
                    type="text"
                    placeholder={`Option ${o.key}`}
                    value={o.text}
                    onChange={(e) => {
                      const next = [...(editingBankItem.options || [])];
                      next[idx] = { ...o, text: e.target.value };
                      setEditingBankItem({ ...editingBankItem, options: next });
                    }}
                    className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  />
                ))}
              </div>
            )}

            <input
              type="text"
              placeholder="Correct Answer (e.g. A, True, or exact phrase)"
              value={editingBankItem.correctAnswer || ''}
              onChange={(e) => setEditingBankItem({ ...editingBankItem, correctAnswer: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
            />

            <input
              type="text"
              placeholder="Explanation / Marking Guide"
              value={editingBankItem.explanation || ''}
              onChange={(e) => setEditingBankItem({ ...editingBankItem, explanation: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
            />

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingBankItem(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
              >
                Save to Question Bank
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: ATTEMPT BREAKDOWN & SUBJECTIVE GRADING */}
      {gradingModalAttempt && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-3xl w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  {gradingModalAttempt.student?.name} ({gradingModalAttempt.student?.studentId})
                </h3>
                <p className="text-xs text-slate-400">
                  {gradingModalAttempt.assessment?.title} · {gradingModalAttempt.attempt?.totalMarksObtained} /{' '}
                  {gradingModalAttempt.attempt?.totalAvailableMarks} marks ({gradingModalAttempt.attempt?.percentage}%)
                </p>
              </div>
              <button onClick={() => setGradingModalAttempt(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              {gradingItems.map((it, idx) => (
                <div key={it.questionSnapshotId} className="p-3.5 bg-slate-950 border border-slate-800 rounded-lg space-y-2 text-xs">
                  <div className="flex justify-between text-slate-400">
                    <span>
                      Q{it.displayNumber} · {QUESTION_TYPE_LABELS[it.questionType as OnlineQuestionType] || it.questionType}
                    </span>
                    <span className="font-mono">Max: {it.marks} marks</span>
                  </div>
                  <p className="text-white text-sm">{it.questionText}</p>
                  <div className="p-2 rounded bg-slate-900 border border-slate-800">
                    <span className="text-slate-400">Student Answer: </span>
                    <span className="text-slate-100 whitespace-pre-wrap">{it.studentAnswer || '(No response)'}</span>
                  </div>
                  {it.correctAnswer && (
                    <div className="text-emerald-400">Expected Answer: {it.correctAnswer}</div>
                  )}
                  {it.explanation && (
                    <div className="text-slate-400">Marking Guide: {it.explanation}</div>
                  )}
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-400">Marks Awarded:</span>
                      <input
                        type="number"
                        min={0}
                        max={it.marks}
                        step={0.5}
                        disabled={it.autoGraded}
                        value={it.marksAwarded}
                        onChange={(e) => {
                          const next = [...gradingItems];
                          next[idx] = { ...it, marksAwarded: Number(e.target.value) };
                          setGradingItems(next);
                        }}
                        className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white w-20 tabular-nums disabled:opacity-60"
                      />
                    </div>
                    <input
                      type="text"
                      placeholder="Question comment (optional)"
                      value={it.teacherComment || ''}
                      onChange={(e) => {
                        const next = [...gradingItems];
                        next[idx] = { ...it, teacherComment: e.target.value };
                        setGradingItems(next);
                      }}
                      className="flex-1 bg-slate-900 border border-slate-700 rounded px-2.5 py-1 text-xs text-white"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Overall Teacher Feedback</label>
              <textarea
                rows={2}
                value={gradingFeedback}
                onChange={(e) => setGradingFeedback(e.target.value)}
                placeholder="Write constructive feedback for the student..."
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={savingGrades}
                onClick={() => submitManualGrades(false)}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white border border-slate-700 cursor-pointer"
              >
                Save Grades (Keep Private)
              </button>
              <button
                type="button"
                disabled={savingGrades}
                onClick={() => submitManualGrades(true)}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
              >
                {savingGrades ? 'Saving...' : 'Save Grades & Publish to Student'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
