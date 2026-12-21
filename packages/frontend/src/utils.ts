import { curry } from "rambda";
import axios from "axios";
import { ActorSystem, ActorRef } from "ts-actors";
import { Try, Maybe, nothing, maybe } from "tsmonads";
import { Question, Quiz } from "@recapp/models";

export const cookie = (name: string): string => {
	const cookies = new Map(
		document.cookie.split(";").map(c => {
			const [k, v] = c.split("=", 2);
			if (!k) {
				return ["", ""];
			} else {
				return [k.trim(), v.trim()];
			}
		})
	);
	return cookies.get(name) ?? "";
};

export const flattenSystem = <T>(
	tSystem: Try<ActorSystem>,
	tActor: Try<ActorRef>,
	mbState: Maybe<T>
): Maybe<[ActorSystem, ActorRef, T]> => {
	const state = mbState.orUndefined();
	if (!state) return nothing();
	const actor = tActor.toMaybe().orUndefined();
	if (!actor) return nothing();
	return tSystem.toMaybe().flatMap(s => maybe([s, actor, state] as [ActorSystem, ActorRef, T]));
};

export const shuffle = curry(<T>(random: () => number, list: T[]) => {
	let idx = -1;
	const len = list.length;
	let position;
	const result: Array<T> = [];
	while (++idx < len) {
		position = Math.floor((idx + 1) * random());
		result[idx] = result[position];
		result[position] = list[idx];
	}
	return result;
});

export const isMultiChoiceAnsweredCorrectly = (answers2: boolean[], question: Question | undefined) => {
	const answers = [...answers2];
	if (answers.length === 0) {
		return false;
	}

	// A selection longer than the current question's option count belongs to a
	// previous (larger) question whose local state hasn't been reset yet. Treat it
	// as not-yet-answered instead of indexing question.answers out of bounds, which
	// throws "question.answers[i].correct" during render (answers-length crash).
	if (answers.length > (question?.answers.length ?? 0)) {
		return false;
	}

	while (answers.length < (question?.answers.length ?? 0)) {
		answers.push(false);
	}

	const isAnsweredCorrectly = answers.map((a, i) => !!a === question?.answers[i].correct).every(Boolean);
	return isAnsweredCorrectly;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function debounce(callBack: (...args: any) => void, delay: number) {
	let timeoutId: null | ReturnType<typeof setTimeout> = null;

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	return function (...args: any) {
		if (timeoutId) clearTimeout(timeoutId);

		timeoutId = setTimeout(() => callBack(...args), delay);
	};
}

export const checkIsCreatingQuestionDisabled = (allowedQuestionTypesSettings: Quiz["allowedQuestionTypesSettings"]) => {
    const isCreatingQuestionEnabled = Object.values(allowedQuestionTypesSettings).every(value => {
        return !value;
    });

    return isCreatingQuestionEnabled;
};

export const checkIsParticipationDisabled = (studentParticipationSettings: Quiz["studentParticipationSettings"]) => {
    const isParticipationEnabled = Object.values(studentParticipationSettings).every(value => {
        return !value;
    });

    return isParticipationEnabled;
};

export const downloadFile = async (filename: string)=> {
	return await axios
		.get(`${import.meta.env.VITE_BACKEND_URI}/download/${filename}`, {
			responseType: "blob",
			headers: { Authorization: `Bearer ${cookie("bearer")}` },
		})
		.then(response => {
			const url = window.URL.createObjectURL(response.data);
			const a = document.createElement("a");
			a.href = url;
			a.download = filename;
			a.click();
		});

};