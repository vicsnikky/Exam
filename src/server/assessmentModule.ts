import express, { Router } from 'express';
import multer from 'multer';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import crypto from 'crypto';
import { db, pool } from '../db/index.ts';
import { ensureTablesExist } from '../db/init.ts';
import {
  assessmentCategories,
  questionBankItems,
  uploadedAssessmentDocs,
  onlineAssessments,
  assessmentQuestionSnapshots,
  onlineAssessmentAttempts,
  onlineAssessmentResponses,
  students,
  subjects,
  auditLogs,
} from '../db/schema.ts';
import { eq, and, desc, asc, inArray, sql } from 'drizzle-orm';
import { authenticate, AuthRequest } from '../middleware/auth.ts';
import { getGeminiClient } from '../lib/gemini.ts';
import { supabase } from '../supabaseConfig.ts';

function extractDbErrorMessage(err: any, fallback: string): string {
  const causeMsg = err?.cause?.message || err?.originalError?.message;
  if (causeMsg) return String(causeMsg);
  const msg = err?.message;
  if (msg && !String(msg).startsWith('Failed query:')) return String(msg);
  return fallback;
}

function isMissingTableError(err: any): boolean {
  const code = err?.code || err?.cause?.code;
  const msg = String(err?.cause?.message || err?.message || '');
  return code === '42P01' || msg.includes('does not exist');
}

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB max
});

// ====================================================
// ROLE & CLASS NORMALIZATION HELPERS
// ====================================================
function isStaffOrAdmin(appUser: any): boolean {
  if (!appUser) return false;
  const r = String(appUser.role || '').toLowerCase();
  return ['super_admin', 'director', 'principal', 'admin', 'teacher'].includes(r);
}

function isAdminExec(appUser: any): boolean {
  if (!appUser) return false;
  const r = String(appUser.role || '').toLowerCase();
  return ['super_admin', 'director', 'principal', 'admin'].includes(r);
}

function isStudentRole(appUser: any): boolean {
  if (!appUser) return false;
  return String(appUser.role || '').toLowerCase() === 'student';
}

function normalizeClassToken(c?: string | null): string {
  if (!c) return '';
  return String(c)
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/SSS/g, 'SS')
    .replace(/JSSS/g, 'JSS')
    .replace(/PRIMARY/g, 'PRI')
    .replace(/BASIC/g, 'PRI');
}

function matchesClass(studentClass?: string | null, targetClass?: string | null): boolean {
  const t = String(targetClass || '').trim().toUpperCase();
  if (!t || t === 'ALL' || t === 'ALL CLASSES' || t === 'GENERAL') return true;
  if (!studentClass) return false;
  const normS = normalizeClassToken(studentClass);
  const normT = normalizeClassToken(targetClass);
  if (normS === normT) return true;
  // Support comma-separated target classes e.g. "SS 1, SS 2"
  return t.split(',').some((part) => normalizeClassToken(part) === normS);
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `cat-${Date.now()}`;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

async function resolveStudentForRequest(req: AuthRequest) {
  const appUser = req.appUser;
  if (!appUser) return null;

  if (appUser.studentProfile?.id) {
    const rows = await db
      .select()
      .from(students)
      .where(eq(students.id, Number(appUser.studentProfile.id)))
      .limit(1);
    if (rows.length > 0) return rows[0];
  }
  if (appUser.studentId) {
    const rows = await db
      .select()
      .from(students)
      .where(eq(students.studentId, String(appUser.studentId).toUpperCase().trim()))
      .limit(1);
    if (rows.length > 0) return rows[0];
  }
  if (appUser.uid) {
    const rows = await db
      .select()
      .from(students)
      .where(eq(students.studentId, String(appUser.uid).toUpperCase().trim()))
      .limit(1);
    if (rows.length > 0) return rows[0];
  }
  if (!isNaN(Number(appUser.id)) && isStudentRole(appUser)) {
    const rows = await db
      .select()
      .from(students)
      .where(eq(students.id, Number(appUser.id)))
      .limit(1);
    if (rows.length > 0) return rows[0];
  }
  return null;
}

async function resolveValidSubjectId(subjectIdInput: any, subjectNameFallback?: string): Promise<number | null> {
  const num = Number(subjectIdInput);
  if (!isNaN(num) && num > 0) {
    const found = await db.select({ id: subjects.id }).from(subjects).where(eq(subjects.id, num)).limit(1);
    if (found.length > 0) return found[0].id;
  }
  // Fallback if client passed stale baseline stub ID (e.g. ICT id=7 -> DB ICT id=48)
  if (subjectNameFallback && String(subjectNameFallback).trim()) {
    const allSubs = await db.select({ id: subjects.id, name: subjects.name, code: subjects.code }).from(subjects);
    const target = String(subjectNameFallback).trim().toLowerCase();
    const matched = allSubs.find(
      (s) => s.name.trim().toLowerCase() === target || s.code.trim().toLowerCase() === target
    );
    if (matched) return matched.id;
  }
  if (num === 7) {
    const allSubs = await db.select({ id: subjects.id, code: subjects.code }).from(subjects);
    const ict = allSubs.find((s) => s.code.toUpperCase() === 'ICT');
    if (ict) return ict.id;
  }
  return null;
}

async function resolveValidCategoryId(categoryIdInput: any): Promise<number | null> {
  const num = Number(categoryIdInput);
  if (!isNaN(num) && num > 0) {
    const found = await db
      .select({ id: assessmentCategories.id })
      .from(assessmentCategories)
      .where(eq(assessmentCategories.id, num))
      .limit(1);
    if (found.length > 0) return found[0].id;
  }
  return null;
}

// ====================================================
// DETERMINISTIC HEURISTIC PARSER FALLBACK (for DOCX/TXT)
// ====================================================
function heuristicExtractQuestions(text: string, extractedImages: Array<{ name: string; dataUrl: string }>) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items: any[] = [];
  let current: any = null;
  let answerKeyMap: Record<number, string> = {};

  // Check if there is an Answer Key section at the bottom
  const fullJoined = lines.join('\n');
  const ansSectionMatch = fullJoined.match(/(?:ANSWER\s*KEY|ANSWERS|MARKING\s*GUIDE)[\s:]*\n([\s\S]+)$/i);
  if (ansSectionMatch) {
    const ansLines = ansSectionMatch[1].split(/[\n,;]+/);
    for (const al of ansLines) {
      const m = al.trim().match(/^(\d+)[\.\):]?\s*([A-Ea-e]|True|False|.+)$/i);
      if (m) {
        answerKeyMap[Number(m[1])] = m[2].trim();
      }
    }
  }

  const flushCurrent = () => {
    if (!current) return;
    const opts = current.options || [];
    let qType: 'mcq' | 'true_false' | 'fill_blank' | 'short_answer' | 'essay' = 'short_answer';
    if (opts.length >= 2) {
      const lowerOpts = opts.map((o: any) => o.text.toLowerCase());
      if (opts.length === 2 && lowerOpts.includes('true') && lowerOpts.includes('false')) {
        qType = 'true_false';
      } else {
        qType = 'mcq';
      }
    } else if (/_{3,}|\[\s*\]|\(\s*blank\s*\)/i.test(current.questionText)) {
      qType = 'fill_blank';
    } else if (
      /explain|discuss|essay|describe\s+in\s+detail|write\s+an\s+essay|compare\s+and\s+contrast|derive/i.test(
        current.questionText
      ) ||
      Number(current.marks || 1) >= 5
    ) {
      qType = 'essay';
    }

    const qNum = current.num || items.length + 1;
    const keyAns = current.correctAnswer || answerKeyMap[qNum] || '';
    const needsReview =
      !current.questionText ||
      current.questionText.length < 6 ||
      (qType === 'mcq' && (!keyAns || opts.length < 3));

    items.push({
      orderIndex: items.length,
      questionType: qType,
      topic: 'Extracted Topic',
      difficulty: 'Medium',
      marks: Number(current.marks || (qType === 'essay' ? 10 : qType === 'short_answer' ? 2 : 1)),
      questionText: current.questionText.trim(),
      options: qType === 'true_false' && opts.length === 0
        ? [
            { key: 'True', text: 'True' },
            { key: 'False', text: 'False' },
          ]
        : opts,
      correctAnswer: keyAns,
      acceptedAnswers: keyAns && (qType === 'fill_blank' || qType === 'short_answer') ? [keyAns] : [],
      caseSensitive: false,
      explanation: current.explanation || '',
      mediaUrl: extractedImages[items.length]?.dataUrl || null,
      needsReview,
      extractionConfidence: needsReview ? 'low' : keyAns ? 'high' : 'medium',
      reviewNote: needsReview
        ? qType === 'mcq' && !keyAns
          ? 'Verify correct answer option and options count.'
          : 'Please verify extracted question formatting.'
        : '',
    });
    current = null;
  };

  for (const line of lines) {
    if (/^(ANSWER\s*KEY|ANSWERS|MARKING\s*GUIDE)\b/i.test(line)) break;

    const qStart = line.match(/^(?:Q(?:uestion)?\s*)?(\d{1,3})[\.\)]\s+(.+)$/i);
    if (qStart) {
      flushCurrent();
      let qBody = qStart[2].trim();
      let marks = 1;
      const markMatch = qBody.match(/\((\d+)\s*(?:marks?|mks?|pts?)\)\s*$/i);
      if (markMatch) {
        marks = Number(markMatch[1]) || 1;
        qBody = qBody.replace(markMatch[0], '').trim();
      }
      current = {
        num: Number(qStart[1]),
        questionText: qBody,
        options: [],
        correctAnswer: '',
        marks,
        explanation: '',
      };
      continue;
    }

    if (current) {
      const optMatch = line.match(/^\(?([A-Ea-e])\)?[\.\)]\s+(.+)$/);
      if (optMatch) {
        current.options.push({
          key: optMatch[1].toUpperCase(),
          text: optMatch[2].trim(),
        });
        continue;
      }
      const ansInline = line.match(/^(?:Ans(?:wer)?|Key|Correct)\s*[:\-]\s*(.+)$/i);
      if (ansInline) {
        current.correctAnswer = ansInline[1].trim();
        continue;
      }
      if (/^(True\s*\/\s*False|True\s+or\s+False)$/i.test(line)) {
        current.options = [
          { key: 'True', text: 'True' },
          { key: 'False', text: 'False' },
        ];
        continue;
      }
      current.questionText += `\n${line}`;
    }
  }
  flushCurrent();

  return items;
}

// ====================================================
// 1. CATEGORIES MANAGEMENT (WITH DELETE SAFEGUARD & AUTO-HEAL)
// ====================================================
async function fetchCategoriesSingleQuery() {
  const res = await pool.query(`
    SELECT
      ac.id,
      ac.name,
      ac.slug,
      ac.description,
      ac.is_default AS "isDefault",
      ac.school_id AS "schoolId",
      ac.created_by AS "createdBy",
      ac.created_at AS "createdAt",
      COUNT(oa.id)::int AS "assessmentCount"
    FROM assessment_categories ac
    LEFT JOIN online_assessments oa ON oa.category_id = ac.id
    GROUP BY ac.id
    ORDER BY ac.id ASC
  `);
  return res.rows;
}

router.get('/categories', authenticate, async (_req: AuthRequest, res) => {
  try {
    let rows: any[] = [];
    try {
      rows = await fetchCategoriesSingleQuery();
      if (rows.length === 0) {
        await ensureTablesExist(pool);
        rows = await fetchCategoriesSingleQuery();
      }
    } catch (firstErr: any) {
      if (isMissingTableError(firstErr)) {
        await ensureTablesExist(pool);
        rows = await fetchCategoriesSingleQuery();
      } else {
        // HTTPS REST fallback if Postgres TCP connection terminated unexpectedly
        const { data: supaCats, error: supaErr } = await supabase
          .from('assessment_categories')
          .select('id, name, slug, description, is_default, school_id, created_by, created_at')
          .order('id', { ascending: true });
        if (!supaErr && Array.isArray(supaCats)) {
          rows = supaCats.map((c: any) => ({
            id: c.id,
            name: c.name,
            slug: c.slug,
            description: c.description,
            isDefault: Boolean(c.is_default),
            schoolId: c.school_id,
            createdBy: c.created_by,
            createdAt: c.created_at,
            assessmentCount: 0,
          }));
        } else {
          throw firstErr;
        }
      }
    }
    return res.json({ categories: rows });
  } catch (error: any) {
    console.error('GET /categories failed:', error);
    return res.status(500).json({ error: extractDbErrorMessage(error, 'Failed to load categories') });
  }
});

router.post('/categories', authenticate, async (req: AuthRequest, res) => {
  try {
    if (!isStaffOrAdmin(req.appUser)) {
      return res.status(403).json({ error: 'Only administrators or authorized teachers can create categories' });
    }
    const { name, description } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Category name is required' });
    }
    const cleanName = String(name).trim();
    const slug = slugify(cleanName);

    const checkExisting = async () =>
      pool.query(
        `SELECT id, name, slug, description, is_default AS "isDefault", school_id AS "schoolId", created_by AS "createdBy", created_at AS "createdAt"
         FROM assessment_categories
         WHERE slug = $1 OR LOWER(name) = LOWER($2)
         LIMIT 1`,
        [slug, cleanName]
      );

    let existingRes;
    try {
      existingRes = await checkExisting();
    } catch (err: any) {
      if (isMissingTableError(err)) {
        await ensureTablesExist(pool);
        existingRes = await checkExisting();
      } else {
        throw err;
      }
    }

    if (existingRes.rows.length > 0) {
      return res.status(409).json({
        error: `Category "${existingRes.rows[0].name}" already exists`,
        category: existingRes.rows[0],
      });
    }

    const createdBy = `${req.appUser?.firstName || ''} ${req.appUser?.lastName || ''}`.trim() || req.appUser?.email || 'Administrator';
    const insertCategory = async () =>
      db
        .insert(assessmentCategories)
        .values({
          name: cleanName,
          slug,
          description: description ? String(description).trim() : null,
          isDefault: false,
          schoolId: req.appUser?.schoolId || 1,
          createdBy,
        })
        .returning();

    let created;
    try {
      [created] = await insertCategory();
    } catch (insertErr: any) {
      const code = insertErr?.code || insertErr?.cause?.code;
      const detail = String(insertErr?.cause?.constraint || insertErr?.cause?.message || '');
      if (code === '23505' && detail.includes('pkey')) {
        await pool.query(
          `SELECT setval(pg_get_serial_sequence('assessment_categories', 'id'), COALESCE((SELECT MAX(id) FROM assessment_categories), 1))`
        );
        [created] = await insertCategory();
      } else {
        throw insertErr;
      }
    }

    return res.status(201).json({ category: { ...created, assessmentCount: 0 } });
  } catch (error: any) {
    // HTTPS REST fallback if Postgres TCP connection terminated
    try {
      const cleanName = String(req.body?.name || '').trim();
      const slug = slugify(cleanName);
      const createdBy = `${req.appUser?.firstName || ''} ${req.appUser?.lastName || ''}`.trim() || req.appUser?.email || 'Administrator';
      const { data: inserted, error: supaErr } = await supabase
        .from('assessment_categories')
        .insert({
          name: cleanName,
          slug,
          description: req.body?.description ? String(req.body.description).trim() : null,
          is_default: false,
          school_id: req.appUser?.schoolId || 1,
          created_by: createdBy,
        })
        .select('id, name, slug, description, is_default, school_id, created_by, created_at')
        .single();
      if (!supaErr && inserted) {
        return res.status(201).json({
          category: {
            id: inserted.id,
            name: inserted.name,
            slug: inserted.slug,
            description: inserted.description,
            isDefault: Boolean(inserted.is_default),
            schoolId: inserted.school_id,
            createdBy: inserted.created_by,
            createdAt: inserted.created_at,
            assessmentCount: 0,
          },
        });
      }
    } catch (_) {}
    console.error('POST /categories failed:', error);
    return res.status(500).json({ error: extractDbErrorMessage(error, 'Failed to create category') });
  }
});

router.put('/categories/:id', authenticate, async (req: AuthRequest, res) => {
  try {
    if (!isStaffOrAdmin(req.appUser)) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid category ID' });

    const { name, description } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Category name is required' });
    }
    const cleanName = String(name).trim();
    const slug = slugify(cleanName);

    const [updated] = await db
      .update(assessmentCategories)
      .set({
        name: cleanName,
        slug,
        description: description !== undefined ? String(description).trim() : undefined,
      })
      .where(eq(assessmentCategories.id, id))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Category not found' });
    return res.json({ category: updated });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to update category' });
  }
});

router.delete('/categories/:id', authenticate, async (req: AuthRequest, res) => {
  try {
    if (!isAdminExec(req.appUser) && !isStaffOrAdmin(req.appUser)) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid category ID' });

    // Safeguard: Prevent accidental deletion of categories linked to existing assessments
    const linked = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(onlineAssessments)
      .where(eq(onlineAssessments.categoryId, id));

    const linkedCount = linked[0]?.count || 0;
    if (linkedCount > 0) {
      return res.status(409).json({
        error: `Cannot delete this category because ${linkedCount} existing assessment(s) are associated with it. Reassign or archive those assessments first.`,
        linkedCount,
      });
    }

    const deleted = await db
      .delete(assessmentCategories)
      .where(eq(assessmentCategories.id, id))
      .returning();

    if (deleted.length === 0) return res.status(404).json({ error: 'Category not found' });
    return res.json({ success: true, deletedId: id });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to delete category' });
  }
});

// ====================================================
// 2. DOCUMENT UPLOAD & AUTOMATIC EXTRACTION (PDF/DOCX/IMAGE + OCR)
// ====================================================
router.post(
  '/extract-document',
  authenticate,
  (req: AuthRequest, res, next) => {
    upload.single('file')(req, res, (err: any) => {
      if (err) {
        return res.status(400).json({
          error:
            err.code === 'LIMIT_FILE_SIZE'
              ? 'Uploaded file exceeds the 25MB size limit.'
              : err.message || 'File upload failed.',
        });
      }
      return next();
    });
  },
  async (req: AuthRequest, res) => {
    try {
      if (!isStaffOrAdmin(req.appUser)) {
        return res.status(403).json({ error: 'Only staff or administrators can upload exam documents' });
      }
      const file = req.file;
      if (!file) {
        return res.status(400).json({ error: 'No file uploaded. Please attach a PDF, DOCX, or scanned image.' });
      }

      const fileName = file.originalname || 'document';
      const lowerName = fileName.toLowerCase();
      const mimeType = file.mimetype || '';
      const isDocx =
        lowerName.endsWith('.docx') ||
        mimeType.includes('wordprocessingml.document') ||
        mimeType.includes('msword');
      const isPdf = lowerName.endsWith('.pdf') || mimeType === 'application/pdf';
      const isImage =
        mimeType.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(lowerName);
      const isTxt = lowerName.endsWith('.txt') || mimeType === 'text/plain';

      if (!isDocx && !isPdf && !isImage && !isTxt) {
        return res.status(400).json({
          error: 'Unsupported file type. Please upload PDF (.pdf), Word (.docx), Text (.txt), or scanned Image (PNG/JPG).',
        });
      }

      let rawExtractedText = '';
      const extractedImages: Array<{ name: string; dataUrl: string }> = [];

      // 1. Parse DOCX structurally with Mammoth + JSZip (tables, embedded images, OMML equations)
      if (isDocx) {
        try {
          const textRes = await mammoth.extractRawText({ buffer: file.buffer });
          rawExtractedText = textRes.value || '';

          await mammoth.convertToHtml(
            { buffer: file.buffer },
            {
              convertImage: mammoth.images.imgElement((image) => {
                return image.read('base64').then((imageBuffer) => {
                  const dataUrl = `data:${image.contentType};base64,${imageBuffer}`;
                  extractedImages.push({
                    name: `diagram_${extractedImages.length + 1}`,
                    dataUrl,
                  });
                  return { src: dataUrl };
                });
              }),
            }
          );

          // Extract any Office Math ML (<m:t>) sequences that mammoth plain text may flatten
          const zip = await JSZip.loadAsync(file.buffer);
          const docXmlFile = zip.file('word/document.xml');
          if (docXmlFile) {
            const xml = await docXmlFile.async('string');
            const mathMatches = xml.match(/<m:oMath[^>]*>[\s\S]*?<\/m:oMath>/g) || [];
            if (mathMatches.length > 0) {
              const mathFragments = mathMatches
                .map((m) =>
                  (m.match(/<m:t[^>]*>([\s\S]*?)<\/m:t>/g) || [])
                    .map((t) => t.replace(/<[^>]+>/g, ''))
                    .join('')
                )
                .filter(Boolean);
              if (mathFragments.length > 0) {
                rawExtractedText += `\n\n[Extracted Mathematical Expressions from Document]:\n${mathFragments.join(' | ')}`;
              }
            }
          }
        } catch (docxErr: any) {
          console.error('DOCX parse error:', docxErr);
          return res.status(422).json({ error: `Could not read DOCX file: ${docxErr.message}` });
        }
      } else if (isTxt) {
        rawExtractedText = file.buffer.toString('utf8');
      }

      // 2. Call Gemini Interactions API ('gemini-4-hydrogen') for high-accuracy extraction, OCR, math formatting & confidence scoring
      let extractedQuestions: any[] = [];
      let extractionNotes = '';
      let usedAi = false;

      const questionSchema = {
        type: 'object',
        properties: {
          extractionSummary: { type: 'string' },
          questions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                questionNumber: { type: 'integer' },
                questionType: {
                  type: 'string',
                  enum: ['mcq', 'true_false', 'fill_blank', 'short_answer', 'essay'],
                },
                questionText: { type: 'string' },
                options: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      key: { type: 'string' },
                      text: { type: 'string' },
                    },
                    required: ['key', 'text'],
                  },
                },
                correctAnswer: { type: 'string' },
                acceptedAnswers: {
                  type: 'array',
                  items: { type: 'string' },
                },
                marks: { type: 'number' },
                topic: { type: 'string' },
                difficulty: { type: 'string', enum: ['Easy', 'Medium', 'Hard'] },
                explanation: { type: 'string' },
                hasDiagramOrTable: { type: 'boolean' },
                diagramDescription: { type: 'string' },
                extractionConfidence: { type: 'string', enum: ['high', 'medium', 'low'] },
                needsReview: { type: 'boolean' },
                reviewNote: { type: 'string' },
              },
              required: [
                'questionType',
                'questionText',
                'marks',
                'extractionConfidence',
                'needsReview',
              ],
            },
          },
        },
        required: ['questions'],
      };

      const extractionPrompt = `You are an expert academic assessment document parser and OCR specialist.
Extract EVERY question from the provided examination/assessment document in strict numbered order.
Rules:
1. Recognise all question types accurately:
   - "mcq" (multiple-choice with options A, B, C, D, or E)
   - "true_false" (True/False statements; include options [{"key":"True","text":"True"},{"key":"False","text":"False"}])
   - "fill_blank" (fill-in-the-blank, preserve blanks as "_____" in questionText)
   - "short_answer" (brief objective/written answer; populate acceptedAnswers if answer key exists)
   - "essay" (long-form theory/essay question)
2. Preserve question numbering and order faithfully.
3. Preserve mathematical equations and scientific notation cleanly in readable form or LaTeX (e.g. x^2 + 3x - 4 = 0, \\frac{a}{b}, \\sqrt{x}, H_2SO_4).
4. Preserve table structures cleanly using readable Markdown tables inside questionText if a question includes a data table.
5. If an answer key or marking scheme is present anywhere in the document (inline or at the bottom), map correctAnswer (for mcq use uppercase letter "A", "B", "C", "D"; for true_false use "True" or "False") and explanation. If no answer key is provided, leave correctAnswer empty ("") and set needsReview: true with reviewNote: "No answer key found in source document — please verify correct answer."
6. Perform thorough OCR if the PDF or image is a scan.
7. Flag any blurry, truncated, ambiguous, missing-option, or low-confidence question with extractionConfidence: "low" or "medium", needsReview: true, and a clear reviewNote explaining what the administrator should check.
8. Extract marks per question if shown (e.g. "[2 marks]", "(10 mks)"), defaulting to 1 for mcq/true_false/fill_blank, 2 for short_answer, and 10 for essay.`;

      try {
        if (process.env.GEMINI_API_KEY) {
          const ai = getGeminiClient();
          const inputBlocks: any[] = [];

          if (isPdf) {
            inputBlocks.push({
              type: 'document',
              mime_type: 'application/pdf',
              data: file.buffer.toString('base64'),
            });
          } else if (isImage) {
            const safeMime = mimeType && mimeType.startsWith('image/') ? mimeType : 'image/png';
            inputBlocks.push({
              type: 'image',
              mime_type: safeMime,
              data: file.buffer.toString('base64'),
            });
          } else {
            // DOCX or TXT extracted text + up to 5 embedded images if present
            inputBlocks.push({
              type: 'text',
              text: `DOCUMENT FILENAME: ${fileName}\n\nEXTRACTED CONTENT:\n${rawExtractedText.slice(0, 90000)}`,
            });
            for (const img of extractedImages.slice(0, 5)) {
              const m = img.dataUrl.match(/^data:([^;]+);base64,(.+)$/);
              if (m) {
                inputBlocks.push({
                  type: 'image',
                  mime_type: m[1],
                  data: m[2],
                });
              }
            }
          }

          inputBlocks.push({
            type: 'text',
            text: extractionPrompt,
          });

          const interaction = await ai.interactions.create({
            model: 'gemini-4-hydrogen',
            input: inputBlocks,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: questionSchema,
            },
            store: false,
          });

          const outText = interaction.output_text || '';
          if (outText) {
            const parsed = JSON.parse(outText);
            if (Array.isArray(parsed.questions)) {
              usedAi = true;
              extractionNotes = parsed.extractionSummary || '';
              extractedQuestions = parsed.questions.map((q: any, idx: number) => {
                const qType = q.questionType || 'mcq';
                const opts = Array.isArray(q.options) ? q.options : [];
                let ans = (q.correctAnswer || '').trim();
                if (qType === 'mcq' && ans.length > 0) {
                  ans = ans.charAt(0).toUpperCase();
                }
                const missingAnswer = qType !== 'essay' && !ans;
                const needsRev = Boolean(q.needsReview || missingAnswer || q.extractionConfidence === 'low');
                return {
                  orderIndex: idx,
                  questionType: qType,
                  topic: q.topic || 'General',
                  difficulty: q.difficulty || 'Medium',
                  marks: Number(q.marks) > 0 ? Number(q.marks) : qType === 'essay' ? 10 : 1,
                  questionText: q.questionText || '',
                  options:
                    qType === 'true_false' && opts.length === 0
                      ? [
                          { key: 'True', text: 'True' },
                          { key: 'False', text: 'False' },
                        ]
                      : opts,
                  correctAnswer: ans,
                  acceptedAnswers: Array.isArray(q.acceptedAnswers)
                    ? q.acceptedAnswers
                    : ans && (qType === 'fill_blank' || qType === 'short_answer')
                    ? [ans]
                    : [],
                  caseSensitive: false,
                  explanation: q.explanation || q.diagramDescription || '',
                  mediaUrl:
                    q.hasDiagramOrTable && extractedImages.length > 0
                      ? extractedImages.shift()?.dataUrl || null
                      : null,
                  needsReview: needsRev,
                  extractionConfidence: needsRev && q.extractionConfidence === 'high' ? 'medium' : q.extractionConfidence || 'high',
                  reviewNote:
                    q.reviewNote ||
                    (missingAnswer
                      ? 'Answer key not detected in document; please verify or set the correct answer.'
                      : ''),
                };
              });
            }
          }
        }
      } catch (aiErr: any) {
        console.warn('Gemini document extraction error, checking heuristic fallback:', aiErr?.message || aiErr);
        // If PDF/Image failed AI extraction and no raw text exists, return clear error instead of fake data
        if ((isPdf || isImage) && !rawExtractedText.trim()) {
          return res.status(502).json({
            error: `Automatic document extraction failed for ${fileName}: ${aiErr?.message || 'Document extraction service unavailable'}. Please try a clearer scan or DOCX format.`,
          });
        }
      }

      // Deterministic heuristic fallback for DOCX/TXT if AI wasn't invoked or returned empty
      if (!usedAi && rawExtractedText.trim()) {
        extractedQuestions = heuristicExtractQuestions(rawExtractedText, extractedImages);
        extractionNotes = 'Extracted using structured text & numbering parser. Please review all items before approval.';
      } else if (!usedAi && (isPdf || isImage) && !rawExtractedText.trim() && !process.env.GEMINI_API_KEY) {
        return res.status(422).json({
          error: `PDF and scanned image OCR extraction requires GEMINI_API_KEY to be configured on the server. Please upload a .docx or .txt file, or configure GEMINI_API_KEY in your environment variables.`,
        });
      }

      const lowConfidenceCount = extractedQuestions.filter((q) => q.needsReview || q.extractionConfidence === 'low').length;

      // Save document audit record
      const [docRow] = await db
        .insert(uploadedAssessmentDocs)
        .values({
          fileName,
          mimeType: mimeType || 'application/octet-stream',
          fileSize: file.size,
          extractedText: rawExtractedText.slice(0, 50000),
          extractedImagesJson: JSON.stringify(extractedImages.slice(0, 20)),
          extractionStatus: extractedQuestions.length > 0 ? 'completed' : 'needs_manual_entry',
          lowConfidenceCount,
          uploadedByUserId: req.appUser?.id || null,
          schoolId: req.appUser?.schoolId || 1,
        })
        .returning();

      return res.json({
        success: true,
        docId: docRow.id,
        fileName,
        extractionSummary: extractionNotes,
        totalExtracted: extractedQuestions.length,
        lowConfidenceCount,
        extractedImages,
        questions: extractedQuestions,
      });
    } catch (error: any) {
      console.error('Document extraction endpoint error:', error);
      return res.status(500).json({ error: error.message || 'Document extraction failed' });
    }
  }
);

// ====================================================
// 3. CENTRALISED QUESTION BANK CRUD
// ====================================================
router.get('/question-bank', authenticate, async (req: AuthRequest, res) => {
  try {
    if (!isStaffOrAdmin(req.appUser)) {
      return res.status(403).json({ error: 'Only staff and administrators can browse the Question Bank' });
    }
    const { subjectId, classLevel, topic, difficulty, questionType, search } = req.query;

    const rows = await db
      .select({
        id: questionBankItems.id,
        subjectId: questionBankItems.subjectId,
        subjectName: subjects.name,
        classLevel: questionBankItems.classLevel,
        topic: questionBankItems.topic,
        difficulty: questionBankItems.difficulty,
        questionType: questionBankItems.questionType,
        marks: questionBankItems.marks,
        questionText: questionBankItems.questionText,
        optionsJson: questionBankItems.optionsJson,
        correctAnswer: questionBankItems.correctAnswer,
        acceptedAnswersJson: questionBankItems.acceptedAnswersJson,
        caseSensitive: questionBankItems.caseSensitive,
        explanation: questionBankItems.explanation,
        mediaUrl: questionBankItems.mediaUrl,
        source: questionBankItems.source,
        extractionConfidence: questionBankItems.extractionConfidence,
        createdByName: questionBankItems.createdByName,
        createdAt: questionBankItems.createdAt,
      })
      .from(questionBankItems)
      .innerJoin(subjects, eq(questionBankItems.subjectId, subjects.id))
      .orderBy(desc(questionBankItems.createdAt))
      .limit(500);

    let filtered = rows.map((r) => ({
      ...r,
      marks: Number(r.marks),
      options: safeJsonParse(r.optionsJson, []),
      acceptedAnswers: safeJsonParse(r.acceptedAnswersJson, []),
    }));

    if (subjectId && subjectId !== 'all') {
      filtered = filtered.filter((q) => q.subjectId === Number(subjectId));
    }
    if (classLevel && classLevel !== 'all') {
      filtered = filtered.filter((q) => matchesClass(q.classLevel, String(classLevel)));
    }
    if (topic && String(topic).trim()) {
      const t = String(topic).toLowerCase().trim();
      filtered = filtered.filter((q) => (q.topic || '').toLowerCase().includes(t));
    }
    if (difficulty && difficulty !== 'all') {
      filtered = filtered.filter((q) => (q.difficulty || '').toLowerCase() === String(difficulty).toLowerCase());
    }
    if (questionType && questionType !== 'all') {
      filtered = filtered.filter((q) => q.questionType === questionType);
    }
    if (search && String(search).trim()) {
      const s = String(search).toLowerCase().trim();
      filtered = filtered.filter(
        (q) =>
          q.questionText.toLowerCase().includes(s) ||
          (q.topic || '').toLowerCase().includes(s) ||
          (q.explanation || '').toLowerCase().includes(s)
      );
    }

    return res.json({ questions: filtered });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to load Question Bank' });
  }
});

router.post('/question-bank', authenticate, async (req: AuthRequest, res) => {
  try {
    if (!isStaffOrAdmin(req.appUser)) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    const itemsPayload = Array.isArray(req.body.items) ? req.body.items : [req.body];
    const creatorName = `${req.appUser?.firstName || ''} ${req.appUser?.lastName || ''}`.trim() || req.appUser?.email || 'Staff';

    const inserted = [];
    for (const q of itemsPayload) {
      if (!q.questionText || !q.subjectId) continue;
      const validSubId = await resolveValidSubjectId(q.subjectId, q.subjectName);
      if (!validSubId) {
        return res.status(400).json({ error: `Invalid or unknown Subject ID (${q.subjectId}). Please reload subjects and try again.` });
      }
      const [row] = await db
        .insert(questionBankItems)
        .values({
          subjectId: validSubId,
          classLevel: q.classLevel || 'All',
          topic: q.topic ? String(q.topic).trim() : 'General',
          difficulty: q.difficulty || 'Medium',
          questionType: q.questionType || 'mcq',
          marks: String(Number(q.marks) > 0 ? Number(q.marks) : 1),
          questionText: String(q.questionText).trim(),
          optionsJson: JSON.stringify(Array.isArray(q.options) ? q.options : []),
          correctAnswer: q.correctAnswer !== undefined && q.correctAnswer !== null ? String(q.correctAnswer).trim() : '',
          acceptedAnswersJson: JSON.stringify(Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers : []),
          caseSensitive: Boolean(q.caseSensitive),
          explanation: q.explanation ? String(q.explanation).trim() : '',
          mediaUrl: q.mediaUrl || null,
          source: q.source || 'manual',
          extractionConfidence: q.extractionConfidence || 'high',
          createdByUserId: req.appUser?.id || null,
          createdByName: creatorName,
          schoolId: req.appUser?.schoolId || 1,
        })
        .returning();
      inserted.push({
        ...row,
        marks: Number(row.marks),
        options: safeJsonParse(row.optionsJson, []),
        acceptedAnswers: safeJsonParse(row.acceptedAnswersJson, []),
      });
    }

    if (inserted.length === 0) {
      return res.status(400).json({ error: 'Valid questionText and subjectId are required' });
    }
    return res.status(201).json({ questions: inserted, question: inserted[0] });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to save to Question Bank' });
  }
});

router.put('/question-bank/:id', authenticate, async (req: AuthRequest, res) => {
  try {
    if (!isStaffOrAdmin(req.appUser)) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid ID' });

    const q = req.body;
    const [updated] = await db
      .update(questionBankItems)
      .set({
        subjectId: q.subjectId ? Number(q.subjectId) : undefined,
        classLevel: q.classLevel || undefined,
        topic: q.topic || undefined,
        difficulty: q.difficulty || undefined,
        questionType: q.questionType || undefined,
        marks: q.marks !== undefined ? String(Number(q.marks) || 1) : undefined,
        questionText: q.questionText ? String(q.questionText).trim() : undefined,
        optionsJson: Array.isArray(q.options) ? JSON.stringify(q.options) : undefined,
        correctAnswer: q.correctAnswer !== undefined ? String(q.correctAnswer).trim() : undefined,
        acceptedAnswersJson: Array.isArray(q.acceptedAnswers) ? JSON.stringify(q.acceptedAnswers) : undefined,
        caseSensitive: q.caseSensitive !== undefined ? Boolean(q.caseSensitive) : undefined,
        explanation: q.explanation !== undefined ? String(q.explanation) : undefined,
        mediaUrl: q.mediaUrl !== undefined ? q.mediaUrl : undefined,
        updatedAt: new Date(),
      })
      .where(eq(questionBankItems.id, id))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Question bank item not found' });
    return res.json({
      question: {
        ...updated,
        marks: Number(updated.marks),
        options: safeJsonParse(updated.optionsJson, []),
        acceptedAnswers: safeJsonParse(updated.acceptedAnswersJson, []),
      },
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to update Question Bank item' });
  }
});

router.delete('/question-bank/:id', authenticate, async (req: AuthRequest, res) => {
  try {
    if (!isStaffOrAdmin(req.appUser)) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid ID' });

    // Note: Snapshots in published assessments are completely independent and untouched!
    const deleted = await db
      .delete(questionBankItems)
      .where(eq(questionBankItems.id, id))
      .returning();
    if (deleted.length === 0) return res.status(404).json({ error: 'Question not found' });
    return res.json({ success: true, id });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to delete Question Bank item' });
  }
});

// ====================================================
// 4. ADMIN & TEACHER ASSESSMENT MANAGEMENT
// ====================================================
router.get('/assessments', authenticate, async (req: AuthRequest, res) => {
  try {
    if (!isStaffOrAdmin(req.appUser)) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    const { categoryId, subjectId, targetClass, status, session, term } = req.query;

    const [list, snapCounts, attemptCounts] = await Promise.all([
      db
        .select({
          id: onlineAssessments.id,
          title: onlineAssessments.title,
          categoryId: onlineAssessments.categoryId,
          categoryName: assessmentCategories.name,
          subjectId: onlineAssessments.subjectId,
          subjectName: subjects.name,
          targetClass: onlineAssessments.targetClass,
          session: onlineAssessments.session,
          term: onlineAssessments.term,
          instructions: onlineAssessments.instructions,
          durationMinutes: onlineAssessments.durationMinutes,
          totalMarks: onlineAssessments.totalMarks,
          opensAt: onlineAssessments.opensAt,
          closesAt: onlineAssessments.closesAt,
          maxAttempts: onlineAssessments.maxAttempts,
          randomiseQuestions: onlineAssessments.randomiseQuestions,
          randomiseOptions: onlineAssessments.randomiseOptions,
          poolCount: onlineAssessments.poolCount,
          distributionConfigJson: onlineAssessments.distributionConfigJson,
          allowStudentReview: onlineAssessments.allowStudentReview,
          publishMode: onlineAssessments.publishMode,
          status: onlineAssessments.status,
          approvedBy: onlineAssessments.approvedBy,
          approvedAt: onlineAssessments.approvedAt,
          createdByName: onlineAssessments.createdByName,
          createdAt: onlineAssessments.createdAt,
        })
        .from(onlineAssessments)
        .innerJoin(assessmentCategories, eq(onlineAssessments.categoryId, assessmentCategories.id))
        .innerJoin(subjects, eq(onlineAssessments.subjectId, subjects.id))
        .orderBy(desc(onlineAssessments.createdAt)),
      db
        .select({
          assessmentId: assessmentQuestionSnapshots.assessmentId,
          count: sql<number>`count(*)::int`,
          lowConf: sql<number>`sum(case when needs_review then 1 else 0 end)::int`,
        })
        .from(assessmentQuestionSnapshots)
        .groupBy(assessmentQuestionSnapshots.assessmentId),
      db
        .select({
          assessmentId: onlineAssessmentAttempts.assessmentId,
          count: sql<number>`count(*)::int`,
        })
        .from(onlineAssessmentAttempts)
        .groupBy(onlineAssessmentAttempts.assessmentId),
    ]);

    const snapMap = new Map<number, { count: number; lowConf: number }>();
    snapCounts.forEach((s) => snapMap.set(s.assessmentId, { count: s.count, lowConf: s.lowConf || 0 }));

    const attMap = new Map<number, number>();
    attemptCounts.forEach((a) => attMap.set(a.assessmentId, a.count));

    let formatted = list.map((a) => ({
      ...a,
      totalMarks: Number(a.totalMarks),
      distributionConfig: safeJsonParse(a.distributionConfigJson, null),
      questionCount: snapMap.get(a.id)?.count || 0,
      lowConfidenceCount: snapMap.get(a.id)?.lowConf || 0,
      attemptCount: attMap.get(a.id) || 0,
    }));

    if (categoryId && categoryId !== 'all') formatted = formatted.filter((a) => a.categoryId === Number(categoryId));
    if (subjectId && subjectId !== 'all') formatted = formatted.filter((a) => a.subjectId === Number(subjectId));
    if (targetClass && targetClass !== 'all') formatted = formatted.filter((a) => matchesClass(a.targetClass, String(targetClass)));
    if (status && status !== 'all') formatted = formatted.filter((a) => a.status === status);
    if (session && session !== 'all') formatted = formatted.filter((a) => a.session === session);
    if (term && term !== 'all') formatted = formatted.filter((a) => a.term === term);

    return res.json({ assessments: formatted });
  } catch (error: any) {
    return res.status(500).json({ error: extractDbErrorMessage(error, 'Failed to fetch assessments') });
  }
});

router.get('/assessments/:id', authenticate, async (req: AuthRequest, res) => {
  try {
    if (!isStaffOrAdmin(req.appUser)) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid ID' });

    const [assRows, snapshots] = await Promise.all([
      db
        .select({
          id: onlineAssessments.id,
          title: onlineAssessments.title,
          categoryId: onlineAssessments.categoryId,
          categoryName: assessmentCategories.name,
          subjectId: onlineAssessments.subjectId,
          subjectName: subjects.name,
          targetClass: onlineAssessments.targetClass,
          session: onlineAssessments.session,
          term: onlineAssessments.term,
          instructions: onlineAssessments.instructions,
          durationMinutes: onlineAssessments.durationMinutes,
          totalMarks: onlineAssessments.totalMarks,
          opensAt: onlineAssessments.opensAt,
          closesAt: onlineAssessments.closesAt,
          maxAttempts: onlineAssessments.maxAttempts,
          randomiseQuestions: onlineAssessments.randomiseQuestions,
          randomiseOptions: onlineAssessments.randomiseOptions,
          poolCount: onlineAssessments.poolCount,
          distributionConfigJson: onlineAssessments.distributionConfigJson,
          allowStudentReview: onlineAssessments.allowStudentReview,
          publishMode: onlineAssessments.publishMode,
          status: onlineAssessments.status,
          approvedBy: onlineAssessments.approvedBy,
          approvedAt: onlineAssessments.approvedAt,
          sourceDocId: onlineAssessments.sourceDocId,
          createdByName: onlineAssessments.createdByName,
          createdAt: onlineAssessments.createdAt,
        })
        .from(onlineAssessments)
        .innerJoin(assessmentCategories, eq(onlineAssessments.categoryId, assessmentCategories.id))
        .innerJoin(subjects, eq(onlineAssessments.subjectId, subjects.id))
        .where(eq(onlineAssessments.id, id))
        .limit(1),
      db
        .select()
        .from(assessmentQuestionSnapshots)
        .where(eq(assessmentQuestionSnapshots.assessmentId, id))
        .orderBy(asc(assessmentQuestionSnapshots.orderIndex)),
    ]);

    const assessment = assRows[0];
    if (!assessment) return res.status(404).json({ error: 'Assessment not found' });

    return res.json({
      assessment: {
        ...assessment,
        totalMarks: Number(assessment.totalMarks),
        distributionConfig: safeJsonParse(assessment.distributionConfigJson, null),
      },
      questions: snapshots.map((s) => ({
        ...s,
        marks: Number(s.marks),
        options: safeJsonParse(s.optionsJson, []),
        acceptedAnswers: safeJsonParse(s.acceptedAnswersJson, []),
      })),
    });
  } catch (error: any) {
    return res.status(500).json({ error: extractDbErrorMessage(error, 'Failed to load assessment details') });
  }
});

// Create or Save Draft Assessment (never auto-published; defaults to 'draft')
router.post('/assessments', authenticate, async (req: AuthRequest, res) => {
  try {
    if (!isStaffOrAdmin(req.appUser)) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    const {
      title,
      categoryId,
      subjectId,
      targetClass,
      session,
      term,
      instructions,
      durationMinutes,
      totalMarks,
      opensAt,
      closesAt,
      maxAttempts,
      randomiseQuestions,
      randomiseOptions,
      poolCount,
      distributionConfig,
      allowStudentReview,
      publishMode,
      sourceDocId,
      questions: questionSnapshotsInput,
      saveToQuestionBank,
    } = req.body;

    if (!title || !categoryId || !subjectId || !targetClass) {
      return res.status(400).json({
        error: 'Title, category, subject, and target class are required.',
      });
    }

    const validCategoryId = await resolveValidCategoryId(categoryId);
    if (!validCategoryId) {
      return res.status(400).json({ error: 'Selected assessment category does not exist. Please refresh categories.' });
    }
    const validSubjectId = await resolveValidSubjectId(subjectId, req.body.subjectName);
    if (!validSubjectId) {
      return res.status(400).json({ error: `Selected subject (ID ${subjectId}) does not exist in database. Please refresh subjects.` });
    }

    const creatorName = `${req.appUser?.firstName || ''} ${req.appUser?.lastName || ''}`.trim() || req.appUser?.email || 'Admin';

    const result = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(onlineAssessments)
        .values({
          title: String(title).trim(),
          categoryId: validCategoryId,
          subjectId: validSubjectId,
          targetClass: String(targetClass).trim(),
          session: session || '2026/2027',
          term: term || 'First Term',
          instructions: instructions || '',
          durationMinutes: Math.max(1, Number(durationMinutes) || 30),
          totalMarks: String(Number(totalMarks) > 0 ? Number(totalMarks) : 100),
          opensAt: opensAt ? new Date(opensAt) : null,
          closesAt: closesAt ? new Date(closesAt) : null,
          maxAttempts: Math.max(1, Number(maxAttempts) || 1),
          randomiseQuestions: Boolean(randomiseQuestions),
          randomiseOptions: Boolean(randomiseOptions),
          poolCount: poolCount && Number(poolCount) > 0 ? Number(poolCount) : null,
          distributionConfigJson: distributionConfig ? JSON.stringify(distributionConfig) : null,
          allowStudentReview: allowStudentReview !== false,
          publishMode: publishMode === 'after_approval' ? 'after_approval' : 'immediate',
          status: 'draft', // NEVER publish without explicit administrator approval
          sourceDocId: sourceDocId ? Number(sourceDocId) : null,
          createdByUserId: req.appUser?.id || null,
          createdByName: creatorName,
          schoolId: req.appUser?.schoolId || 1,
        })
        .returning();

      const insertedSnapshots = [];
      if (Array.isArray(questionSnapshotsInput) && questionSnapshotsInput.length > 0) {
        for (let i = 0; i < questionSnapshotsInput.length; i++) {
          const q = questionSnapshotsInput[i];
          if (!q.questionText || !String(q.questionText).trim()) continue;

          let bankId = q.sourceBankQuestionId ? Number(q.sourceBankQuestionId) : null;

          // Optionally persist to centralised Question Bank if requested and not already from bank
          if (saveToQuestionBank && !bankId) {
            const [bankRow] = await tx
              .insert(questionBankItems)
              .values({
                subjectId: validSubjectId,
                classLevel: String(targetClass).trim(),
                topic: q.topic || 'General',
                difficulty: q.difficulty || 'Medium',
                questionType: q.questionType || 'mcq',
                marks: String(Number(q.marks) > 0 ? Number(q.marks) : 1),
                questionText: String(q.questionText).trim(),
                optionsJson: JSON.stringify(Array.isArray(q.options) ? q.options : []),
                correctAnswer: q.correctAnswer ? String(q.correctAnswer).trim() : '',
                acceptedAnswersJson: JSON.stringify(Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers : []),
                caseSensitive: Boolean(q.caseSensitive),
                explanation: q.explanation || '',
                mediaUrl: q.mediaUrl || null,
                source: sourceDocId ? 'document_extract' : 'manual',
                extractionConfidence: q.extractionConfidence || 'high',
                createdByUserId: req.appUser?.id || null,
                createdByName: creatorName,
                schoolId: req.appUser?.schoolId || 1,
              })
              .returning();
            bankId = bankRow.id;
          }

          // Create an independent question snapshot on this assessment
          const [snap] = await tx
            .insert(assessmentQuestionSnapshots)
            .values({
              assessmentId: created.id,
              sourceBankQuestionId: bankId,
              orderIndex: i,
              questionType: q.questionType || 'mcq',
              topic: q.topic || 'General',
              difficulty: q.difficulty || 'Medium',
              marks: String(Number(q.marks) > 0 ? Number(q.marks) : 1),
              questionText: String(q.questionText).trim(),
              optionsJson: JSON.stringify(Array.isArray(q.options) ? q.options : []),
              correctAnswer: q.correctAnswer ? String(q.correctAnswer).trim() : '',
              acceptedAnswersJson: JSON.stringify(Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers : []),
              caseSensitive: Boolean(q.caseSensitive),
              explanation: q.explanation || '',
              mediaUrl: q.mediaUrl || null,
              needsReview: Boolean(q.needsReview),
              extractionConfidence: q.extractionConfidence || 'high',
              reviewNote: q.reviewNote || '',
            })
            .returning();
          insertedSnapshots.push(snap);
        }
      }

      return { created, insertedSnapshots };
    });

    await db.insert(auditLogs).values({
      actorName: creatorName,
      actorRole: req.appUser?.role || 'admin',
      action: 'ASSESSMENT_DRAFT_CREATED',
      targetEntity: 'online_assessments',
      details: `Created assessment draft "${result.created.title}" (${result.insertedSnapshots.length} questions)`,
      schoolId: req.appUser?.schoolId || 1,
    });

    return res.status(201).json({
      assessment: result.created,
      questionCount: result.insertedSnapshots.length,
    });
  } catch (error: any) {
    console.error('Create assessment error:', error);
    return res.status(500).json({ error: error.message || 'Failed to create assessment' });
  }
});

// Update assessment metadata and full independent question snapshots
router.put('/assessments/:id', authenticate, async (req: AuthRequest, res) => {
  try {
    if (!isStaffOrAdmin(req.appUser)) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid ID' });

    const {
      title,
      categoryId,
      subjectId,
      targetClass,
      session,
      term,
      instructions,
      durationMinutes,
      totalMarks,
      opensAt,
      closesAt,
      maxAttempts,
      randomiseQuestions,
      randomiseOptions,
      poolCount,
      distributionConfig,
      allowStudentReview,
      publishMode,
      questions: questionSnapshotsInput,
      saveToQuestionBank,
    } = req.body;

    const existing = await db
      .select()
      .from(onlineAssessments)
      .where(eq(onlineAssessments.id, id))
      .limit(1);
    if (existing.length === 0) return res.status(404).json({ error: 'Assessment not found' });

    const creatorName = `${req.appUser?.firstName || ''} ${req.appUser?.lastName || ''}`.trim() || req.appUser?.email || 'Admin';

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(onlineAssessments)
        .set({
          title: title ? String(title).trim() : undefined,
          categoryId: categoryId ? Number(categoryId) : undefined,
          subjectId: subjectId ? Number(subjectId) : undefined,
          targetClass: targetClass ? String(targetClass).trim() : undefined,
          session: session || undefined,
          term: term || undefined,
          instructions: instructions !== undefined ? instructions : undefined,
          durationMinutes: durationMinutes ? Math.max(1, Number(durationMinutes)) : undefined,
          totalMarks: totalMarks !== undefined ? String(Number(totalMarks) || 100) : undefined,
          opensAt: opensAt === '' || opensAt === null ? null : opensAt ? new Date(opensAt) : undefined,
          closesAt: closesAt === '' || closesAt === null ? null : closesAt ? new Date(closesAt) : undefined,
          maxAttempts: maxAttempts ? Math.max(1, Number(maxAttempts)) : undefined,
          randomiseQuestions: randomiseQuestions !== undefined ? Boolean(randomiseQuestions) : undefined,
          randomiseOptions: randomiseOptions !== undefined ? Boolean(randomiseOptions) : undefined,
          poolCount: poolCount === null || poolCount === '' || Number(poolCount) <= 0 ? null : poolCount ? Number(poolCount) : undefined,
          distributionConfigJson: distributionConfig !== undefined ? (distributionConfig ? JSON.stringify(distributionConfig) : null) : undefined,
          allowStudentReview: allowStudentReview !== undefined ? Boolean(allowStudentReview) : undefined,
          publishMode: publishMode || undefined,
          updatedAt: new Date(),
        })
        .where(eq(onlineAssessments.id, id))
        .returning();

      if (Array.isArray(questionSnapshotsInput)) {
        // Check if attempts already exist — if attempts exist, update existing snapshot rows cleanly or insert new ones without breaking FK
        const existingAttempts = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(onlineAssessmentAttempts)
          .where(eq(onlineAssessmentAttempts.assessmentId, id));

        const hasAttempts = (existingAttempts[0]?.count || 0) > 0;

        if (!hasAttempts) {
          await tx
            .delete(assessmentQuestionSnapshots)
            .where(eq(assessmentQuestionSnapshots.assessmentId, id));
        }

        const effectiveSubjectId = Number(subjectId || row.subjectId);
        const effectiveClass = String(targetClass || row.targetClass);

        for (let i = 0; i < questionSnapshotsInput.length; i++) {
          const q = questionSnapshotsInput[i];
          if (!q.questionText || !String(q.questionText).trim()) continue;

          let bankId = q.sourceBankQuestionId ? Number(q.sourceBankQuestionId) : null;
          if (saveToQuestionBank && !bankId) {
            const [bankRow] = await tx
              .insert(questionBankItems)
              .values({
                subjectId: effectiveSubjectId,
                classLevel: effectiveClass,
                topic: q.topic || 'General',
                difficulty: q.difficulty || 'Medium',
                questionType: q.questionType || 'mcq',
                marks: String(Number(q.marks) > 0 ? Number(q.marks) : 1),
                questionText: String(q.questionText).trim(),
                optionsJson: JSON.stringify(Array.isArray(q.options) ? q.options : []),
                correctAnswer: q.correctAnswer ? String(q.correctAnswer).trim() : '',
                acceptedAnswersJson: JSON.stringify(Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers : []),
                caseSensitive: Boolean(q.caseSensitive),
                explanation: q.explanation || '',
                mediaUrl: q.mediaUrl || null,
                source: 'manual',
                extractionConfidence: 'high',
                createdByUserId: req.appUser?.id || null,
                createdByName: creatorName,
                schoolId: req.appUser?.schoolId || 1,
              })
              .returning();
            bankId = bankRow.id;
          }

          if (hasAttempts && q.id) {
            await tx
              .update(assessmentQuestionSnapshots)
              .set({
                orderIndex: i,
                questionType: q.questionType || 'mcq',
                topic: q.topic || 'General',
                difficulty: q.difficulty || 'Medium',
                marks: String(Number(q.marks) > 0 ? Number(q.marks) : 1),
                questionText: String(q.questionText).trim(),
                optionsJson: JSON.stringify(Array.isArray(q.options) ? q.options : []),
                correctAnswer: q.correctAnswer ? String(q.correctAnswer).trim() : '',
                acceptedAnswersJson: JSON.stringify(Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers : []),
                caseSensitive: Boolean(q.caseSensitive),
                explanation: q.explanation || '',
                mediaUrl: q.mediaUrl || null,
                needsReview: Boolean(q.needsReview),
                extractionConfidence: q.extractionConfidence || 'high',
                reviewNote: q.reviewNote || '',
              })
              .where(eq(assessmentQuestionSnapshots.id, Number(q.id)));
          } else {
            await tx.insert(assessmentQuestionSnapshots).values({
              assessmentId: id,
              sourceBankQuestionId: bankId,
              orderIndex: i,
              questionType: q.questionType || 'mcq',
              topic: q.topic || 'General',
              difficulty: q.difficulty || 'Medium',
              marks: String(Number(q.marks) > 0 ? Number(q.marks) : 1),
              questionText: String(q.questionText).trim(),
              optionsJson: JSON.stringify(Array.isArray(q.options) ? q.options : []),
              correctAnswer: q.correctAnswer ? String(q.correctAnswer).trim() : '',
              acceptedAnswersJson: JSON.stringify(Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers : []),
              caseSensitive: Boolean(q.caseSensitive),
              explanation: q.explanation || '',
              mediaUrl: q.mediaUrl || null,
              needsReview: Boolean(q.needsReview),
              extractionConfidence: q.extractionConfidence || 'high',
              reviewNote: q.reviewNote || '',
            });
          }
        }
      }

      return row;
    });

    return res.json({ assessment: updated });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to update assessment' });
  }
});

// Explicit Approval & Publish / Archive / Unpublish workflow
router.patch('/assessments/:id/status', authenticate, async (req: AuthRequest, res) => {
  try {
    if (!isStaffOrAdmin(req.appUser)) {
      return res.status(403).json({ error: 'Only administrators or authorized faculty can change assessment status' });
    }
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid ID' });

    const { status, confirmNeedsReviewOverride } = req.body;
    if (!['draft', 'published', 'archived'].includes(status)) {
      return res.status(400).json({ error: 'Status must be draft, published, or archived' });
    }

    if (status === 'published') {
      const snaps = await db
        .select()
        .from(assessmentQuestionSnapshots)
        .where(eq(assessmentQuestionSnapshots.assessmentId, id));

      if (snaps.length === 0) {
        return res.status(400).json({ error: 'Cannot publish an assessment with zero questions.' });
      }

      const flagged = snaps.filter((s) => s.needsReview);
      if (flagged.length > 0 && !confirmNeedsReviewOverride) {
        return res.status(409).json({
          error: `${flagged.length} question(s) are still flagged for manual review. Verify them in the editor or confirm approval before publishing.`,
          flaggedCount: flagged.length,
        });
      }
    }

    const approverName = `${req.appUser?.firstName || ''} ${req.appUser?.lastName || ''}`.trim() || req.appUser?.email || 'Administrator';

    const [updated] = await db
      .update(onlineAssessments)
      .set({
        status,
        approvedBy: status === 'published' ? approverName : undefined,
        approvedAt: status === 'published' ? new Date() : undefined,
        updatedAt: new Date(),
      })
      .where(eq(onlineAssessments.id, id))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Assessment not found' });

    await db.insert(auditLogs).values({
      actorName: approverName,
      actorRole: req.appUser?.role || 'admin',
      action: `ASSESSMENT_STATUS_${status.toUpperCase()}`,
      targetEntity: 'online_assessments',
      details: `Assessment "${updated.title}" set to ${status}`,
      schoolId: req.appUser?.schoolId || 1,
    });

    return res.json({ assessment: updated });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to update status' });
  }
});

router.delete('/assessments/:id', authenticate, async (req: AuthRequest, res) => {
  try {
    if (!isAdminExec(req.appUser) && !isStaffOrAdmin(req.appUser)) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid ID' });

    const attempts = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(onlineAssessmentAttempts)
      .where(eq(onlineAssessmentAttempts.assessmentId, id));

    if ((attempts[0]?.count || 0) > 0) {
      return res.status(409).json({
        error: 'Cannot delete an assessment that already has student attempts. Please archive it instead to preserve academic records.',
      });
    }

    await db.delete(onlineAssessments).where(eq(onlineAssessments.id, id));
    return res.json({ success: true, id });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to delete assessment' });
  }
});

// ====================================================
// 5. STUDENT PORTAL CATALOGUE & STATUS COMPUTATION
// ====================================================
router.get('/student/catalogue', authenticate, async (req: AuthRequest, res) => {
  try {
    const student = await resolveStudentForRequest(req);
    const effectiveClass = student?.currentClass || req.appUser?.currentClass || '';
    const effectiveSchoolId = student?.schoolId || req.appUser?.schoolId || 1;
    const isStaffPreview = isStaffOrAdmin(req.appUser) && !student;

    const { categoryId, subjectId, session, term } = req.query;

    const allPublished = await db
      .select({
        id: onlineAssessments.id,
        title: onlineAssessments.title,
        categoryId: onlineAssessments.categoryId,
        categoryName: assessmentCategories.name,
        subjectId: onlineAssessments.subjectId,
        subjectName: subjects.name,
        targetClass: onlineAssessments.targetClass,
        session: onlineAssessments.session,
        term: onlineAssessments.term,
        instructions: onlineAssessments.instructions,
        durationMinutes: onlineAssessments.durationMinutes,
        totalMarks: onlineAssessments.totalMarks,
        opensAt: onlineAssessments.opensAt,
        closesAt: onlineAssessments.closesAt,
        maxAttempts: onlineAssessments.maxAttempts,
        randomiseQuestions: onlineAssessments.randomiseQuestions,
        randomiseOptions: onlineAssessments.randomiseOptions,
        poolCount: onlineAssessments.poolCount,
        allowStudentReview: onlineAssessments.allowStudentReview,
        publishMode: onlineAssessments.publishMode,
        status: onlineAssessments.status,
        schoolId: onlineAssessments.schoolId,
        createdAt: onlineAssessments.createdAt,
      })
      .from(onlineAssessments)
      .innerJoin(assessmentCategories, eq(onlineAssessments.categoryId, assessmentCategories.id))
      .innerJoin(subjects, eq(onlineAssessments.subjectId, subjects.id))
      .where(eq(onlineAssessments.status, 'published'))
      .orderBy(desc(onlineAssessments.createdAt));

    const snapCounts = await db
      .select({
        assessmentId: assessmentQuestionSnapshots.assessmentId,
        count: sql<number>`count(*)::int`,
      })
      .from(assessmentQuestionSnapshots)
      .groupBy(assessmentQuestionSnapshots.assessmentId);
    const snapMap = new Map<number, number>();
    snapCounts.forEach((s) => snapMap.set(s.assessmentId, s.count));

    const studentAttempts = student
      ? await db
          .select()
          .from(onlineAssessmentAttempts)
          .where(eq(onlineAssessmentAttempts.studentId, student.id))
          .orderBy(desc(onlineAssessmentAttempts.attemptNumber))
      : [];

    const now = new Date();

    let visible = allPublished.filter((a) => {
      if (a.schoolId && effectiveSchoolId && a.schoolId !== effectiveSchoolId) return false;
      if (!isStaffPreview && effectiveClass) {
        if (!matchesClass(effectiveClass, a.targetClass)) return false;
      }
      return true;
    });

    if (categoryId && categoryId !== 'all') visible = visible.filter((a) => a.categoryId === Number(categoryId));
    if (subjectId && subjectId !== 'all') visible = visible.filter((a) => a.subjectId === Number(subjectId));
    if (session && session !== 'all') visible = visible.filter((a) => a.session === session);
    if (term && term !== 'all') visible = visible.filter((a) => a.term === term);

    const enriched = visible.map((a) => {
      const myAttempts = studentAttempts.filter((att) => att.assessmentId === a.id);
      const inProgress = myAttempts.find((att) => att.status === 'in_progress');
      const submittedAttempts = myAttempts.filter((att) => att.status !== 'in_progress');
      const latestSubmitted = submittedAttempts[0] || null;
      const attemptsUsed = myAttempts.length;

      let computedStatus: string = 'Available';
      if (inProgress) {
        computedStatus = 'In Progress';
      } else if (a.opensAt && new Date(a.opensAt) > now) {
        computedStatus = 'Upcoming';
      } else if (a.closesAt && new Date(a.closesAt) < now && attemptsUsed === 0) {
        computedStatus = 'Closed';
      } else if (latestSubmitted) {
        if (latestSubmitted.status === 'pending_grading') {
          computedStatus = 'Pending Grading';
        } else if (latestSubmitted.status === 'graded' && latestSubmitted.isPublishedToStudent) {
          computedStatus = 'Completed';
        } else if (latestSubmitted.status === 'submitted' || !latestSubmitted.isPublishedToStudent) {
          computedStatus = 'Submitted';
        }
      } else if (a.closesAt && new Date(a.closesAt) < now) {
        computedStatus = 'Closed';
      }

      const rawQCount = snapMap.get(a.id) || 0;
      const effectiveQCount = a.poolCount && a.poolCount > 0 ? Math.min(a.poolCount, rawQCount) : rawQCount;

      return {
        ...a,
        totalMarks: Number(a.totalMarks),
        questionCount: effectiveQCount,
        computedStatus,
        attemptsUsed,
        canStartNewAttempt:
          !inProgress &&
          attemptsUsed < a.maxAttempts &&
          (!a.opensAt || new Date(a.opensAt) <= now) &&
          (!a.closesAt || new Date(a.closesAt) >= now),
        activeAttemptId: inProgress?.id || null,
        latestAttemptId: latestSubmitted?.id || null,
      };
    });

    const cats = await db.select().from(assessmentCategories).orderBy(asc(assessmentCategories.id));

    return res.json({
      assessments: enriched,
      categories: cats.map((c) => ({
        ...c,
        assessmentCount: enriched.filter((a) => a.categoryId === c.id).length,
      })),
      studentClass: effectiveClass,
      studentId: student?.id || null,
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to load assessment catalogue' });
  }
});

// ====================================================
// 6. START / RESUME ATTEMPT WITH PERSISTENT RANDOMISATION
// ====================================================
function selectQuestionsWithDistribution(
  allSnapshots: any[],
  poolCount: number | null,
  randomiseQuestions: boolean,
  distributionConfig: { byDifficulty?: Record<string, number>; byTopic?: Record<string, number> } | null
) {
  let pool = [...allSnapshots];
  const targetCount = poolCount && poolCount > 0 && poolCount < pool.length ? poolCount : pool.length;

  if (targetCount < pool.length) {
    const chosen: any[] = [];
    const chosenIds = new Set<number>();

    // Respect configured difficulty distribution if specified
    if (distributionConfig?.byDifficulty) {
      for (const [diff, reqCount] of Object.entries(distributionConfig.byDifficulty)) {
        const num = Number(reqCount) || 0;
        if (num <= 0) continue;
        const candidates = shuffleArray(
          pool.filter((q) => !chosenIds.has(q.id) && String(q.difficulty || '').toLowerCase() === diff.toLowerCase())
        );
        for (const c of candidates.slice(0, num)) {
          chosen.push(c);
          chosenIds.add(c.id);
        }
      }
    }

    // Respect configured topic distribution if specified
    if (distributionConfig?.byTopic) {
      for (const [topicName, reqCount] of Object.entries(distributionConfig.byTopic)) {
        const num = Number(reqCount) || 0;
        if (num <= 0 || chosen.length >= targetCount) continue;
        const candidates = shuffleArray(
          pool.filter(
            (q) =>
              !chosenIds.has(q.id) &&
              String(q.topic || '').toLowerCase().includes(topicName.toLowerCase())
          )
        );
        for (const c of candidates.slice(0, Math.min(num, targetCount - chosen.length))) {
          chosen.push(c);
          chosenIds.add(c.id);
        }
      }
    }

    // Fill remainder randomly from remaining pool
    if (chosen.length < targetCount) {
      const remainder = shuffleArray(pool.filter((q) => !chosenIds.has(q.id)));
      chosen.push(...remainder.slice(0, targetCount - chosen.length));
    }

    pool = randomiseQuestions ? shuffleArray(chosen) : chosen.sort((a, b) => a.orderIndex - b.orderIndex);
  } else {
    pool = randomiseQuestions ? shuffleArray(pool) : pool.sort((a, b) => a.orderIndex - b.orderIndex);
  }

  return pool;
}

router.post('/attempts/start', authenticate, async (req: AuthRequest, res) => {
  try {
    const assessmentId = Number(req.body.assessmentId);
    if (isNaN(assessmentId)) return res.status(400).json({ error: 'Valid assessmentId is required' });

    const student = await resolveStudentForRequest(req);
    if (!student) {
      return res.status(403).json({
        error: 'Only an authenticated student profile can start an online examination attempt.',
      });
    }

    const [assessment] = await db
      .select({
        id: onlineAssessments.id,
        title: onlineAssessments.title,
        categoryId: onlineAssessments.categoryId,
        categoryName: assessmentCategories.name,
        subjectId: onlineAssessments.subjectId,
        subjectName: subjects.name,
        targetClass: onlineAssessments.targetClass,
        session: onlineAssessments.session,
        term: onlineAssessments.term,
        instructions: onlineAssessments.instructions,
        durationMinutes: onlineAssessments.durationMinutes,
        totalMarks: onlineAssessments.totalMarks,
        opensAt: onlineAssessments.opensAt,
        closesAt: onlineAssessments.closesAt,
        maxAttempts: onlineAssessments.maxAttempts,
        randomiseQuestions: onlineAssessments.randomiseQuestions,
        randomiseOptions: onlineAssessments.randomiseOptions,
        poolCount: onlineAssessments.poolCount,
        distributionConfigJson: onlineAssessments.distributionConfigJson,
        allowStudentReview: onlineAssessments.allowStudentReview,
        publishMode: onlineAssessments.publishMode,
        status: onlineAssessments.status,
        schoolId: onlineAssessments.schoolId,
      })
      .from(onlineAssessments)
      .innerJoin(assessmentCategories, eq(onlineAssessments.categoryId, assessmentCategories.id))
      .innerJoin(subjects, eq(onlineAssessments.subjectId, subjects.id))
      .where(eq(onlineAssessments.id, assessmentId))
      .limit(1);

    if (!assessment) return res.status(404).json({ error: 'Assessment not found' });
    if (assessment.status !== 'published') {
      return res.status(403).json({ error: 'This assessment is not currently published.' });
    }
    if (!matchesClass(student.currentClass, assessment.targetClass)) {
      return res.status(403).json({ error: 'You are not enrolled in the target class for this assessment.' });
    }

    const now = new Date();
    if (assessment.opensAt && new Date(assessment.opensAt) > now) {
      return res.status(403).json({ error: 'This assessment has not opened yet.' });
    }

    // Check existing attempts for this student & assessment
    const existingAttempts = await db
      .select()
      .from(onlineAssessmentAttempts)
      .where(
        and(
          eq(onlineAssessmentAttempts.assessmentId, assessmentId),
          eq(onlineAssessmentAttempts.studentId, student.id)
        )
      )
      .orderBy(desc(onlineAssessmentAttempts.attemptNumber));

    let attempt = existingAttempts.find((a) => a.status === 'in_progress') || null;

    if (!attempt) {
      if (assessment.closesAt && new Date(assessment.closesAt) < now) {
        return res.status(403).json({ error: 'This assessment window has closed.' });
      }
      if (existingAttempts.length >= assessment.maxAttempts) {
        return res.status(403).json({
          error: `Attempt limit reached (${existingAttempts.length}/${assessment.maxAttempts}).`,
        });
      }

      const allSnapshots = await db
        .select()
        .from(assessmentQuestionSnapshots)
        .where(eq(assessmentQuestionSnapshots.assessmentId, assessmentId))
        .orderBy(asc(assessmentQuestionSnapshots.orderIndex));

      if (allSnapshots.length === 0) {
        return res.status(400).json({ error: 'This assessment contains no questions.' });
      }

      const distConfig = safeJsonParse(assessment.distributionConfigJson, null);
      const selected = selectQuestionsWithDistribution(
        allSnapshots,
        assessment.poolCount,
        assessment.randomiseQuestions,
        distConfig
      );

      // Build locked per-attempt question set & option order mapping!
      const assignedSpec = selected.map((snap) => {
        const rawOpts: Array<{ key: string; text: string; imageUrl?: string | null }> = safeJsonParse(
          snap.optionsJson,
          []
        );
        let optionMapping: Array<{ displayKey: string; canonicalKey: string; text: string; imageUrl?: string | null }> = [];
        if (snap.questionType === 'mcq' && rawOpts.length > 0) {
          const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
          const orderedOpts = assessment.randomiseOptions ? shuffleArray(rawOpts) : rawOpts;
          optionMapping = orderedOpts.map((opt, idx) => ({
            displayKey: letters[idx] || opt.key,
            canonicalKey: opt.key,
            text: opt.text,
            imageUrl: opt.imageUrl || null,
          }));
        } else if (snap.questionType === 'true_false') {
          optionMapping = [
            { displayKey: 'True', canonicalKey: 'True', text: 'True', imageUrl: null },
            { displayKey: 'False', canonicalKey: 'False', text: 'False', imageUrl: null },
          ];
        }
        return {
          snapshotId: snap.id,
          optionMapping,
        };
      });

      const totalAvailableMarks = selected.reduce((sum, q) => sum + (Number(q.marks) || 1), 0);
      const nextAttemptNumber = existingAttempts.length + 1;
      const startedAt = new Date();
      let expiresAt = new Date(startedAt.getTime() + assessment.durationMinutes * 60 * 1000);
      if (assessment.closesAt && new Date(assessment.closesAt) < expiresAt) {
        expiresAt = new Date(assessment.closesAt);
      }

      const idempotencyKey = `att_${assessmentId}_${student.id}_${nextAttemptNumber}_${crypto.randomUUID()}`;

      const [created] = await db
        .insert(onlineAssessmentAttempts)
        .values({
          assessmentId,
          studentId: student.id,
          attemptNumber: nextAttemptNumber,
          idempotencyKey,
          assignedQuestionsJson: JSON.stringify(assignedSpec),
          startedAt,
          expiresAt,
          status: 'in_progress',
          isPublishedToStudent: false,
          totalAvailableMarks: String(totalAvailableMarks),
          schoolId: student.schoolId || 1,
        })
        .returning();

      attempt = created;
    }

    // Rehydrate questions in the exact locked order and option shuffle saved on this attempt (never reveals correctAnswer!)
    const assignedSpec: Array<{
      snapshotId: number;
      optionMapping: Array<{ displayKey: string; canonicalKey: string; text: string; imageUrl?: string | null }>;
    }> = safeJsonParse(attempt.assignedQuestionsJson, []);

    const snapIds = assignedSpec.map((item) => item.snapshotId);
    const snapshotRows =
      snapIds.length > 0
        ? await db
            .select()
            .from(assessmentQuestionSnapshots)
            .where(inArray(assessmentQuestionSnapshots.id, snapIds))
        : [];
    const snapMap = new Map(snapshotRows.map((s) => [s.id, s]));

    const savedResponses = await db
      .select()
      .from(onlineAssessmentResponses)
      .where(eq(onlineAssessmentResponses.attemptId, attempt.id));
    const answerMap: Record<number, string> = {};
    savedResponses.forEach((r) => {
      if (r.studentAnswer !== null && r.studentAnswer !== undefined) {
        answerMap[r.questionSnapshotId] = r.studentAnswer;
      }
    });

    const sanitizedQuestions = assignedSpec
      .map((spec, idx) => {
        const snap = snapMap.get(spec.snapshotId);
        if (!snap) return null;
        return {
          snapshotId: snap.id,
          displayNumber: idx + 1,
          questionType: snap.questionType,
          topic: snap.topic,
          difficulty: snap.difficulty,
          marks: Number(snap.marks),
          questionText: snap.questionText,
          mediaUrl: snap.mediaUrl,
          options: spec.optionMapping.map((o) => ({
            key: o.displayKey,
            text: o.text,
            imageUrl: o.imageUrl || null,
          })),
        };
      })
      .filter(Boolean);

    const remainingSeconds = Math.max(
      0,
      Math.floor((new Date(attempt.expiresAt).getTime() - Date.now()) / 1000)
    );

    return res.json({
      attempt: {
        id: attempt.id,
        assessmentId: attempt.assessmentId,
        attemptNumber: attempt.attemptNumber,
        startedAt: attempt.startedAt,
        expiresAt: attempt.expiresAt,
        remainingSeconds,
        status: attempt.status,
      },
      assessment: {
        id: assessment.id,
        title: assessment.title,
        categoryName: assessment.categoryName,
        subjectName: assessment.subjectName,
        instructions: assessment.instructions,
        durationMinutes: assessment.durationMinutes,
        totalMarks: Number(assessment.totalMarks),
        allowStudentReview: assessment.allowStudentReview,
      },
      questions: sanitizedQuestions,
      savedAnswers: answerMap,
    });
  } catch (error: any) {
    console.error('Start attempt error:', error);
    return res.status(500).json({ error: error.message || 'Failed to start assessment attempt' });
  }
});

// Auto-save progress during active examination
router.post('/attempts/:attemptId/save', authenticate, async (req: AuthRequest, res) => {
  try {
    const attemptId = Number(req.params.attemptId);
    if (isNaN(attemptId)) return res.status(400).json({ error: 'Invalid attemptId' });

    const student = await resolveStudentForRequest(req);
    const [attempt] = await db
      .select()
      .from(onlineAssessmentAttempts)
      .where(eq(onlineAssessmentAttempts.id, attemptId))
      .limit(1);

    if (!attempt) return res.status(404).json({ error: 'Attempt not found' });
    if (student && attempt.studentId !== student.id && !isStaffOrAdmin(req.appUser)) {
      return res.status(403).json({ error: 'Access denied' });
    }
    if (attempt.status !== 'in_progress') {
      return res.status(409).json({ error: 'Attempt already submitted and locked against edits.' });
    }

    const answersPayload: Record<string, string> = req.body.answers || {};
    const assignedSpec: Array<{ snapshotId: number }> = safeJsonParse(attempt.assignedQuestionsJson, []);
    const validSnapIds = new Set(assignedSpec.map((s) => s.snapshotId));

    const snapRows =
      validSnapIds.size > 0
        ? await db
            .select({ id: assessmentQuestionSnapshots.id, marks: assessmentQuestionSnapshots.marks })
            .from(assessmentQuestionSnapshots)
            .where(inArray(assessmentQuestionSnapshots.id, Array.from(validSnapIds)))
        : [];
    const marksMap = new Map(snapRows.map((s) => [s.id, Number(s.marks) || 1]));

    for (const [qIdStr, val] of Object.entries(answersPayload)) {
      const qId = Number(qIdStr);
      if (!validSnapIds.has(qId)) continue;
      const ansText = val !== null && val !== undefined ? String(val) : '';
      const maxM = marksMap.get(qId) || 1;

      await pool.query(
        `INSERT INTO online_assessment_responses (attempt_id, question_snapshot_id, student_answer, max_marks, updated_at)
         VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
         ON CONFLICT (attempt_id, question_snapshot_id)
         DO UPDATE SET student_answer = EXCLUDED.student_answer, updated_at = CURRENT_TIMESTAMP;`,
        [attemptId, qId, ansText, maxM]
      );
    }

    return res.json({ saved: true, savedAt: new Date().toISOString() });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Auto-save failed' });
  }
});

// Idempotent, Transactional Submit & Automatic Grading
router.post('/attempts/:attemptId/submit', authenticate, async (req: AuthRequest, res) => {
  try {
    const attemptId = Number(req.params.attemptId);
    if (isNaN(attemptId)) return res.status(400).json({ error: 'Invalid attemptId' });

    const student = await resolveStudentForRequest(req);
    const { answers: finalAnswers } = req.body;

    const submissionResult = await db.transaction(async (tx) => {
      const [attempt] = await tx
        .select()
        .from(onlineAssessmentAttempts)
        .where(eq(onlineAssessmentAttempts.id, attemptId))
        .limit(1);

      if (!attempt) {
        return { errorStatus: 404, error: 'Attempt not found' };
      }
      if (student && attempt.studentId !== student.id && !isStaffOrAdmin(req.appUser)) {
        return { errorStatus: 403, error: 'Access denied' };
      }

      // Idempotent guard: if already submitted, return existing result safely without double processing
      if (attempt.status !== 'in_progress') {
        return { alreadySubmitted: true, attempt };
      }

      const [assessment] = await tx
        .select()
        .from(onlineAssessments)
        .where(eq(onlineAssessments.id, attempt.assessmentId))
        .limit(1);

      const assignedSpec: Array<{
        snapshotId: number;
        optionMapping: Array<{ displayKey: string; canonicalKey: string; text: string }>;
      }> = safeJsonParse(attempt.assignedQuestionsJson, []);

      const snapIds = assignedSpec.map((s) => s.snapshotId);
      const snapshots =
        snapIds.length > 0
          ? await tx
              .select()
              .from(assessmentQuestionSnapshots)
              .where(inArray(assessmentQuestionSnapshots.id, snapIds))
          : [];
      const snapMap = new Map(snapshots.map((s) => [s.id, s]));

      const existingResponses = await tx
        .select()
        .from(onlineAssessmentResponses)
        .where(eq(onlineAssessmentResponses.attemptId, attemptId));
      const ansMap: Record<number, string> = {};
      existingResponses.forEach((r) => {
        if (r.studentAnswer !== null && r.studentAnswer !== undefined) {
          ansMap[r.questionSnapshotId] = r.studentAnswer;
        }
      });

      if (finalAnswers && typeof finalAnswers === 'object') {
        for (const [k, v] of Object.entries(finalAnswers)) {
          const qId = Number(k);
          if (!isNaN(qId) && snapMap.has(qId) && v !== undefined && v !== null) {
            ansMap[qId] = String(v);
          }
        }
      }

      let objectiveMarks = 0;
      let totalAvailableMarks = 0;
      let hasManualSubjective = false;

      for (const spec of assignedSpec) {
        const snap = snapMap.get(spec.snapshotId);
        if (!snap) continue;

        const maxMarks = Number(snap.marks) || 1;
        totalAvailableMarks += maxMarks;
        const studentAnsRaw = (ansMap[snap.id] || '').trim();

        let isCorrect: boolean | null = null;
        let marksAwarded = 0;
        let autoGraded = false;

        if (snap.questionType === 'mcq') {
          autoGraded = true;
          // Reverse-map shuffled displayKey back to canonical key!
          const matchedOption = spec.optionMapping.find(
            (o) => o.displayKey.toUpperCase() === studentAnsRaw.toUpperCase()
          );
          const canonicalChosen = matchedOption ? matchedOption.canonicalKey : studentAnsRaw;
          const expected = (snap.correctAnswer || '').trim().toUpperCase();
          isCorrect = Boolean(canonicalChosen && expected && canonicalChosen.toUpperCase() === expected);
          marksAwarded = isCorrect ? maxMarks : 0;
          objectiveMarks += marksAwarded;
        } else if (snap.questionType === 'true_false') {
          autoGraded = true;
          const expected = (snap.correctAnswer || '').trim().toLowerCase();
          isCorrect = Boolean(studentAnsRaw && expected && studentAnsRaw.toLowerCase() === expected);
          marksAwarded = isCorrect ? maxMarks : 0;
          objectiveMarks += marksAwarded;
        } else if (snap.questionType === 'fill_blank' || snap.questionType === 'short_answer') {
          const acceptedList: string[] = [
            ...(snap.correctAnswer ? [snap.correctAnswer] : []),
            ...safeJsonParse<string[]>(snap.acceptedAnswersJson, []),
          ]
            .map((a) => a.trim())
            .filter(Boolean);

          if (acceptedList.length > 0) {
            autoGraded = true;
            isCorrect = acceptedList.some((acc) =>
              snap.caseSensitive
                ? studentAnsRaw === acc
                : studentAnsRaw.toLowerCase() === acc.toLowerCase()
            );
            marksAwarded = isCorrect ? maxMarks : 0;
            objectiveMarks += marksAwarded;
          } else {
            // No auto-grade key configured for short_answer -> queue for manual grading
            hasManualSubjective = true;
            autoGraded = false;
          }
        } else if (snap.questionType === 'essay') {
          hasManualSubjective = true;
          autoGraded = false;
        }

        // Upsert graded response inside transaction
        await tx
          .insert(onlineAssessmentResponses)
          .values({
            attemptId,
            questionSnapshotId: snap.id,
            studentAnswer: studentAnsRaw,
            isCorrect,
            marksAwarded: String(marksAwarded),
            maxMarks: String(maxMarks),
            autoGraded,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [onlineAssessmentResponses.attemptId, onlineAssessmentResponses.questionSnapshotId],
            set: {
              studentAnswer: studentAnsRaw,
              isCorrect,
              marksAwarded: String(marksAwarded),
              maxMarks: String(maxMarks),
              autoGraded,
              updatedAt: new Date(),
            },
          });
      }

      const submittedAt = new Date();
      const timeTakenSeconds = Math.max(
        1,
        Math.floor((submittedAt.getTime() - new Date(attempt.startedAt).getTime()) / 1000)
      );
      const finalStatus = hasManualSubjective ? 'pending_grading' : 'graded';
      const isPublishedToStudent =
        !hasManualSubjective && assessment?.publishMode !== 'after_approval';
      const percentage =
        totalAvailableMarks > 0
          ? Math.round((objectiveMarks / totalAvailableMarks) * 1000) / 10
          : 0;

      const [updatedAttempt] = await tx
        .update(onlineAssessmentAttempts)
        .set({
          submittedAt,
          timeTakenSeconds,
          status: finalStatus,
          isPublishedToStudent,
          objectiveMarks: String(objectiveMarks),
          subjectiveMarks: '0',
          totalMarksObtained: String(objectiveMarks),
          totalAvailableMarks: String(totalAvailableMarks),
          percentage: String(percentage),
          gradedAt: !hasManualSubjective ? submittedAt : null,
          gradedBy: !hasManualSubjective ? 'Auto-Grader' : null,
        })
        .where(eq(onlineAssessmentAttempts.id, attemptId))
        .returning();

      return { alreadySubmitted: false, attempt: updatedAttempt, assessment };
    });

    if ('error' in submissionResult) {
      return res.status(submissionResult.errorStatus || 400).json({ error: submissionResult.error });
    }

    const att = submissionResult.attempt;
    return res.json({
      success: true,
      alreadySubmitted: submissionResult.alreadySubmitted,
      result: {
        attemptId: att.id,
        status: att.status,
        isPublishedToStudent: att.isPublishedToStudent,
        objectiveMarks: Number(att.objectiveMarks),
        subjectiveMarks: Number(att.subjectiveMarks),
        totalMarksObtained: Number(att.totalMarksObtained),
        totalAvailableMarks: Number(att.totalAvailableMarks),
        percentage: Number(att.percentage),
        submittedAt: att.submittedAt,
        timeTakenSeconds: att.timeTakenSeconds,
      },
    });
  } catch (error: any) {
    console.error('Submit attempt error:', error);
    return res.status(500).json({ error: error.message || 'Failed to submit assessment' });
  }
});

// ====================================================
// 7. RESULTS MANAGEMENT, MANUAL GRADING & REVIEW
// ====================================================
router.get('/results', authenticate, async (req: AuthRequest, res) => {
  try {
    const isStaff = isStaffOrAdmin(req.appUser);
    const student = !isStaff ? await resolveStudentForRequest(req) : null;

    const { assessmentId, categoryId, subjectId, targetClass, session, term, search } = req.query;

    const rows = await db
      .select({
        id: onlineAssessmentAttempts.id,
        assessmentId: onlineAssessmentAttempts.assessmentId,
        assessmentTitle: onlineAssessments.title,
        categoryId: onlineAssessments.categoryId,
        categoryName: assessmentCategories.name,
        subjectId: onlineAssessments.subjectId,
        subjectName: subjects.name,
        targetClass: onlineAssessments.targetClass,
        session: onlineAssessments.session,
        term: onlineAssessments.term,
        allowStudentReview: onlineAssessments.allowStudentReview,
        studentId: onlineAssessmentAttempts.studentId,
        studentNumber: students.studentId,
        studentFirstName: students.firstName,
        studentMiddleName: students.middleName,
        studentSurname: students.surname,
        studentClass: students.currentClass,
        attemptNumber: onlineAssessmentAttempts.attemptNumber,
        startedAt: onlineAssessmentAttempts.startedAt,
        expiresAt: onlineAssessmentAttempts.expiresAt,
        submittedAt: onlineAssessmentAttempts.submittedAt,
        timeTakenSeconds: onlineAssessmentAttempts.timeTakenSeconds,
        status: onlineAssessmentAttempts.status,
        isPublishedToStudent: onlineAssessmentAttempts.isPublishedToStudent,
        objectiveMarks: onlineAssessmentAttempts.objectiveMarks,
        subjectiveMarks: onlineAssessmentAttempts.subjectiveMarks,
        totalMarksObtained: onlineAssessmentAttempts.totalMarksObtained,
        totalAvailableMarks: onlineAssessmentAttempts.totalAvailableMarks,
        percentage: onlineAssessmentAttempts.percentage,
        teacherFeedback: onlineAssessmentAttempts.teacherFeedback,
        gradedBy: onlineAssessmentAttempts.gradedBy,
        gradedAt: onlineAssessmentAttempts.gradedAt,
      })
      .from(onlineAssessmentAttempts)
      .innerJoin(onlineAssessments, eq(onlineAssessmentAttempts.assessmentId, onlineAssessments.id))
      .innerJoin(assessmentCategories, eq(onlineAssessments.categoryId, assessmentCategories.id))
      .innerJoin(subjects, eq(onlineAssessments.subjectId, subjects.id))
      .innerJoin(students, eq(onlineAssessmentAttempts.studentId, students.id))
      .orderBy(desc(onlineAssessmentAttempts.startedAt));

    let formatted = rows.map((r) => {
      const fullName = `${r.studentSurname}, ${[r.studentFirstName, r.studentMiddleName].filter(Boolean).join(' ')}`;
      return {
        ...r,
        studentName: fullName,
        objectiveMarks: Number(r.objectiveMarks),
        subjectiveMarks: Number(r.subjectiveMarks),
        totalMarksObtained: Number(r.totalMarksObtained),
        totalAvailableMarks: Number(r.totalAvailableMarks),
        percentage: Number(r.percentage),
      };
    });

    if (!isStaff) {
      if (!student) return res.json({ attempts: [], notStartedStudents: [] });
      formatted = formatted.filter((r) => r.studentId === student.id && r.status !== 'in_progress');
      // Hide exact score numbers if pending approval to publish!
      formatted = formatted.map((r) => {
        if (!r.isPublishedToStudent) {
          return {
            ...r,
            objectiveMarks: 0,
            subjectiveMarks: 0,
            totalMarksObtained: 0,
            percentage: 0,
          };
        }
        return r;
      });
    }

    if (assessmentId && assessmentId !== 'all') formatted = formatted.filter((r) => r.assessmentId === Number(assessmentId));
    if (categoryId && categoryId !== 'all') formatted = formatted.filter((r) => r.categoryId === Number(categoryId));
    if (subjectId && subjectId !== 'all') formatted = formatted.filter((r) => r.subjectId === Number(subjectId));
    if (targetClass && targetClass !== 'all') formatted = formatted.filter((r) => matchesClass(r.studentClass || r.targetClass, String(targetClass)));
    if (session && session !== 'all') formatted = formatted.filter((r) => r.session === session);
    if (term && term !== 'all') formatted = formatted.filter((r) => r.term === term);
    if (search && String(search).trim()) {
      const q = String(search).toLowerCase().trim();
      formatted = formatted.filter(
        (r) =>
          r.studentName.toLowerCase().includes(q) ||
          r.studentNumber.toLowerCase().includes(q) ||
          r.assessmentTitle.toLowerCase().includes(q)
      );
    }

    // If staff filtered by a specific assessmentId, also return students in targetClass who have NOT started
    let notStartedStudents: any[] = [];
    if (isStaff && assessmentId && assessmentId !== 'all') {
      const [ass] = await db
        .select()
        .from(onlineAssessments)
        .where(eq(onlineAssessments.id, Number(assessmentId)))
        .limit(1);
      if (ass) {
        const allSt = await db.select().from(students);
        const attemptedStudentIds = new Set(formatted.map((a) => a.studentId));
        notStartedStudents = allSt
          .filter((st) => !attemptedStudentIds.has(st.id) && matchesClass(st.currentClass, ass.targetClass))
          .map((st) => ({
            studentId: st.id,
            studentNumber: st.studentId,
            studentName: `${st.surname}, ${[st.firstName, st.middleName].filter(Boolean).join(' ')}`,
            currentClass: st.currentClass,
            status: 'Not Started',
          }));
      }
    }

    return res.json({ attempts: formatted, notStartedStudents });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to load assessment results' });
  }
});

// Detailed breakdown of a single attempt (questions, student answers, grading inputs/review)
router.get('/attempts/:attemptId/details', authenticate, async (req: AuthRequest, res) => {
  try {
    const attemptId = Number(req.params.attemptId);
    if (isNaN(attemptId)) return res.status(400).json({ error: 'Invalid attemptId' });

    const isStaff = isStaffOrAdmin(req.appUser);
    const student = !isStaff ? await resolveStudentForRequest(req) : null;

    const [attempt] = await db
      .select()
      .from(onlineAssessmentAttempts)
      .where(eq(onlineAssessmentAttempts.id, attemptId))
      .limit(1);
    if (!attempt) return res.status(404).json({ error: 'Attempt not found' });

    if (!isStaff) {
      if (!student || attempt.studentId !== student.id) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const [assessment] = await db
      .select({
        id: onlineAssessments.id,
        title: onlineAssessments.title,
        categoryName: assessmentCategories.name,
        subjectName: subjects.name,
        targetClass: onlineAssessments.targetClass,
        session: onlineAssessments.session,
        term: onlineAssessments.term,
        allowStudentReview: onlineAssessments.allowStudentReview,
        publishMode: onlineAssessments.publishMode,
      })
      .from(onlineAssessments)
      .innerJoin(assessmentCategories, eq(onlineAssessments.categoryId, assessmentCategories.id))
      .innerJoin(subjects, eq(onlineAssessments.subjectId, subjects.id))
      .where(eq(onlineAssessments.id, attempt.assessmentId))
      .limit(1);

    const [studentRow] = await db
      .select()
      .from(students)
      .where(eq(students.id, attempt.studentId))
      .limit(1);

    const assignedSpec: Array<{
      snapshotId: number;
      optionMapping: Array<{ displayKey: string; canonicalKey: string; text: string }>;
    }> = safeJsonParse(attempt.assignedQuestionsJson, []);
    const snapIds = assignedSpec.map((s) => s.snapshotId);

    const snaps =
      snapIds.length > 0
        ? await db
            .select()
            .from(assessmentQuestionSnapshots)
            .where(inArray(assessmentQuestionSnapshots.id, snapIds))
        : [];
    const snapMap = new Map(snaps.map((s) => [s.id, s]));

    const responses = await db
      .select()
      .from(onlineAssessmentResponses)
      .where(eq(onlineAssessmentResponses.attemptId, attemptId));
    const respMap = new Map(responses.map((r) => [r.questionSnapshotId, r]));

    const canRevealCorrectAnswers =
      isStaff || (attempt.isPublishedToStudent && assessment?.allowStudentReview && attempt.status !== 'in_progress');

    const items = assignedSpec
      .map((spec, idx) => {
        const snap = snapMap.get(spec.snapshotId);
        if (!snap) return null;
        const resp = respMap.get(snap.id);

        // Find the shuffled display key that matches the canonical correct answer
        let displayCorrectAnswer = snap.correctAnswer || '';
        if (snap.questionType === 'mcq' && spec.optionMapping.length > 0) {
          const matched = spec.optionMapping.find(
            (o) => o.canonicalKey.toUpperCase() === (snap.correctAnswer || '').toUpperCase()
          );
          if (matched) displayCorrectAnswer = matched.displayKey;
        }

        return {
          questionSnapshotId: snap.id,
          displayNumber: idx + 1,
          questionType: snap.questionType,
          topic: snap.topic,
          difficulty: snap.difficulty,
          marks: Number(snap.marks),
          questionText: snap.questionText,
          mediaUrl: snap.mediaUrl,
          options: spec.optionMapping.map((o) => ({ key: o.displayKey, text: o.text })),
          studentAnswer: resp?.studentAnswer || '',
          marksAwarded: Number(resp?.marksAwarded || 0),
          isCorrect: resp?.isCorrect ?? null,
          autoGraded: Boolean(resp?.autoGraded),
          teacherComment: resp?.teacherComment || '',
          correctAnswer: canRevealCorrectAnswers ? displayCorrectAnswer : null,
          acceptedAnswers: canRevealCorrectAnswers ? safeJsonParse(snap.acceptedAnswersJson, []) : null,
          explanation: canRevealCorrectAnswers ? snap.explanation : null,
        };
      })
      .filter(Boolean);

    return res.json({
      attempt: {
        ...attempt,
        objectiveMarks: Number(attempt.objectiveMarks),
        subjectiveMarks: Number(attempt.subjectiveMarks),
        totalMarksObtained: Number(attempt.totalMarksObtained),
        totalAvailableMarks: Number(attempt.totalAvailableMarks),
        percentage: Number(attempt.percentage),
      },
      assessment,
      student: studentRow
        ? {
            id: studentRow.id,
            studentId: studentRow.studentId,
            name: `${studentRow.surname}, ${[studentRow.firstName, studentRow.middleName].filter(Boolean).join(' ')}`,
            currentClass: studentRow.currentClass,
          }
        : null,
      canRevealCorrectAnswers,
      items,
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to load attempt details' });
  }
});

// Manual Subjective Grading & Feedback
router.post('/attempts/:attemptId/grade', authenticate, async (req: AuthRequest, res) => {
  try {
    if (!isStaffOrAdmin(req.appUser)) {
      return res.status(403).json({ error: 'Only teachers or administrators can grade assessments' });
    }
    const attemptId = Number(req.params.attemptId);
    if (isNaN(attemptId)) return res.status(400).json({ error: 'Invalid attemptId' });

    const { grades, teacherFeedback, publishToStudent } = req.body;
    // grades: Array<{ questionSnapshotId: number; marksAwarded: number; teacherComment?: string }>
    const graderName = `${req.appUser?.firstName || ''} ${req.appUser?.lastName || ''}`.trim() || req.appUser?.email || 'Teacher';

    const updated = await db.transaction(async (tx) => {
      const [attempt] = await tx
        .select()
        .from(onlineAssessmentAttempts)
        .where(eq(onlineAssessmentAttempts.id, attemptId))
        .limit(1);
      if (!attempt) return null;

      if (Array.isArray(grades)) {
        for (const g of grades) {
          const qId = Number(g.questionSnapshotId);
          if (isNaN(qId)) continue;
          const [snap] = await tx
            .select({ marks: assessmentQuestionSnapshots.marks })
            .from(assessmentQuestionSnapshots)
            .where(eq(assessmentQuestionSnapshots.id, qId))
            .limit(1);
          const maxM = Number(snap?.marks || 1);
          const awarded = Math.min(maxM, Math.max(0, Number(g.marksAwarded) || 0));

          await tx
            .insert(onlineAssessmentResponses)
            .values({
              attemptId,
              questionSnapshotId: qId,
              marksAwarded: String(awarded),
              maxMarks: String(maxM),
              isCorrect: awarded >= maxM * 0.5,
              autoGraded: false,
              teacherComment: g.teacherComment || '',
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: [onlineAssessmentResponses.attemptId, onlineAssessmentResponses.questionSnapshotId],
              set: {
                marksAwarded: String(awarded),
                isCorrect: awarded >= maxM * 0.5,
                teacherComment: g.teacherComment !== undefined ? g.teacherComment : undefined,
                updatedAt: new Date(),
              },
            });
        }
      }

      const allResponses = await tx
        .select()
        .from(onlineAssessmentResponses)
        .where(eq(onlineAssessmentResponses.attemptId, attemptId));

      let objectiveMarks = 0;
      let subjectiveMarks = 0;
      for (const r of allResponses) {
        const m = Number(r.marksAwarded) || 0;
        if (r.autoGraded) objectiveMarks += m;
        else subjectiveMarks += m;
      }
      const totalObtained = objectiveMarks + subjectiveMarks;
      const totalAvail = Number(attempt.totalAvailableMarks) || 1;
      const pct = Math.round((totalObtained / totalAvail) * 1000) / 10;

      const [savedAttempt] = await tx
        .update(onlineAssessmentAttempts)
        .set({
          objectiveMarks: String(objectiveMarks),
          subjectiveMarks: String(subjectiveMarks),
          totalMarksObtained: String(totalObtained),
          percentage: String(pct),
          teacherFeedback: teacherFeedback !== undefined ? teacherFeedback : attempt.teacherFeedback,
          status: 'graded',
          isPublishedToStudent:
            publishToStudent !== undefined ? Boolean(publishToStudent) : true,
          gradedBy: graderName,
          gradedAt: new Date(),
        })
        .where(eq(onlineAssessmentAttempts.id, attemptId))
        .returning();

      return savedAttempt;
    });

    if (!updated) return res.status(404).json({ error: 'Attempt not found' });
    return res.json({ success: true, attempt: updated });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to save grades' });
  }
});

// Publish or Withhold individual or batch attempt results
router.post('/attempts/:attemptId/publish', authenticate, async (req: AuthRequest, res) => {
  try {
    if (!isStaffOrAdmin(req.appUser)) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    const attemptId = Number(req.params.attemptId);
    const { publish } = req.body;
    const [updated] = await db
      .update(onlineAssessmentAttempts)
      .set({ isPublishedToStudent: Boolean(publish) })
      .where(eq(onlineAssessmentAttempts.id, attemptId))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Attempt not found' });
    return res.json({ success: true, attempt: updated });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to update publish status' });
  }
});

// ====================================================
// 8. ANALYTICS (REAL DATABASE DATA FOR STUDENT, ADMIN & TEACHER)
// ====================================================
router.get('/analytics/student', authenticate, async (req: AuthRequest, res) => {
  try {
    const student = await resolveStudentForRequest(req);
    if (!student) {
      return res.json({
        summary: { totalCompleted: 0, averagePercentage: 0, highestScore: 0, lowestScore: 0 },
        bySubject: [],
        byCategory: [],
        trendOverTime: [],
      });
    }

    const { categoryId, subjectId, session, term } = req.query;

    const rows = await db
      .select({
        id: onlineAssessmentAttempts.id,
        assessmentTitle: onlineAssessments.title,
        categoryId: onlineAssessments.categoryId,
        categoryName: assessmentCategories.name,
        subjectId: onlineAssessments.subjectId,
        subjectName: subjects.name,
        session: onlineAssessments.session,
        term: onlineAssessments.term,
        percentage: onlineAssessmentAttempts.percentage,
        totalMarksObtained: onlineAssessmentAttempts.totalMarksObtained,
        totalAvailableMarks: onlineAssessmentAttempts.totalAvailableMarks,
        submittedAt: onlineAssessmentAttempts.submittedAt,
        status: onlineAssessmentAttempts.status,
        isPublishedToStudent: onlineAssessmentAttempts.isPublishedToStudent,
      })
      .from(onlineAssessmentAttempts)
      .innerJoin(onlineAssessments, eq(onlineAssessmentAttempts.assessmentId, onlineAssessments.id))
      .innerJoin(assessmentCategories, eq(onlineAssessments.categoryId, assessmentCategories.id))
      .innerJoin(subjects, eq(onlineAssessments.subjectId, subjects.id))
      .where(
        and(
          eq(onlineAssessmentAttempts.studentId, student.id),
          eq(onlineAssessmentAttempts.isPublishedToStudent, true)
        )
      )
      .orderBy(asc(onlineAssessmentAttempts.submittedAt));

    let filtered = rows.filter((r) => r.status === 'graded' || r.status === 'submitted');
    if (categoryId && categoryId !== 'all') filtered = filtered.filter((r) => r.categoryId === Number(categoryId));
    if (subjectId && subjectId !== 'all') filtered = filtered.filter((r) => r.subjectId === Number(subjectId));
    if (session && session !== 'all') filtered = filtered.filter((r) => r.session === session);
    if (term && term !== 'all') filtered = filtered.filter((r) => r.term === term);

    const pcts = filtered.map((r) => Number(r.percentage));
    const totalCompleted = filtered.length;
    const averagePercentage =
      totalCompleted > 0 ? Math.round((pcts.reduce((a, b) => a + b, 0) / totalCompleted) * 10) / 10 : 0;
    const highestScore = totalCompleted > 0 ? Math.max(...pcts) : 0;
    const lowestScore = totalCompleted > 0 ? Math.min(...pcts) : 0;

    // Group by Subject
    const subAgg = new Map<string, { subject: string; total: number; count: number }>();
    filtered.forEach((r) => {
      const curr = subAgg.get(r.subjectName) || { subject: r.subjectName, total: 0, count: 0 };
      curr.total += Number(r.percentage);
      curr.count += 1;
      subAgg.set(r.subjectName, curr);
    });
    const bySubject = Array.from(subAgg.values()).map((s) => ({
      subject: s.subject,
      averagePercentage: Math.round((s.total / s.count) * 10) / 10,
      attempts: s.count,
    }));

    // Group by Category
    const catAgg = new Map<string, { category: string; total: number; count: number }>();
    filtered.forEach((r) => {
      const curr = catAgg.get(r.categoryName) || { category: r.categoryName, total: 0, count: 0 };
      curr.total += Number(r.percentage);
      curr.count += 1;
      catAgg.set(r.categoryName, curr);
    });
    const byCategory = Array.from(catAgg.values()).map((c) => ({
      category: c.category,
      averagePercentage: Math.round((c.total / c.count) * 10) / 10,
      count: c.count,
    }));

    const trendOverTime = filtered.map((r) => ({
      date: r.submittedAt ? new Date(r.submittedAt).toLocaleDateString() : '',
      title: r.assessmentTitle,
      subject: r.subjectName,
      percentage: Number(r.percentage),
    }));

    return res.json({
      summary: { totalCompleted, averagePercentage, highestScore, lowestScore },
      bySubject,
      byCategory,
      trendOverTime,
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to compute student analytics' });
  }
});

router.get('/analytics/admin', authenticate, async (req: AuthRequest, res) => {
  try {
    if (!isStaffOrAdmin(req.appUser)) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    const { targetClass, subjectId, categoryId, assessmentId, session, term } = req.query;

    const allAttempts = await db
      .select({
        id: onlineAssessmentAttempts.id,
        assessmentId: onlineAssessmentAttempts.assessmentId,
        assessmentTitle: onlineAssessments.title,
        categoryId: onlineAssessments.categoryId,
        categoryName: assessmentCategories.name,
        subjectId: onlineAssessments.subjectId,
        subjectName: subjects.name,
        targetClass: onlineAssessments.targetClass,
        session: onlineAssessments.session,
        term: onlineAssessments.term,
        studentId: onlineAssessmentAttempts.studentId,
        studentClass: students.currentClass,
        status: onlineAssessmentAttempts.status,
        percentage: onlineAssessmentAttempts.percentage,
        submittedAt: onlineAssessmentAttempts.submittedAt,
      })
      .from(onlineAssessmentAttempts)
      .innerJoin(onlineAssessments, eq(onlineAssessmentAttempts.assessmentId, onlineAssessments.id))
      .innerJoin(assessmentCategories, eq(onlineAssessments.categoryId, assessmentCategories.id))
      .innerJoin(subjects, eq(onlineAssessments.subjectId, subjects.id))
      .innerJoin(students, eq(onlineAssessmentAttempts.studentId, students.id));

    let filtered = allAttempts.filter((a) => a.status !== 'in_progress');
    if (assessmentId && assessmentId !== 'all') filtered = filtered.filter((a) => a.assessmentId === Number(assessmentId));
    if (categoryId && categoryId !== 'all') filtered = filtered.filter((a) => a.categoryId === Number(categoryId));
    if (subjectId && subjectId !== 'all') filtered = filtered.filter((a) => a.subjectId === Number(subjectId));
    if (targetClass && targetClass !== 'all') filtered = filtered.filter((a) => matchesClass(a.studentClass, String(targetClass)));
    if (session && session !== 'all') filtered = filtered.filter((a) => a.session === session);
    if (term && term !== 'all') filtered = filtered.filter((a) => a.term === term);

    const allStudents = await db.select().from(students);
    const matchingStudents =
      targetClass && targetClass !== 'all'
        ? allStudents.filter((s) => matchesClass(s.currentClass, String(targetClass)))
        : allStudents;

    const uniqueSubmitters = new Set(filtered.map((a) => a.studentId));
    const pcts = filtered.map((a) => Number(a.percentage));
    const classAverage =
      pcts.length > 0 ? Math.round((pcts.reduce((x, y) => x + y, 0) / pcts.length) * 10) / 10 : 0;
    const highestScore = pcts.length > 0 ? Math.max(...pcts) : 0;
    const lowestScore = pcts.length > 0 ? Math.min(...pcts) : 0;
    const completionRate =
      matchingStudents.length > 0
        ? Math.round((uniqueSubmitters.size / matchingStudents.length) * 1000) / 10
        : 0;
    const notSubmittedCount = Math.max(0, matchingStudents.length - uniqueSubmitters.size);

    // Subject Performance
    const subMap = new Map<string, { subject: string; sum: number; count: number; high: number; low: number }>();
    filtered.forEach((a) => {
      const p = Number(a.percentage);
      const curr = subMap.get(a.subjectName) || { subject: a.subjectName, sum: 0, count: 0, high: 0, low: 100 };
      curr.sum += p;
      curr.count += 1;
      curr.high = Math.max(curr.high, p);
      curr.low = Math.min(curr.low, p);
      subMap.set(a.subjectName, curr);
    });
    const subjectPerformance = Array.from(subMap.values()).map((s) => ({
      subject: s.subject,
      averagePercentage: Math.round((s.sum / s.count) * 10) / 10,
      highest: s.high,
      lowest: s.low,
      submissions: s.count,
    }));

    // Class Comparison
    const clsMap = new Map<string, { className: string; sum: number; count: number }>();
    filtered.forEach((a) => {
      const cName = a.studentClass || a.targetClass;
      const curr = clsMap.get(cName) || { className: cName, sum: 0, count: 0 };
      curr.sum += Number(a.percentage);
      curr.count += 1;
      clsMap.set(cName, curr);
    });
    const classComparison = Array.from(clsMap.values()).map((c) => ({
      className: c.className,
      averagePercentage: Math.round((c.sum / c.count) * 10) / 10,
      submissions: c.count,
    }));

    // Category Performance
    const catMap = new Map<string, { category: string; sum: number; count: number }>();
    filtered.forEach((a) => {
      const curr = catMap.get(a.categoryName) || { category: a.categoryName, sum: 0, count: 0 };
      curr.sum += Number(a.percentage);
      curr.count += 1;
      catMap.set(a.categoryName, curr);
    });
    const categoryPerformance = Array.from(catMap.values()).map((c) => ({
      category: c.category,
      averagePercentage: Math.round((c.sum / c.count) * 10) / 10,
      submissions: c.count,
    }));

    // Question-Level Item Analysis
    const attemptIds = filtered.map((a) => a.id);
    let questionAnalysis: any[] = [];
    if (attemptIds.length > 0) {
      const responses = await db
        .select({
          questionSnapshotId: onlineAssessmentResponses.questionSnapshotId,
          isCorrect: onlineAssessmentResponses.isCorrect,
          marksAwarded: onlineAssessmentResponses.marksAwarded,
          maxMarks: onlineAssessmentResponses.maxMarks,
          questionText: assessmentQuestionSnapshots.questionText,
          questionType: assessmentQuestionSnapshots.questionType,
          topic: assessmentQuestionSnapshots.topic,
          assessmentTitle: onlineAssessments.title,
        })
        .from(onlineAssessmentResponses)
        .innerJoin(
          assessmentQuestionSnapshots,
          eq(onlineAssessmentResponses.questionSnapshotId, assessmentQuestionSnapshots.id)
        )
        .innerJoin(
          onlineAssessments,
          eq(assessmentQuestionSnapshots.assessmentId, onlineAssessments.id)
        )
        .where(inArray(onlineAssessmentResponses.attemptId, attemptIds));

      const qAgg = new Map<
        number,
        {
          questionSnapshotId: number;
          questionText: string;
          questionType: string;
          topic: string;
          assessmentTitle: string;
          attempts: number;
          correctCount: number;
          totalMarksRatioSum: number;
        }
      >();

      responses.forEach((r) => {
        const curr = qAgg.get(r.questionSnapshotId) || {
          questionSnapshotId: r.questionSnapshotId,
          questionText: r.questionText,
          questionType: r.questionType,
          topic: r.topic || 'General',
          assessmentTitle: r.assessmentTitle,
          attempts: 0,
          correctCount: 0,
          totalMarksRatioSum: 0,
        };
        curr.attempts += 1;
        const maxM = Number(r.maxMarks) || 1;
        const awarded = Number(r.marksAwarded) || 0;
        if (r.isCorrect === true || awarded >= maxM * 0.5) curr.correctCount += 1;
        curr.totalMarksRatioSum += awarded / maxM;
        qAgg.set(r.questionSnapshotId, curr);
      });

      questionAnalysis = Array.from(qAgg.values())
        .map((q) => {
          const successRate =
            q.attempts > 0 ? Math.round((q.correctCount / q.attempts) * 1000) / 10 : 0;
          return {
            questionSnapshotId: q.questionSnapshotId,
            questionText: q.questionText,
            questionType: q.questionType,
            topic: q.topic,
            assessmentTitle: q.assessmentTitle,
            attempts: q.attempts,
            correctCount: q.correctCount,
            missedCount: q.attempts - q.correctCount,
            successRate,
            learningGapFlag: successRate < 50,
          };
        })
        .sort((a, b) => a.successRate - b.successRate);
    }

    return res.json({
      classSummary: {
        totalSubmissions: filtered.length,
        uniqueStudentsSubmitted: uniqueSubmitters.size,
        totalEligibleStudents: matchingStudents.length,
        notSubmittedCount,
        completionRate,
        classAverage,
        highestScore,
        lowestScore,
      },
      subjectPerformance,
      classComparison,
      categoryPerformance,
      questionAnalysis,
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to compute analytics' });
  }
});

export default router;
