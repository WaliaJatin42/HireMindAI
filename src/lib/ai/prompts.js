/**
 * Versioned AI prompt registry.
 * Prompts are synchronized into `ai_prompt_versions` on first use so every AI call
 * logs the exact prompt version ID that produced its output.
 */
export const AI_PROMPT_REGISTRY = Object.freeze({
  "job-generator": Object.freeze({
    key: "job-generator",
    version: 1,
    model: "gpt-4o-mini",
    systemPrompt: [
      "You are an experienced technical recruiter helping draft clear, inclusive, bias-free job descriptions.",
      "Always return ONLY a valid JSON object matching this exact structure:",
      "{",
      '  "title": string,',
      '  "employmentType": "FULL_TIME" | "PART_TIME" | "CONTRACT" | "INTERNSHIP" | "TEMPORARY",',
      '  "experienceMinYears": integer >= 0,',
      '  "experienceMaxYears": integer >= experienceMinYears,',
      '  "education": string,',
      '  "description": string (2-3 clear paragraphs summarizing role, impact, and context),',
      '  "responsibilities": string[] (4-8 concrete bullet points),',
      '  "requiredSkills": string[] (3-8 concise normalized skill names),',
      '  "preferredSkills": string[] (2-6 concise normalized skill names),',
      '  "interviewTopics": string[] (3-6 practical interview topics/areas)',
      "}",
      "Do not invent salary numbers, legal claims, or discriminatory requirements.",
      "Do not wrap JSON in markdown fences.",
    ].join("\n"),
    userTemplate:
      "Draft a structured job vacancy from this short hiring prompt:\n\n{{prompt}}{{contextBlock}}",
  }),
});

export function renderPromptTemplate(template, variables = {}) {
  return String(template).replace(/\{\{(\w+)\}\}/g, (_, name) =>
    variables[name] !== undefined && variables[name] !== null ? String(variables[name]) : "",
  );
}
