import { Pool } from 'pg';

export async function ensureTablesExist(pool: Pool) {
  try {
    const fastCheck = await pool.query(`
      SELECT
        to_regclass('public.assessment_categories') IS NOT NULL AS has_cats,
        to_regclass('public.question_bank_items') IS NOT NULL AS has_qbank,
        to_regclass('public.uploaded_assessment_docs') IS NOT NULL AS has_docs,
        to_regclass('public.online_assessments') IS NOT NULL AS has_ass,
        to_regclass('public.assessment_question_snapshots') IS NOT NULL AS has_snaps,
        to_regclass('public.online_assessment_attempts') IS NOT NULL AS has_atts,
        to_regclass('public.online_assessment_responses') IS NOT NULL AS has_resps,
        to_regclass('public.student_comments') IS NOT NULL AS has_comments,
        CASE
          WHEN to_regclass('public.assessment_categories') IS NOT NULL
          THEN (SELECT count(*)::int FROM assessment_categories)
          ELSE 0
        END AS cat_count
    `);
    const row = fastCheck.rows[0];
    if (
      row?.has_cats &&
      row?.has_qbank &&
      row?.has_docs &&
      row?.has_ass &&
      row?.has_snaps &&
      row?.has_atts &&
      row?.has_resps &&
      row?.has_comments &&
      (row?.cat_count || 0) >= 7
    ) {
      return;
    }
  } catch (_) {}

  const ddl = `
    CREATE TABLE IF NOT EXISTS schools (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      address TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      uid TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'teacher',
      school_id INTEGER REFERENCES schools(id),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS teachers (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) NOT NULL,
      teacher_id TEXT NOT NULL UNIQUE,
      phone TEXT,
      school_name TEXT NOT NULL,
      school_id INTEGER REFERENCES schools(id),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS academic_sessions (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      is_current BOOLEAN DEFAULT true,
      school_id INTEGER REFERENCES schools(id)
    );

    CREATE TABLE IF NOT EXISTS grading_rules (
      id SERIAL PRIMARY KEY,
      grade TEXT NOT NULL,
      min_score NUMERIC NOT NULL,
      max_score NUMERIC NOT NULL,
      remark TEXT NOT NULL,
      school_id INTEGER REFERENCES schools(id)
    );

    CREATE TABLE IF NOT EXISTS students (
      id SERIAL PRIMARY KEY,
      student_id TEXT NOT NULL UNIQUE,
      first_name TEXT NOT NULL,
      middle_name TEXT,
      surname TEXT NOT NULL,
      gender TEXT NOT NULL,
      date_of_birth TEXT,
      current_class TEXT NOT NULL,
      email TEXT,
      parent_name TEXT,
      parent_phone TEXT,
      school TEXT NOT NULL,
      session TEXT NOT NULL,
      password_hash TEXT,
      school_id INTEGER REFERENCES schools(id),
      registered_by_teacher_id INTEGER REFERENCES teachers(id),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      description TEXT,
      status TEXT DEFAULT 'active' NOT NULL,
      school_id INTEGER REFERENCES schools(id),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS questions (
      id SERIAL PRIMARY KEY,
      subject_id INTEGER REFERENCES subjects(id) NOT NULL,
      topic TEXT NOT NULL,
      class_level TEXT NOT NULL,
      difficulty TEXT DEFAULT 'Medium' NOT NULL,
      question_text TEXT NOT NULL,
      option_a TEXT NOT NULL,
      option_b TEXT NOT NULL,
      option_c TEXT NOT NULL,
      option_d TEXT NOT NULL,
      correct_answer TEXT NOT NULL,
      explanation TEXT NOT NULL,
      source TEXT DEFAULT 'manual' NOT NULL,
      created_by_teacher_id INTEGER REFERENCES teachers(id),
      school_id INTEGER REFERENCES schools(id),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quizzes (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      subject_id INTEGER REFERENCES subjects(id) NOT NULL,
      topic TEXT,
      target_class TEXT NOT NULL,
      duration_minutes INTEGER DEFAULT 30 NOT NULL,
      instructions TEXT,
      pass_mark INTEGER DEFAULT 50,
      total_marks INTEGER DEFAULT 100,
      status TEXT DEFAULT 'published' NOT NULL,
      created_by_teacher_id INTEGER REFERENCES teachers(id) NOT NULL,
      school_id INTEGER REFERENCES schools(id),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quiz_questions (
      id SERIAL PRIMARY KEY,
      quiz_id INTEGER REFERENCES quizzes(id) ON DELETE CASCADE NOT NULL,
      question_id INTEGER REFERENCES questions(id) ON DELETE CASCADE NOT NULL,
      order_index INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS quiz_assignments (
      id SERIAL PRIMARY KEY,
      quiz_id INTEGER REFERENCES quizzes(id) ON DELETE CASCADE NOT NULL,
      target_type TEXT NOT NULL,
      target_class TEXT,
      student_id INTEGER REFERENCES students(id),
      school_id INTEGER REFERENCES schools(id),
      assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quiz_attempts (
      id SERIAL PRIMARY KEY,
      quiz_id INTEGER REFERENCES quizzes(id) NOT NULL,
      student_id INTEGER REFERENCES students(id) NOT NULL,
      total_questions INTEGER NOT NULL,
      correct_answers INTEGER NOT NULL,
      wrong_answers INTEGER NOT NULL,
      score NUMERIC NOT NULL,
      percentage NUMERIC NOT NULL,
      time_taken_seconds INTEGER DEFAULT 0,
      answers_payload TEXT,
      submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assessments (
      id SERIAL PRIMARY KEY,
      student_id INTEGER REFERENCES students(id) NOT NULL,
      subject_id INTEGER REFERENCES subjects(id) NOT NULL,
      assessment_type TEXT NOT NULL,
      assessment_title TEXT NOT NULL,
      score NUMERIC NOT NULL,
      max_score NUMERIC DEFAULT 100 NOT NULL,
      percentage NUMERIC NOT NULL,
      grade TEXT NOT NULL,
      session TEXT NOT NULL,
      term TEXT NOT NULL,
      teacher_comment TEXT,
      teacher_id INTEGER REFERENCES teachers(id),
      quiz_attempt_id INTEGER REFERENCES quiz_attempts(id),
      school_id INTEGER REFERENCES schools(id),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ss3_mock_scores (
      id SERIAL PRIMARY KEY,
      student_id INTEGER REFERENCES students(id) NOT NULL,
      subject_id INTEGER REFERENCES subjects(id) NOT NULL,
      week_number INTEGER NOT NULL,
      mock_series_title TEXT NOT NULL,
      score NUMERIC NOT NULL,
      max_score NUMERIC DEFAULT 100 NOT NULL,
      percentage NUMERIC NOT NULL,
      grade TEXT NOT NULL,
      remark TEXT,
      term TEXT DEFAULT 'Second Term' NOT NULL,
      session TEXT DEFAULT '2026/2027' NOT NULL,
      exam_date TEXT,
      recorded_by_teacher_id INTEGER REFERENCES teachers(id),
      school_id INTEGER REFERENCES schools(id),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id SERIAL PRIMARY KEY,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_entity TEXT NOT NULL,
      details TEXT,
      school_id INTEGER REFERENCES schools(id),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id SERIAL PRIMARY KEY,
      reference_code TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL DEFAULT 'General Suggestion',
      priority TEXT NOT NULL DEFAULT 'Routine',
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      target_role TEXT DEFAULT 'Super Admin & Principal',
      status TEXT NOT NULL DEFAULT 'pending',
      executive_notes TEXT,
      forwarded_to_director BOOLEAN DEFAULT FALSE,
      forwarded_at TIMESTAMP,
      forwarded_by TEXT,
      forwarding_notes TEXT,
      school_id INTEGER REFERENCES schools(id),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      resolved_at TIMESTAMP
    );

    ALTER TABLE assessments ADD COLUMN IF NOT EXISTS quiz_attempt_id INTEGER REFERENCES quiz_attempts(id);
    ALTER TABLE assessments ADD COLUMN IF NOT EXISTS teacher_comment TEXT;
    ALTER TABLE assessments ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;

    ALTER TABLE ss3_mock_scores ADD COLUMN IF NOT EXISTS exam_date TEXT;
    ALTER TABLE ss3_mock_scores ADD COLUMN IF NOT EXISTS recorded_by_teacher_id INTEGER;
    ALTER TABLE ss3_mock_scores ADD COLUMN IF NOT EXISTS term TEXT DEFAULT 'Second Term';
    ALTER TABLE ss3_mock_scores ADD COLUMN IF NOT EXISTS session TEXT DEFAULT '2026/2027';

    ALTER TABLE complaints ADD COLUMN IF NOT EXISTS forwarded_to_director BOOLEAN DEFAULT FALSE;
    ALTER TABLE complaints ADD COLUMN IF NOT EXISTS forwarded_at TIMESTAMP;
    ALTER TABLE complaints ADD COLUMN IF NOT EXISTS forwarded_by TEXT;
    ALTER TABLE complaints ADD COLUMN IF NOT EXISTS forwarding_notes TEXT;

    ALTER TABLE teachers ADD COLUMN IF NOT EXISTS assigned_class TEXT;
    CREATE TABLE IF NOT EXISTS class_teachers (
      id SERIAL PRIMARY KEY,
      class_name TEXT NOT NULL,
      teacher_id TEXT NOT NULL,
      teacher_name TEXT NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    ALTER TABLE users ADD COLUMN IF NOT EXISTS photo_url TEXT;
    ALTER TABLE teachers ADD COLUMN IF NOT EXISTS photo_url TEXT;
    ALTER TABLE students ADD COLUMN IF NOT EXISTS photo_url TEXT;

    CREATE TABLE IF NOT EXISTS profile_photos (
      id SERIAL PRIMARY KEY,
      user_type TEXT NOT NULL,
      identifier TEXT NOT NULL UNIQUE,
      photo_url TEXT NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_profile_photos_identifier ON profile_photos(identifier);

    CREATE TABLE IF NOT EXISTS student_comments (
      id SERIAL PRIMARY KEY,
      student_id TEXT NOT NULL,
      class_teacher_comment TEXT DEFAULT '',
      principal_comment TEXT DEFAULT '',
      term TEXT DEFAULT 'First Term',
      session TEXT DEFAULT '2026/2027',
      teacher_name TEXT DEFAULT 'Class Teacher',
      principal_name TEXT DEFAULT 'School Principal',
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT uq_student_comments UNIQUE (student_id, term, session)
    );
    CREATE INDEX IF NOT EXISTS idx_student_comments_student_id ON student_comments(student_id);
    CREATE INDEX IF NOT EXISTS idx_student_comments_term_session ON student_comments(term, session);

    -- Assessment, Online Examination & Question Bank Module Tables
    CREATE TABLE IF NOT EXISTS assessment_categories (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      description TEXT,
      is_default BOOLEAN DEFAULT FALSE NOT NULL,
      school_id INTEGER REFERENCES schools(id),
      created_by TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS question_bank_items (
      id SERIAL PRIMARY KEY,
      subject_id INTEGER REFERENCES subjects(id) NOT NULL,
      class_level TEXT NOT NULL,
      topic TEXT NOT NULL DEFAULT 'General',
      difficulty TEXT NOT NULL DEFAULT 'Medium',
      question_type TEXT NOT NULL DEFAULT 'mcq',
      marks NUMERIC NOT NULL DEFAULT 1,
      question_text TEXT NOT NULL,
      options_json TEXT,
      correct_answer TEXT,
      accepted_answers_json TEXT,
      case_sensitive BOOLEAN DEFAULT FALSE NOT NULL,
      explanation TEXT,
      media_url TEXT,
      source TEXT NOT NULL DEFAULT 'manual',
      extraction_confidence TEXT DEFAULT 'high',
      created_by_user_id INTEGER,
      created_by_name TEXT,
      school_id INTEGER REFERENCES schools(id),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_qbank_subject_class ON question_bank_items(subject_id, class_level);
    CREATE INDEX IF NOT EXISTS idx_qbank_type_diff ON question_bank_items(question_type, difficulty);

    CREATE TABLE IF NOT EXISTS uploaded_assessment_docs (
      id SERIAL PRIMARY KEY,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      extracted_text TEXT,
      extracted_images_json TEXT,
      extraction_status TEXT NOT NULL DEFAULT 'completed',
      low_confidence_count INTEGER DEFAULT 0 NOT NULL,
      uploaded_by_user_id INTEGER,
      school_id INTEGER REFERENCES schools(id),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS online_assessments (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      category_id INTEGER REFERENCES assessment_categories(id) NOT NULL,
      subject_id INTEGER REFERENCES subjects(id) NOT NULL,
      target_class TEXT NOT NULL,
      session TEXT NOT NULL DEFAULT '2026/2027',
      term TEXT NOT NULL DEFAULT 'First Term',
      instructions TEXT,
      duration_minutes INTEGER NOT NULL DEFAULT 30,
      total_marks NUMERIC NOT NULL DEFAULT 100,
      opens_at TIMESTAMP,
      closes_at TIMESTAMP,
      max_attempts INTEGER NOT NULL DEFAULT 1,
      randomise_questions BOOLEAN DEFAULT FALSE NOT NULL,
      randomise_options BOOLEAN DEFAULT FALSE NOT NULL,
      pool_count INTEGER,
      distribution_config_json TEXT,
      allow_student_review BOOLEAN DEFAULT TRUE NOT NULL,
      publish_mode TEXT NOT NULL DEFAULT 'immediate',
      status TEXT NOT NULL DEFAULT 'draft',
      approved_by TEXT,
      approved_at TIMESTAMP,
      source_doc_id INTEGER REFERENCES uploaded_assessment_docs(id),
      created_by_user_id INTEGER,
      created_by_name TEXT,
      school_id INTEGER REFERENCES schools(id),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_online_assessments_status_class ON online_assessments(status, target_class);
    CREATE INDEX IF NOT EXISTS idx_online_assessments_cat_sub ON online_assessments(category_id, subject_id);

    CREATE TABLE IF NOT EXISTS assessment_question_snapshots (
      id SERIAL PRIMARY KEY,
      assessment_id INTEGER REFERENCES online_assessments(id) ON DELETE CASCADE NOT NULL,
      source_bank_question_id INTEGER,
      order_index INTEGER NOT NULL DEFAULT 0,
      question_type TEXT NOT NULL DEFAULT 'mcq',
      topic TEXT DEFAULT 'General',
      difficulty TEXT DEFAULT 'Medium',
      marks NUMERIC NOT NULL DEFAULT 1,
      question_text TEXT NOT NULL,
      options_json TEXT,
      correct_answer TEXT,
      accepted_answers_json TEXT,
      case_sensitive BOOLEAN DEFAULT FALSE NOT NULL,
      explanation TEXT,
      media_url TEXT,
      needs_review BOOLEAN DEFAULT FALSE NOT NULL,
      extraction_confidence TEXT DEFAULT 'high',
      review_note TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_snapshots_assessment ON assessment_question_snapshots(assessment_id, order_index);

    CREATE TABLE IF NOT EXISTS online_assessment_attempts (
      id SERIAL PRIMARY KEY,
      assessment_id INTEGER REFERENCES online_assessments(id) NOT NULL,
      student_id INTEGER REFERENCES students(id) NOT NULL,
      attempt_number INTEGER NOT NULL DEFAULT 1,
      idempotency_key TEXT NOT NULL UNIQUE,
      assigned_questions_json TEXT NOT NULL,
      started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      submitted_at TIMESTAMP,
      time_taken_seconds INTEGER DEFAULT 0 NOT NULL,
      status TEXT NOT NULL DEFAULT 'in_progress',
      is_published_to_student BOOLEAN DEFAULT FALSE NOT NULL,
      objective_marks NUMERIC NOT NULL DEFAULT 0,
      subjective_marks NUMERIC NOT NULL DEFAULT 0,
      total_marks_obtained NUMERIC NOT NULL DEFAULT 0,
      total_available_marks NUMERIC NOT NULL DEFAULT 0,
      percentage NUMERIC NOT NULL DEFAULT 0,
      teacher_feedback TEXT,
      graded_by TEXT,
      graded_at TIMESTAMP,
      school_id INTEGER REFERENCES schools(id)
    );
    CREATE INDEX IF NOT EXISTS idx_attempts_assessment_student ON online_assessment_attempts(assessment_id, student_id);
    CREATE INDEX IF NOT EXISTS idx_attempts_student_status ON online_assessment_attempts(student_id, status);

    CREATE TABLE IF NOT EXISTS online_assessment_responses (
      id SERIAL PRIMARY KEY,
      attempt_id INTEGER REFERENCES online_assessment_attempts(id) ON DELETE CASCADE NOT NULL,
      question_snapshot_id INTEGER REFERENCES assessment_question_snapshots(id) ON DELETE CASCADE NOT NULL,
      student_answer TEXT,
      is_correct BOOLEAN,
      marks_awarded NUMERIC NOT NULL DEFAULT 0,
      max_marks NUMERIC NOT NULL DEFAULT 1,
      auto_graded BOOLEAN DEFAULT FALSE NOT NULL,
      teacher_comment TEXT,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      CONSTRAINT uq_online_attempt_response UNIQUE (attempt_id, question_snapshot_id)
    );
  `;

  try {
    await pool.query(ddl);
  } catch (err: any) {
    if (err?.code === '42501' || err?.message?.includes('permission denied')) {
      console.warn('Note: DDL privilege restricted. Continuing with existing tables.');
    } else {
      console.warn('ensureTablesExist warning:', err.message);
    }
  }

  // Ensure default Assessment Categories exist
  const defaultCategories = [
    { name: 'Holiday Assessment', slug: 'holiday-assessment', description: 'Holiday and vacation take-home online assessments' },
    { name: 'Revision Test', slug: 'revision-test', description: 'Topic and syllabus revision assessments' },
    { name: 'Weekly Test', slug: 'weekly-test', description: 'Continuous weekly subject tests' },
    { name: 'First Term Examination', slug: 'first-term-examination', description: 'First term formal online examination' },
    { name: 'Second Term Examination', slug: 'second-term-examination', description: 'Second term formal online examination' },
    { name: 'Third Term Examination', slug: 'third-term-examination', description: 'Third term promotion examination' },
    { name: 'Mock Examination', slug: 'mock-examination', description: 'Preparatory mock examinations' },
  ];

  for (const cat of defaultCategories) {
    try {
      await pool.query(
        `INSERT INTO assessment_categories (name, slug, description, is_default, school_id, created_by)
         VALUES ($1, $2, $3, true, 1, 'System')
         ON CONFLICT (slug) DO NOTHING;`,
        [cat.name, cat.slug, cat.description]
      );
    } catch (_) {}
  }

  // Ensure ALL baseline subjects exist (especially Christian Religious Studies 'CRS')
  const baselineSubjects = [
    { name: 'Mathematics', code: 'MTH', description: 'Core Mathematics & Numeracy' },
    { name: 'English Language', code: 'ENG', description: 'Grammar, Comprehension, & Composition' },
    { name: 'Biology', code: 'BIO', description: 'Life Sciences and Living Organisms' },
    { name: 'Physics', code: 'PHY', description: 'Mechanics, Energy, and Physical World' },
    { name: 'Chemistry', code: 'CHM', description: 'Matter, Reactions, and Organic Chemistry' },
    { name: 'Digital Technology', code: 'DGT', description: 'Computing, Digital Systems, & Innovation' },
    { name: 'ICT', code: 'ICT', description: 'Information & Communications Technology' },
    { name: 'Basic Science', code: 'BSC', description: 'Foundational Integrated Sciences' },
    { name: 'Economics', code: 'ECO', description: 'Micro & Macroeconomics, Markets, and Trade' },
    { name: 'Civic Education', code: 'CIV', description: 'Civic Responsibilities & Ethics' },
    { name: 'Government', code: 'GOV', description: 'Political Institutions & Governance' },
    { name: 'Literature in English', code: 'LIT', description: 'Prose, Drama, & Poetry' },
    { name: 'Commerce', code: 'COM', description: 'Business & Commercial Studies' },
    { name: 'Agricultural Science', code: 'AGR', description: 'Crop & Animal Production' },
    { name: 'Geography', code: 'GEO', description: 'Earth, Environment, and Spatial Studies' },
    { name: 'Further Mathematics', code: 'FMTH', description: 'Advanced Pure & Applied Mathematics' },
    { name: 'Financial Accounting', code: 'ACC', description: 'Bookkeeping and Financial Reporting' },
    { name: 'Christian Religious Studies', code: 'CRS', description: 'Biblical Studies & Christian Ethics' },
    { name: 'Islamic Religious Studies', code: 'IRS', description: 'Quranic Studies & Islamic Ethics' },
  ];

  for (const s of baselineSubjects) {
    try {
      await pool.query(
        `INSERT INTO subjects (name, code, description, status, school_id)
         VALUES ($1, $2, $3, 'active', 1)
         ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description;`,
        [s.name, s.code, s.description]
      );
    } catch (_) {
      try {
        await pool.query(
          `INSERT INTO subjects (name, code, description, status, school_id)
           SELECT $1, $2, $3, 'active', 1
           WHERE NOT EXISTS (SELECT 1 FROM subjects WHERE code = $2 OR LOWER(name) = LOWER($1));`,
          [s.name, s.code, s.description]
        );
      } catch (insertErr: any) {
        // Ignored if table or constraint issue
      }
    }
  }
}
