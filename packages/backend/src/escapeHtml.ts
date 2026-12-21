// User-authored text (questions, answers) goes into HTML that wkhtmltopdf renders
// inside the backend container; unescaped, it could load internal URLs into the PDF.
const ENTITIES: Record<string, string> = {
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	'"': "&quot;",
	"'": "&#39;",
};

export const escapeHtml = (value: unknown): string => String(value ?? "").replace(/[&<>"']/g, c => ENTITIES[c] ?? c);
