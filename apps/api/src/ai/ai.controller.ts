import {
  Controller, Post, Body, Res, UseGuards, Get, Query, NotFoundException, ForbiddenException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { LIMITS } from '../common/throttle/limits';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { randomUUID } from 'crypto';
import type { Response } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { AccessToken, CurrentUser } from '../common/decorators/current-user.decorator';
import { FeatureGuard } from '../common/guards/feature.guard';
import { RequireModule } from '../common/decorators/require-module.decorator';
import { AiService } from './ai.service';
import { AiBudgetService } from './ai-budget.service';
import { SupabaseService } from '../supabase/supabase.service';
import { fetchAttendanceRateInputs } from '../attendance/fetchers';
import {
  calculateAttendanceRate,
  GenerateQuizInput, ReportCardCommentInput, ProcessDocumentInput, TutorInput, DetectPlagiarismInput,
} from '@school-manager/types';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';

@ApiTags('ai')
@ApiBearerAuth()
@UseGuards(AuthGuard, FeatureGuard)
@Throttle(LIMITS.ai)
@Controller('ai')
export class AiController {
  constructor(
    private readonly ai: AiService,
    private readonly supabase: SupabaseService,
    private readonly budget: AiBudgetService,
  ) {}

  /**
   * The caller's users.id + school_id, for metering. AI spend is billed to a
   * school, so a schoolless account (e.g. SUPER_ADMIN) can't use AI routes.
   */
  private async caller(token: string): Promise<{ schoolId: string; userId: string }> {
    const row = await this.supabase.currentUserRow(token, 'id, school_id');
    if (!row?.school_id) throw new ForbiddenException('No school associated with this account');
    return { schoolId: row.school_id as string, userId: row.id as string };
  }

  // ── Quiz generation ──────────────────────────────────────────

  @ApiOperation({ summary: 'Generate quiz questions from text or PDF (base64)' })
  @RequireModule('ai_quiz_generation')
  @Post('generate-quiz')
  async generateQuiz(
    @AccessToken() token: string,
    @Body(new ZodValidationPipe(GenerateQuizInput)) body: GenerateQuizInput,
  ) {
    const questions = await this.ai.generateQuizQuestions(
      body.content,
      body.count,
      body.contentType,
      await this.caller(token),
    );
    return { questions };
  }

  // ── Report card comment ──────────────────────────────────────

  @ApiOperation({ summary: 'Draft a report-card comment from student data' })
  @RequireModule('ai_report_comments')
  @Post('report-card-comment')
  async reportCardComment(
    @AccessToken() token: string,
    @Body(new ZodValidationPipe(ReportCardCommentInput)) body: ReportCardCommentInput,
  ) {
    const ctx = await this.caller(token);
    const client = this.supabase.forUser(token);

    // RLS-scoped (students_select): only resolves for this school's ADMIN/
    // TEACHER, the student themself, or their guardian — a cross-school
    // studentId simply won't resolve.
    const { data: studentRow } = await client
      .from('students')
      .select('user:users!user_id(full_name)')
      .eq('id', body.studentId)
      .maybeSingle();
    if (!studentRow) throw new NotFoundException('Student not found');

    const studentName = (studentRow.user as unknown as { full_name: string }[])?.[0]?.full_name ?? 'Student';

    // Fetch grade averages for this term
    const { data: assessments } = await client
      .from('assessments')
      .select('id, max_marks, subject:subjects!subject_id(name)')
      .eq('term_id', body.termId);

    const aIds = (assessments ?? []).map((a) => a.id);
    const { data: grades } = aIds.length
      ? await client.from('grades').select('assessment_id, score').eq('student_id', body.studentId).in('assessment_id', aIds)
      : { data: [] };

    const gradeMap = Object.fromEntries((grades ?? []).map((g) => [g.assessment_id, g.score]));

    // Compute per-subject average
    const subjectMap: Record<string, { sum: number; count: number; name: string }> = {};
    for (const a of assessments ?? []) {
      const subName = (a.subject as unknown as { name: string }[])?.[0]?.name ?? 'Unknown';
      if (!subjectMap[subName]) subjectMap[subName] = { sum: 0, count: 0, name: subName };
      const score = gradeMap[a.id];
      if (score != null && a.max_marks > 0) {
        subjectMap[subName]!.sum += (score / a.max_marks) * 100;
        subjectMap[subName]!.count++;
      }
    }
    const subjectAverages = Object.values(subjectMap)
      .filter((s) => s.count > 0)
      .map((s) => ({ subject: s.name, avg: s.sum / s.count }));

    // Fetch attendance for the term
    const { data: termRow } = await client.from('terms').select('start_date, end_date').eq('id', body.termId).maybeSingle();
    let attendanceRate: number | null = null;
    if (termRow) {
      const input = await fetchAttendanceRateInputs(client, this.supabase.admin, {
        studentIds: [body.studentId],
        startDate: termRow.start_date,
        endDate: termRow.end_date,
      });
      const result = calculateAttendanceRate(input);
      attendanceRate = result.total_school_days > 0 ? result.attendance_rate : null;
    }

    const comment = await this.ai.generateReportCardComment({
      studentName,
      subjectAverages,
      attendanceRate,
      teacherNotes: body.teacherNotes,
    }, ctx);

    return { comment };
  }

  // ── Document processing (extract + chunk for tutor retrieval) ─

  @ApiOperation({ summary: 'Extract text from an uploaded document and chunk it for AI tutor retrieval' })
  @RequireModule('ai_tutor')
  @Post('process-document')
  async processDocument(
    @AccessToken() token: string,
    @Body(new ZodValidationPipe(ProcessDocumentInput)) body: ProcessDocumentInput,
  ) {
    const { userId } = await this.caller(token);
    const client = this.supabase.forUser(token);

    // RLS-scoped (docs_select): only resolves for a document in the caller's
    // own school — no ownership check needed beyond letting RLS decide.
    const { data: doc } = await client
      .from('documents')
      .select('id, school_id, storage_path, title')
      .eq('id', body.documentId)
      .maybeSingle();
    if (!doc) throw new NotFoundException('Document not found');

    // Chunk insertion needs the service-role client — chunks_insert RLS
    // requires ADMIN/TEACHER, but docs_select also permits STUDENT/PARENT,
    // so this stays on `admin` now that ownership is already verified above.
    const chunked = await this.ai.extractAndChunkDocument(doc.id, doc.school_id, doc.storage_path, doc.title, userId);
    return { chunked };
  }

  // ── AI Tutor (streaming SSE) ─────────────────────────────────

  @ApiOperation({ summary: 'Stream an AI tutor response grounded in school documents' })
  @RequireModule('ai_tutor')
  @Post('tutor')
  async tutor(
    @CurrentUser() user: { id: string },
    @AccessToken() token: string,
    @Body(new ZodValidationPipe(TutorInput)) body: TutorInput,
    @Res() res: Response,
  ) {
    const { data: userRow } = await this.supabase.admin
      .from('users')
      .select('id, school_id')
      .eq('auth_id', user.id)
      .maybeSingle();
    if (!userRow?.school_id) {
      throw new ForbiddenException('No school associated with this account');
    }

    // Retrieve relevant curriculum chunks via full-text search — real RAG,
    // not just document titles. Fail-closed: always scoped by school_id,
    // never an unscoped query.
    //
    // SA-16 (security audit 2026-11): read through the CALLER's client, not
    // service-role. chunks_select (migration 098) only returns chunks whose
    // parent document the caller can see under docs_select (per-document
    // scope + soft delete), so a student's tutor never quotes staff-only,
    // other-class or deleted documents.
    let chunksQuery = this.supabase.forUser(token)
      .from('document_chunks')
      .select('content, document_id, document:documents(title)')
      .eq('school_id', userRow.school_id)
      .textSearch('content', body.question, { type: 'plain', config: 'english' })
      .limit(8);

    if (body.documentIds?.length) {
      chunksQuery = chunksQuery.in('document_id', body.documentIds);
    }

    const { data: chunks } = await chunksQuery;

    const documents = (chunks ?? []).map((c) => ({
      title: (c.document as unknown as { title: string }[])?.[0]?.title ?? 'Untitled document',
      content: c.content as string,
    }));
    const documentTitles = [...new Set(documents.map((d) => d.title))];

    // Checked before the SSE stream opens, so an exhausted budget comes back
    // as a normal 429 the tutor page can show, not a mid-stream error.
    await this.budget.assertWithinBudget(userRow.school_id);

    await this.ai.streamTutorResponse(
      body.question,
      documents,
      body.history,
      res,
      {
        schoolId: userRow.school_id,
        studentId: userRow.id,
        conversationId: body.conversationId ?? randomUUID(),
        documentTitles,
      },
    );
  }

  // ── Plagiarism detection ─────────────────────────────────────

  @ApiOperation({ summary: 'Detect AI-generated content or plagiarism in a submission' })
  @RequireModule('ai_plagiarism_detection')
  @Post('detect-plagiarism')
  async detectPlagiarism(
    @AccessToken() token: string,
    @Body(new ZodValidationPipe(DetectPlagiarismInput)) body: DetectPlagiarismInput,
  ) {
    return this.ai.detectPlagiarism(body.text, await this.caller(token));
  }
}
