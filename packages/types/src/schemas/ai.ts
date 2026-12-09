import { z } from 'zod';
import { Uuid } from './common';

// =============================================================================
// AI routes (apps/api/src/ai). Every field here becomes paid input tokens, so
// the bounds are cost bounds as much as validation.
// =============================================================================

// ~1.5 MB PDF once base64-encoded; the API's JSON body limit is 2 MB.
const MAX_PDF_BASE64_CHARS = 2_000_000;
const MAX_LESSON_TEXT_CHARS = 60_000;

export const GenerateQuizInput = z
  .object({
    content: z.string().min(1),
    count: z.number().int().min(1).max(30).default(10),
    contentType: z.enum(['text', 'pdf_base64']).default('text'),
  })
  .superRefine((v, ctx) => {
    const max = v.contentType === 'pdf_base64' ? MAX_PDF_BASE64_CHARS : MAX_LESSON_TEXT_CHARS;
    if (v.content.length > max) {
      ctx.addIssue({
        code: z.ZodIssueCode.too_big,
        maximum: max,
        type: 'string',
        inclusive: true,
        path: ['content'],
        message: v.contentType === 'pdf_base64' ? 'PDF is too large' : 'Lesson content is too long',
      });
    }
  });
export type GenerateQuizInput = z.infer<typeof GenerateQuizInput>;

export const ReportCardCommentInput = z.object({
  studentId: Uuid,
  termId: Uuid,
  teacherNotes: z.string().max(1000).optional(),
});
export type ReportCardCommentInput = z.infer<typeof ReportCardCommentInput>;

export const ProcessDocumentInput = z.object({ documentId: Uuid });
export type ProcessDocumentInput = z.infer<typeof ProcessDocumentInput>;

// The tutor page sends its whole conversation every turn. Rather than reject
// a long chat, keep only the most recent turns, each capped in length.
const TUTOR_HISTORY_TURNS = 12;
const TUTOR_TURN_CHARS = 4000;

export const TutorInput = z.object({
  question: z.string().trim().min(1).max(2000),
  documentIds: z.array(Uuid).max(20).optional(),
  conversationId: Uuid.optional(),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string() }))
    .default([])
    .transform((h) =>
      h
        .filter((m) => m.content.trim().length > 0)
        .slice(-TUTOR_HISTORY_TURNS)
        .map((m) => ({ role: m.role, content: m.content.slice(0, TUTOR_TURN_CHARS) })),
    ),
});
export type TutorInput = z.infer<typeof TutorInput>;

export const DetectPlagiarismInput = z.object({
  text: z.string().min(1).max(50_000),
});
export type DetectPlagiarismInput = z.infer<typeof DetectPlagiarismInput>;
