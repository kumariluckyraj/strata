import { ChatGroq } from "@langchain/groq";

/** Central place to change the model/temperature used across the archaeologist graph. */
export function getLLM(temperature = 0.2) {
  return new ChatGroq({
    apiKey: process.env.GROQ_API_KEY,
    model: "llama-3.3-70b-versatile",
    temperature,
  });
}
