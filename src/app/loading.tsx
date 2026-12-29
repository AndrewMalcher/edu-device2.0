export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Carregando"
      className="p-10 grid gap-6 animate-pulse"
    >
      <div className="h-12 bg-soft rounded-xl w-1/3" />
      <div className="h-32 bg-soft rounded-xl" />
      <div className="h-80 bg-soft rounded-xl" />
    </div>
  );
}
