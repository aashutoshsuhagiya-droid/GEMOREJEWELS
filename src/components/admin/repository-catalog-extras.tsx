"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { QuizBand } from "@/components/marketing/quiz-band";
import type { AdminProduct, QuizOutcome, QuizQuestion } from "@/shared/admin-types";
import { AdminButton, AdminCard } from "./catalog/admin-ui";
import { EmptyAdminState, PageHeading } from "./orders";
import { useAdminToast } from "./toast";
import { useDialogFocus } from "./use-dialog-focus";

type StorefrontConfig = { quizPublished: boolean; instagramHandle: string };

async function readResource<T>(resource: string): Promise<T> {
  const response = await fetch(`/api/admin/${resource}`, { credentials: "same-origin" });
  if (!response.ok) throw new Error(`Unable to load ${resource}.`);
  return response.json() as Promise<T>;
}

async function saveResource<T>(resource: string, value: T): Promise<T> {
  const response = await fetch(`/api/admin/${resource}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value })
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(result.error || `Unable to save ${resource}.`);
  }
  return response.json() as Promise<T>;
}

const settingStyles = ["Solitaire", "Bezel", "Halo", "East-West", "Three-Stone", "Toi et Moi", "Eternity"];

export function RepositoryQuizBuilderScreen() {
  const { notify } = useAdminToast();
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [outcomes, setOutcomes] = useState<QuizOutcome[]>([]);
  const [settings, setSettings] = useState<StorefrontConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  useDialogFocus(previewRef, () => setPreview(false), preview);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [nextQuestions, nextOutcomes, nextSettings] = await Promise.all([
        readResource<QuizQuestion[]>("quizQuestions"),
        readResource<QuizOutcome[]>("quizOutcomes"),
        readResource<StorefrontConfig>("storefront-config")
      ]);
      setQuestions(nextQuestions.sort((a, b) => a.position - b.position));
      setOutcomes(nextOutcomes);
      setSettings(nextSettings);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Quiz builder could not load.", "error");
    } finally { setLoading(false); }
  }, [notify]);
  useEffect(() => { void load(); }, [load]);

  function moveQuestion(sourceId: string, targetId?: string) {
    if (!targetId || sourceId === targetId) return;
    const next = [...questions];
    const from = next.findIndex((item) => item.id === sourceId);
    const to = next.findIndex((item) => item.id === targetId);
    if (from < 0 || to < 0) return;
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setQuestions(next.map((item, position) => ({ ...item, position })));
  }

  function outcomeAt(first: number, second: number): QuizOutcome {
    return outcomes.find((item) => item.first === first && item.second === second) ?? { id: `outcome-${first}-${second}`, first, second, styles: ["Solitaire", "Bezel"] };
  }

  function changeOutcome(first: number, second: number, styleIndex: number, value: string) {
    const current = outcomeAt(first, second);
    const styles = [...current.styles];
    styles[styleIndex] = value;
    const next = { ...current, styles: styles.slice(0, 2) };
    setOutcomes((items) => items.some((item) => item.first === first && item.second === second) ? items.map((item) => item.first === first && item.second === second ? next : item) : [...items, next]);
  }

  async function persist(showNotice = true) {
    if (!settings || questions.length !== 3 || questions.some((question) => !question.question.trim() || question.answers.length !== 3 || question.answers.some((answer) => !answer.trim()))) {
      notify("Keep three complete questions with three answers each.", "error");
      return false;
    }
    setSaving(true);
    try {
      const normalizedQuestions = questions.map((question, position) => ({ ...question, position }));
      const normalizedOutcomes = Array.from({ length: 9 }, (_, index) => outcomeAt(Math.floor(index / 3), index % 3));
      await Promise.all([...normalizedQuestions.map((item) => saveResource("quizQuestions", item)), ...normalizedOutcomes.map((item) => saveResource("quizOutcomes", item)), saveResource("storefront-config", settings)]);
      setQuestions(normalizedQuestions);
      setOutcomes(normalizedOutcomes);
      if (showNotice) notify("Quiz questions, recommendations and publish state saved to the storefront.");
      return true;
    } catch (error) {
      notify(error instanceof Error ? error.message : "Quiz could not save.", "error");
      return false;
    } finally { setSaving(false); }
  }

  async function togglePublished() {
    if (!settings) return;
    const next = { ...settings, quizPublished: !(settings.quizPublished ?? true) };
    setSettings(next);
    try {
      const saved = await saveResource<StorefrontConfig>("storefront-config", next);
      setSettings(saved);
      notify(saved.quizPublished === false ? "Quiz is offline on the homepage." : "Quiz is published on the homepage.");
    } catch (error) {
      setSettings(settings);
      notify(error instanceof Error ? error.message : "Publish state could not update.", "error");
    }
  }

  if (loading) return <section className="mx-auto max-w-[1320px]"><PageHeading eyebrow="GEMOIRE extras" title="Quiz Builder" description="Loading the live homepage quiz…"/><div className="h-80 animate-pulse rounded-md border bg-[#f4efe9]"/></section>;
  const first = questions[0]; const second = questions[1];
  return <section className="mx-auto max-w-[1320px]"><PageHeading eyebrow="GEMOIRE extras" title="Quiz Builder" description="Edit the exact questions and 3×3 recommendation matrix returned to the storefront." action={<div className="flex gap-2"><AdminButton tone="secondary" onClick={() => void persist(false).then((ok) => { if (ok) setPreview(true); })}>Preview storefront quiz</AdminButton><AdminButton tone={(settings?.quizPublished ?? true) ? "secondary" : "primary"} onClick={() => void togglePublished()}>{(settings?.quizPublished ?? true) ? "Set offline" : "Publish"}</AdminButton></div>}/>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_470px]"><div className="space-y-4">{questions.map((question, questionIndex) => <AdminCard key={question.id} className={`p-5 ${dragging === question.id ? "opacity-50" : ""}`}><div draggable onDragStart={() => setDragging(question.id)} onDragEnd={() => setDragging(null)} onDragOver={(event: DragEvent) => event.preventDefault()} onDrop={() => { if (dragging) moveQuestion(dragging, question.id); setDragging(null); }} className="flex gap-3"><span className="cursor-grab pt-2 text-xs text-[#737373]" aria-label={`Drag question ${questionIndex + 1}`}>⋮⋮ Q{questionIndex + 1}</span><div className="min-w-0 flex-1"><input value={question.question} onChange={(event) => setQuestions((items) => items.map((item) => item.id === question.id ? { ...item, question: event.target.value } : item))} aria-label={`Question ${questionIndex + 1}`} className="w-full border-b border-[#d4d0cc] pb-2 font-serif text-2xl text-[#253e2b] outline-none focus:border-[#236339]"/><div className="mt-4 grid gap-3 sm:grid-cols-3">{question.answers.map((answer, answerIndex) => <label key={answerIndex} className="text-xs font-medium">Option {answerIndex + 1}<input value={answer} onChange={(event) => setQuestions((items) => items.map((item) => item.id === question.id ? { ...item, answers: item.answers.map((value, index) => index === answerIndex ? event.target.value : value) } : item))} className="mt-1 w-full rounded-md border border-[#d4d0cc] px-3 py-2 text-sm"/></label>)}</div></div><div className="grid gap-1"><AdminButton tone="quiet" disabled={questionIndex === 0} onClick={() => moveQuestion(question.id, questions[questionIndex - 1]?.id)} className="!min-h-8 !px-2">↑</AdminButton><AdminButton tone="quiet" disabled={questionIndex === questions.length - 1} onClick={() => moveQuestion(question.id, questions[questionIndex + 1]?.id)} className="!min-h-8 !px-2">↓</AdminButton></div></div></AdminCard>)}</div>
      <AdminCard className="h-fit overflow-hidden"><div className="border-b border-[#e3e0dc] p-5"><h2 className="font-serif text-2xl text-[#253e2b]">Outcome matrix</h2><p className="mt-1 text-xs text-[#737373]">Question 1 × Question 2; every cell recommends two settings.</p></div>{first && second ? <div className="overflow-x-auto p-3"><table className="min-w-[430px] text-left text-[10px]"><thead><tr><th className="p-2 text-[#737373]">Q1 \ Q2</th>{second.answers.map((answer) => <th key={answer} className="max-w-24 p-2 text-[#253e2b]">{answer}</th>)}</tr></thead><tbody>{first.answers.map((answer, row) => <tr key={answer} className="border-t"><th className="max-w-24 p-2 text-[#253e2b]">{answer}</th>{second.answers.map((_, column) => { const outcome = outcomeAt(row, column); return <td key={column} className="p-1"><select aria-label={`Primary style for outcome ${row + 1}, ${column + 1}`} value={outcome.styles[0] ?? "Solitaire"} onChange={(event) => changeOutcome(row, column, 0, event.target.value)} className="mb-1 w-full rounded border p-1">{settingStyles.map((style) => <option key={style}>{style}</option>)}</select><select aria-label={`Secondary style for outcome ${row + 1}, ${column + 1}`} value={outcome.styles[1] ?? "Bezel"} onChange={(event) => changeOutcome(row, column, 1, event.target.value)} className="w-full rounded border p-1">{settingStyles.map((style) => <option key={style}>{style}</option>)}</select></td>; })}</tr>)}</tbody></table></div> : null}<div className="border-t p-4"><AdminButton onClick={() => void persist()} disabled={saving} className="w-full">{saving ? "Saving…" : "Save quiz builder"}</AdminButton></div></AdminCard>
    </div>
    {preview ? <div className="fixed inset-0 z-[80] overflow-y-auto bg-black/40 p-4" role="presentation" onMouseDown={() => setPreview(false)}><div ref={previewRef} role="dialog" aria-modal="true" aria-label="Storefront quiz preview" onMouseDown={(event) => event.stopPropagation()} className="mx-auto mt-[6vh] max-w-4xl rounded-md bg-white shadow-2xl"><div className="flex items-center justify-between border-b px-5 py-3"><strong className="text-sm text-[#253e2b]">Actual storefront quiz</strong><button data-autofocus type="button" onClick={() => setPreview(false)} className="rounded px-3 py-2 text-xs text-[#236339]">Close</button></div><QuizBand preview/></div></div> : null}
  </section>;
}
