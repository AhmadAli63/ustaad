import Link from 'next/link';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-navy p-10 text-white lg:flex">
        <Link href="/" className="flex items-center gap-2 text-lg font-semibold">
          <span className="grid size-8 place-items-center rounded-md bg-amber text-navy">U</span> Ustaad
        </Link>
        <div>
          <p className="text-3xl font-semibold leading-snug">Your teacher’s papers, notes and lessons — with an AI tutor that knows them.</p>
          <p className="mt-4 text-white/70">Ustaad (اُستاد) means teacher and mentor.</p>
        </div>
        <p className="text-xs text-white/50">AI lessons are labelled AI-generated and made only with the teacher’s consent.</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">{children}</div>
      </div>
    </div>
  );
}
