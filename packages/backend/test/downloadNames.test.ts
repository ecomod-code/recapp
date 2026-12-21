import { describe, expect, it } from "vitest";
import { isExportFileName, isUploadFileName } from "../src/downloadNames";

describe("isExportFileName", () => {
	it.each([
		"quiz_6f1c2d3e-aaaa-bbbb-cccc-1234567890ab_1734780000000.json",
		"quiz_stats_q1_1734780000000.csv",
		"quiz_question_stats_q1_1734780000000.pdf",
	])("accepts generated export %s", name => {
		expect(isExportFileName(name)).toBe(true);
	});

	it.each([
		"../package.json",
		"../../../proc/self/environ",
		"quiz_x/../../.env.production",
		"quiz_..%2F.json",
		"quiz_a.json.exe",
		"0123456789abcdef0123456789abcdef",
		"",
		undefined,
	])("rejects %s", name => {
		expect(isExportFileName(name)).toBe(false);
	});
});

describe("isUploadFileName", () => {
	it("accepts a multer upload name", () => {
		expect(isUploadFileName("0123456789abcdef0123456789abcdef")).toBe(true);
	});

	it.each(["../../.env.production", "0123456789abcdef0123456789abcdef.json", "quiz_a_1.json", 42])(
		"rejects %s",
		name => {
			expect(isUploadFileName(name)).toBe(false);
		}
	);
});
