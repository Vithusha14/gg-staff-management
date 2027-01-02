export function ChatBody({ body, mine }: { body: string; mine?: boolean }) {
  const parts = body.split(/(@[a-zA-Z0-9._-]+)/g);
  return (
    <p className="whitespace-pre-wrap break-words text-sm leading-6">
      {parts.map((part, index) =>
        part.startsWith("@") ? (
          <span key={`${part}-${index}`} className={`font-semibold ${mine ? "text-sky-100" : "text-sky-500"}`}>
            {part}
          </span>
        ) : (
          <span key={`${part}-${index}`}>{part}</span>
        ),
      )}
    </p>
  );
}
