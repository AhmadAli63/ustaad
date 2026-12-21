'use client';
import { Check, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

export type QuizData = { topic: string; questions: { q: string; options: string[] | null; answer: string; explanation: string }[] };

const norm = (s: string) => s.trim().toLowerCase().replace(/^[a-d][).]\s*/, '');

export function QuizWidget({ quiz, offeringId, onSubmitted }: { quiz: QuizData; offeringId: string; onSubmitted?: (summary: string) => void }) {
  const [answers, setAnswers] = useState<string[]>(quiz.questions.map(() => ''));
  const [done, setDone] = useState(false);
  const results = quiz.questions.map((q, i) => (q.options ? norm(answers[i]!) === norm(q.answer) : null));

  async function submit() {
    setDone(true);
    const graded = quiz.questions.map((q, i) => ({
      q: q.q,
      options: q.options ?? undefined,
      answer: q.answer,
      userAnswer: answers[i] ?? '',
      // short answers are self-marked later by the tutor; count them correct only if they match closely
      correct: results[i] ?? norm(answers[i]!) === norm(q.answer),
    }));
    try {
      const { attempt } = await api<{ attempt: { score: number } }>('/quiz/attempts', {
        method: 'POST',
        body: { offeringId, topic: quiz.topic, source: 'tutor', questions: graded },
      });
      toast.success(`Saved: ${attempt.score}%`);
      onSubmitted?.(
        `My quiz answers on ${quiz.topic}:\n` +
          graded.map((g, i) => `${i + 1}. ${g.userAnswer || '(blank)'}${g.options ? (g.correct ? ' ✓' : ' ✗') : ''}`).join('\n') +
          `\nScore: ${attempt.score}%. Please grade the short answers and explain my mistakes.`,
      );
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div className="my-2 rounded-xl border border-amber/50 bg-amber/5 p-4">
      <p className="mb-3 text-sm font-semibold text-navy">Quiz: {quiz.topic}</p>
      <ol className="flex flex-col gap-4">
        {quiz.questions.map((q, i) => (
          <li key={i} className="text-sm">
            <p className="font-medium">{i + 1}. {q.q}</p>
            {q.options ? (
              <div className="mt-2 grid gap-1.5 sm:grid-cols-2" role="radiogroup" aria-label={`Question ${i + 1}`}>
                {q.options.map((o) => {
                  const picked = answers[i] === o;
                  const isRight = done && norm(o) === norm(q.answer);
                  return (
                    <button
                      key={o}
                      type="button"
                      role="radio"
                      aria-checked={picked}
                      disabled={done}
                      onClick={() => setAnswers((prev) => prev.map((a, j) => (j === i ? o : a)))}
                      className={cn(
                        'rounded-lg border px-3 py-2 text-left transition',
                        picked ? 'border-brand bg-brand/10' : 'border-line bg-white hover:bg-paper',
                        isRight && 'border-success bg-success/10',
                        done && picked && !isRight && 'border-danger bg-danger/10',
                      )}
                    >
                      {o}
                    </button>
                  );
                })}
              </div>
            ) : (
              <Input className="mt-2" aria-label={`Answer ${i + 1}`} disabled={done} value={answers[i]} onChange={(e) => { const v = e.target.value; setAnswers((prev) => prev.map((a, j) => (j === i ? v : a))); }} />
            )}
            {done && (
              <p className={cn('mt-2 flex items-start gap-1 text-xs', results[i] === false ? 'text-danger' : 'text-success')}>
                {results[i] === false ? <X className="size-3.5 shrink-0" aria-hidden /> : <Check className="size-3.5 shrink-0" aria-hidden />}
                <span><strong>Answer:</strong> {q.answer}. {q.explanation}</span>
              </p>
            )}
          </li>
        ))}
      </ol>
      {!done && (
        <Button className="mt-4" size="sm" onClick={submit} disabled={answers.every((a) => !a)}>
          Submit answers
        </Button>
      )}
    </div>
  );
}
