import { chatLinks } from "@/lib/chat-links";

export function MessageBody({ body }: { body: string }) {
  const parts = [];
  let cursor = 0;
  for (const link of chatLinks(body)) {
    parts.push(body.slice(cursor, link.start));
    parts.push(
      <a key={link.start} href={link.href} target="_blank" rel="noopener noreferrer" className="chat-link">
        {body.slice(link.start, link.end)}
      </a>,
    );
    cursor = link.end;
  }
  parts.push(body.slice(cursor));
  return <div className="min-w-0 whitespace-pre-wrap break-words leading-relaxed [overflow-wrap:anywhere]">{parts}</div>;
}