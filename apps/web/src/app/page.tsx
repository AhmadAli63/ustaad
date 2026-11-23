import { BookOpenCheck, Bot, CalendarClock, Search, Video } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

const FEATURES = [
  { icon: Search, title: 'Semantic search', body: 'Find every question your teacher has asked on a topic, even when the words differ. See how often it came.' },
  { icon: Bot, title: 'AI tutor with citations', body: 'Explain, solve, quiz and exam-prep modes, grounded in your teacher’s own papers and notes.' },
  { icon: CalendarClock, title: 'Automated study plans', body: 'n8n workflows build and rebalance your weekly plan around exams, goals and free hours.' },
  { icon: Video, title: 'Live AI Teacher lessons', body: 'An AI avatar of your teacher — made with consent from one photo and a voice sample — teaches any topic live. Interrupt and ask.' },
];

export default function Home() {
  return (
    <div>
      <header className="bg-navy text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <span className="flex items-center gap-2 font-semibold">
            <span className="grid size-8 place-items-center rounded-md bg-amber text-navy">U</span> Ustaad
          </span>
          <nav className="flex gap-2">
            <Button variant="ghost" className="text-white hover:bg-white/10" asChild>
              <Link href="/login">Log in</Link>
            </Button>
            <Button variant="accent" asChild>
              <Link href="/signup">Get started</Link>
            </Button>
          </nav>
        </div>
        <div className="mx-auto max-w-6xl px-4 pb-20 pt-12">
          <p className="text-sm font-medium uppercase tracking-wider text-amber">Ustaad · اُستاد · teacher & mentor</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-semibold leading-tight sm:text-5xl">
            Study from your own teacher’s material — with AI that actually knows it.
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-white/75">
            Pick your university, degree, semester and teachers. Ustaad gathers their past papers, notes and quizzes into
            one hub with search, a tutor, a study plan and live AI lessons.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button size="lg" variant="accent" asChild>
              <Link href="/signup">Create free account</Link>
            </Button>
            <Button size="lg" variant="outline" className="border-white/30 bg-transparent text-white hover:bg-white/10" asChild>
              <Link href="/login">I have an account</Link>
            </Button>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-4 py-16">
        <h2 className="text-2xl font-semibold text-navy">Four AI features, one course hub</h2>
        <div className="mt-8 grid gap-5 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-xl border border-line bg-white p-6">
              <f.icon className="size-6 text-brand" aria-hidden />
              <h3 className="mt-3 font-semibold text-navy">{f.title}</h3>
              <p className="mt-1 text-sm text-muted">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-line bg-white">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <h2 className="text-2xl font-semibold text-navy">How it works</h2>
          <ol className="mt-8 grid gap-6 sm:grid-cols-4">
            {[
              'Sign up with your university email and pick your courses and teachers.',
              'Classmates upload papers and notes; AI reads, tags and splits them; moderators approve.',
              'Search, ask the tutor, or start a live lesson with your teacher’s AI avatar.',
              'Follow your weekly plan; it rebalances itself when you miss a session.',
            ].map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-amber font-semibold text-navy">{i + 1}</span>
                <p className="text-sm text-ink">{s}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <footer className="mx-auto flex max-w-6xl items-center justify-between px-4 py-8 text-sm text-muted">
        <span className="flex items-center gap-2">
          <BookOpenCheck className="size-4" aria-hidden /> Ustaad
        </span>
        <span>AI lessons are labelled AI-generated and made only with teacher consent.</span>
      </footer>
    </div>
  );
}
