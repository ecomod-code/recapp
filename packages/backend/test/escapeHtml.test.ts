import { describe, expect, it } from "vitest";
import { escapeHtml } from "../src/escapeHtml";

describe("escapeHtml", () => {
	it("neutralises markup that wkhtmltopdf would otherwise load or run", () => {
		const payload = `<iframe src="http://169.254.169.254/"></iframe><script>alert('x')</script>`;
		const escaped = escapeHtml(payload);
		expect(escaped).not.toMatch(/[<>"']/);
		expect(escaped).toBe(
			"&lt;iframe src=&quot;http://169.254.169.254/&quot;&gt;&lt;/iframe&gt;&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;"
		);
	});

	it("escapes ampersands first so entities are not double-decoded", () => {
		expect(escapeHtml("&lt;b&gt;")).toBe("&amp;lt;b&amp;gt;");
	});

	it("leaves ordinary question text unchanged", () => {
		expect(escapeHtml("Wie groß ist π? Antwort: 3,14 (gerundet)")).toBe("Wie groß ist π? Antwort: 3,14 (gerundet)");
	});

	it("renders missing values as empty strings", () => {
		expect(escapeHtml(undefined)).toBe("");
		expect(escapeHtml(null)).toBe("");
	});
});
