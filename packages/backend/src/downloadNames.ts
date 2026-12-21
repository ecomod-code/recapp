// File names that may be read from ./downloads. Both checks reject path
// separators and "..", so a name can never leave the downloads directory.

// Exports written by QuizActor/StatisticsActor: quiz_<uid>_<timestamp>.json,
// quiz_stats_<quizId>_<timestamp>.csv|pdf, quiz_question_stats_<quizId>_<timestamp>.csv|pdf
const EXPORT_NAME = /^quiz_[A-Za-z0-9_-]+\.(json|csv|pdf)$/;

// Uploads stored by multer under a random 32-char hex name without extension
const UPLOAD_NAME = /^[a-f0-9]{32}$/;

export const isExportFileName = (name: unknown): name is string =>
	typeof name === "string" && EXPORT_NAME.test(name);

export const isUploadFileName = (name: unknown): name is string =>
	typeof name === "string" && UPLOAD_NAME.test(name);
