import type { AxiosInstance } from "axios";
import type {
  LikeState,
  LikedIds,
  PublicQuizPage,
  PublicQuizPreview,
  PublicQuizQuestionsPage,
  PublicQuizSort,
} from "@buzrr/contract";
import { getAuthApiClient, getPublicApiClient } from "@/lib/api/client";

export async function listPublicQuizzes(
  client: AxiosInstance,
  params: { sort: PublicQuizSort; q?: string; cursor?: string; limit?: number },
) {
  const { data } = await client.get<PublicQuizPage>("/public-quizzes", {
    params: {
      sort: params.sort,
      ...(params.q ? { q: params.q } : {}),
      ...(params.cursor ? { cursor: params.cursor } : {}),
      ...(params.limit ? { limit: params.limit } : {}),
    },
  });
  return data;
}

export async function getPublicQuiz(client: AxiosInstance, quizId: string) {
  const { data } = await client.get<PublicQuizPreview>(
    `/public-quizzes/${quizId}`,
  );
  return data;
}

export async function getPublicQuizQuestions(
  client: AxiosInstance,
  quizId: string,
  cursor?: string,
) {
  const { data } = await client.get<PublicQuizQuestionsPage>(
    `/public-quizzes/${quizId}/questions`,
    { params: cursor ? { cursor } : {} },
  );
  return data;
}

export async function getLikedIds(client: AxiosInstance, ids: string[]) {
  const { data } = await client.get<LikedIds>("/public-quizzes/liked", {
    params: { ids: ids.join(",") },
  });
  return data;
}

/** Sets the like state (idempotent), rather than toggling it. */
export async function setLiked(
  client: AxiosInstance,
  quizId: string,
  liked: boolean,
) {
  const url = `/public-quizzes/${quizId}/like`;
  const { data } = liked
    ? await client.put<LikeState>(url)
    : await client.delete<LikeState>(url);
  return data;
}

export const publicQuizzesApi = {
  list: (params: Parameters<typeof listPublicQuizzes>[1]) =>
    listPublicQuizzes(getPublicApiClient(), params),
  get: (quizId: string) => getPublicQuiz(getPublicApiClient(), quizId),
  questions: (quizId: string, cursor?: string) =>
    getPublicQuizQuestions(getPublicApiClient(), quizId, cursor),
  likedIds: (ids: string[]) => getLikedIds(getAuthApiClient(), ids),
  setLiked: (quizId: string, liked: boolean) =>
    setLiked(getAuthApiClient(), quizId, liked),
};
