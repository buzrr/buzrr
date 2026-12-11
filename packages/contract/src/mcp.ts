/**
 * The Buzrr MCP server's OAuth scopes. The web app's authorization server
 * grants them (and explains them on the consent screen and /integrations/mcp);
 * the API's /api/mcp endpoint checks them per tool. One list, so the three
 * can't drift.
 */
export const MCP_SCOPES = {
  "buzrr:read": {
    label: "Read your Buzrr data",
    description:
      "See your quizzes and their questions, your game history and results, your profile, stats and plan, and the public Explore library.",
  },
  "buzrr:write": {
    label: "Create and edit quizzes",
    description:
      "Create quizzes (including with AI generation, which uses your AI tokens), add, edit and delete questions, publish or unpublish quizzes, delete quizzes, and change your display name.",
  },
  "buzrr:host": {
    label: "Host live games",
    description:
      "Open game rooms for your quizzes or approved public ones, and start, advance and end games you host.",
  },
} as const;

export type McpScope = keyof typeof MCP_SCOPES;

export const MCP_SCOPE_NAMES = Object.keys(MCP_SCOPES) as McpScope[];

/** OpenID Connect scopes MCP clients commonly request alongside ours. */
export const MCP_OIDC_SCOPES = [
  "openid",
  "profile",
  "email",
  "offline_access",
] as const;

/** Path of the MCP endpoint on the API, including the `/api` prefix. */
export const MCP_ENDPOINT_PATH = "/api/mcp";

/**
 * Every tool the MCP server exposes: the server registers exactly these
 * (with these titles, descriptions and required scopes) and the
 * /integrations/mcp page lists them, so the docs can't drift from the server.
 */
export const MCP_TOOLS = {
  // -- buzrr:read ---------------------------------------------------------------
  get_profile: {
    scope: "buzrr:read",
    title: "Get profile",
    description:
      "Your profile: display name, email, plan, limits and AI tokens left, duel rating, and hosting and playing stats.",
  },
  list_quizzes: {
    scope: "buzrr:read",
    title: "List quizzes",
    description:
      "Your quizzes, newest first, with question counts and publish status. Paginated.",
  },
  get_quiz: {
    scope: "buzrr:read",
    title: "Get quiz",
    description:
      "One of your quizzes with every question, its type, time limit, options and correct answers.",
  },
  list_question_types: {
    scope: "buzrr:read",
    title: "List question types",
    description:
      "The question types Buzrr supports and exactly how to write each one, so new questions are valid.",
  },
  search_explore: {
    scope: "buzrr:read",
    title: "Search Explore",
    description:
      "Search the public Explore library of approved quizzes, which anyone can host.",
  },
  list_game_history: {
    scope: "buzrr:read",
    title: "List game history",
    description: "Games you've hosted, newest first, with player counts.",
  },
  get_game_result: {
    scope: "buzrr:read",
    title: "Get game result",
    description: "The final standings of a finished game you hosted.",
  },
  // -- buzrr:write --------------------------------------------------------------
  create_quiz: {
    scope: "buzrr:write",
    title: "Create quiz",
    description:
      "Create a quiz, optionally with up to 100 questions in one go. It stays private until you publish it.",
  },
  generate_quiz_with_ai: {
    scope: "buzrr:write",
    title: "Generate quiz with AI",
    description:
      "Have Buzrr AI write a multiple-choice quiz on a topic. Uses one of your AI tokens.",
  },
  update_quiz: {
    scope: "buzrr:write",
    title: "Update quiz",
    description:
      "Rename a quiz, change its description, or publish or unpublish it. Publishing submits it for review before it appears in Explore.",
  },
  add_questions: {
    scope: "buzrr:write",
    title: "Add questions",
    description: "Add questions to the end of one of your quizzes.",
  },
  delete_question: {
    scope: "buzrr:write",
    title: "Delete question",
    description: "Delete a question from one of your quizzes.",
  },
  delete_quiz: {
    scope: "buzrr:write",
    title: "Delete quiz",
    description:
      "Permanently delete one of your quizzes with its questions and rooms.",
  },
  update_profile: {
    scope: "buzrr:write",
    title: "Update profile",
    description: "Change your display name.",
  },
  // -- buzrr:host ---------------------------------------------------------------
  create_game_room: {
    scope: "buzrr:host",
    title: "Create game room",
    description:
      "Open a live room for one of your quizzes or an Explore quiz. Returns the join code, the link players open, and the host-screen link.",
  },
  get_room_status: {
    scope: "buzrr:host",
    title: "Get room status",
    description:
      "A room's live status: phase, current question, players, answers so far and leaderboard.",
  },
  start_game: {
    scope: "buzrr:host",
    title: "Start game",
    description:
      "Start the game once players have joined. The host screen must be open, since it is what players watch.",
  },
  next_step: {
    scope: "buzrr:host",
    title: "Next step",
    description:
      "Advance a game you host: end the current question, or move on to the next question or the final leaderboard.",
  },
  end_game: {
    scope: "buzrr:host",
    title: "End game",
    description: "End the game and close the room for everyone.",
  },
} as const satisfies Record<
  string,
  { scope: McpScope; title: string; description: string }
>;

export type McpToolName = keyof typeof MCP_TOOLS;
