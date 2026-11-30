export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-3xl px-5 pt-8" aria-busy aria-label="Loading">
      <div className="skeleton h-9 w-48" />
      <div className="mt-6 space-y-3">
        <div className="skeleton h-40 w-full !rounded-[24px]" />
        <div className="skeleton h-40 w-full !rounded-[24px]" />
      </div>
    </div>
  );
}
