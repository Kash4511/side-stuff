"use client";

export default function MainError({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-lg py-10">
      <h1 className="serif text-3xl">That did not load.</h1>
      <p className="mt-2 text-sm text-muted">{error.message}</p>
      <button type="button" onClick={reset} className="mt-4 h-11 rounded-full bg-fill px-5 text-white">
        Try again
      </button>
    </div>
  );
}
